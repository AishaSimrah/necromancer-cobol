import type { MismatchWire, ReportWire, ShrunkWire } from "../../server/wire.js";
import { rowRiseClass } from "../core/row-rise.js";
import { formatMatchScore, headlineFor, perfectScoreLine, type Headline } from "../core/score-format.js";
import type { Selection } from "../core/selection.js";
import type { ViewState } from "../core/view-state.js";
import { COPY } from "./copy.js";
import { button, el, heading } from "./dom-util.js";

export const COUNT_UP_MS = 900;
export const RETURN_LABEL = "Return to the ritual";

export interface VerdictViewDeps {
  readonly sampleName: string;
  readonly selection: Selection;
  /** Restores the Crypt with the previous Selection. */
  readonly onReturn: (selection: Selection) => void;
  readonly requestAnimationFrame: (callback: (timeMs: number) => void) => number;
  readonly prefersReducedMotion: () => boolean;
}

export function headlineText(headline: Headline): string {
  switch (headline) {
    case "it-lives":
      return COPY.headlineItLives;
    case "almost-faithful":
      return COPY.headlineAlmostFaithful;
    case "not-faithful":
      return COPY.headlineNotFaithful;
  }
}

export function headlineColorClass(headline: Headline): string {
  return headline === "it-lives" ? "score-match" : "score-mismatch";
}

function inputText(input: readonly string[]): string {
  return input.join(" | ");
}

function renderGroups(report: ReportWire): HTMLElement {
  const section = el("section", { className: "evidence" });
  section.append(el("h3", { text: "Evidence" }));
  const list = el("ul", { className: "group-rows" });
  for (const group of report.groups) {
    const colorClass = group.matched === group.conclusive ? "score-match" : "score-mismatch";
    list.append(
      el("li", { className: `group-row ${colorClass}`, text: `${group.group}: ${group.matched} of ${group.conclusive} matched` }),
    );
  }
  section.append(list);
  return section;
}

function renderInconclusive(report: ReportWire): HTMLElement | undefined {
  if (report.inconclusiveCount <= 0) return undefined;
  const section = el("section", { className: "inconclusive" });
  section.append(
    el("h3", { text: `Inconclusive: ${report.inconclusiveCount}` }),
    el("p", { text: "Inconclusive cases are not part of the score." }),
  );
  const list = el("ul");
  for (const [status, count] of Object.entries(report.inconclusiveByStatus)) {
    list.append(el("li", { text: `${status}: ${count}` }));
  }
  section.append(list);
  return section;
}

function cell(text: string, className?: string): HTMLTableCellElement {
  const td = el("td", className === undefined ? { text } : { text, className });
  return td;
}

function headerRow(labels: readonly string[]): HTMLElement {
  const thead = el("thead");
  const tr = el("tr");
  for (const label of labels) tr.append(el("th", { text: label }));
  thead.append(tr);
  return thead;
}

function mismatchRow(row: MismatchWire, index: number): HTMLTableRowElement {
  const rise = rowRiseClass(index);
  const tr = el("tr", { className: rise === undefined ? "row-mismatch" : `row-mismatch ${rise}` });
  tr.append(
    cell(inputText(row.input)),
    cell(row.oracleOutput, "cell-pre"),
    cell(row.candidateOutput, "cell-pre"),
    cell(row.group),
  );
  return tr;
}

const MISMATCH_COLUMNS = ["Input", "COBOL output", "TypeScript output", "Group"] as const;

/** Mismatch table. Returns undefined when there are no rows. */
export function renderMismatchTable(rows: readonly MismatchWire[]): HTMLElement | undefined {
  if (rows.length === 0) return undefined;
  const wrap = el("div", { className: "table-scroll" });
  const table = el("table", { className: "mismatch-table" });
  const body = el("tbody");
  rows.forEach((row, index) => body.append(mismatchRow(row, index)));
  table.append(headerRow(MISMATCH_COLUMNS), body);
  wrap.append(table);
  return wrap;
}

function shrunkRow(example: ShrunkWire): HTMLTableRowElement {
  const tr = el("tr", { className: "row-mismatch" });
  tr.append(
    cell(inputText(example.input)),
    cell(example.oracleOutput, "cell-pre"),
    cell(example.candidateOutput, "cell-pre"),
    cell(example.group),
  );
  return tr;
}

function renderShrunk(report: ReportWire): HTMLElement | undefined {
  if (report.shrunkExamples.length === 0) return undefined;
  const section = el("section", { className: "shrunk" });
  section.append(el("h3", { text: "Smallest failing cases" }));
  const wrap = el("div", { className: "table-scroll" });
  const table = el("table", { className: "mismatch-table" });
  const body = el("tbody");
  for (const example of report.shrunkExamples) body.append(shrunkRow(example));
  table.append(headerRow(MISMATCH_COLUMNS), body);
  wrap.append(table);
  section.append(wrap);
  return section;
}

function renderMismatchSection(report: ReportWire): HTMLElement | undefined {
  if (report.mismatchCount === 0) return undefined;
  const section = el("section", { className: "diverged" });
  section.append(el("h3", { text: "Where the soul diverged" }));
  if (report.mismatchListTruncated) {
    section.append(
      el("p", {
        className: "truncation-notice",
        text: `The list is truncated: showing ${report.mismatches.length} of ${report.mismatchCount} mismatches.`,
      }),
    );
  }
  const table = renderMismatchTable(report.mismatches);
  if (table !== undefined) section.append(table);
  return section;
}

function renderStats(report: ReportWire): HTMLElement {
  const list = el("ul", { className: "verdict-stats" });
  const items = [
    `Conclusive: ${report.conclusiveCount}`,
    `Matched: ${report.matchedCount}`,
    `Mismatched: ${report.mismatchCount}`,
    `Cases run: ${report.casesRun}`,
    `Seed: ${report.seed}`,
    `Elapsed: ${report.elapsedMs} ms`,
  ];
  for (const item of items) list.append(el("li", { text: item }));
  return list;
}

/** Runs the score count-up; resolves the final text at once under reduced motion. */
function countUp(
  target: HTMLElement,
  finalScore: number,
  deps: VerdictViewDeps,
  onDone: () => void,
): void {
  const finalText = `${formatMatchScore(finalScore)}%`;
  if (deps.prefersReducedMotion()) {
    target.textContent = finalText;
    onDone();
    return;
  }
  let startedAt: number | undefined;
  const step = (timeMs: number): void => {
    startedAt ??= timeMs;
    const t = Math.min(1, (timeMs - startedAt) / COUNT_UP_MS);
    if (t >= 1) {
      target.textContent = finalText;
      onDone();
      return;
    }
    target.textContent = `${formatMatchScore(finalScore * t)}%`;
    deps.requestAnimationFrame(step);
  };
  target.textContent = `${formatMatchScore(0)}%`;
  deps.requestAnimationFrame(step);
}

/** Text-free, in-flow area (reserved height) that holds the Verdict ghosts. Always present in the Verdict so the layout stays stable. */
export function renderGraveyard(): HTMLElement {
  const graveyard = el("div", { className: "ghost-graveyard" });
  graveyard.setAttribute("aria-hidden", "true");
  return graveyard;
}

/** Renders the Verdict for a complete report. */
export function renderVerdictView(root: HTMLElement, report: ReportWire, deps: VerdictViewDeps): void {
  const score = el("p", { className: "match-score" });
  const headline = el("p", { className: "verdict-headline" });
  const perfect = el("p", { className: "perfect-line" });
  const which = el("p", {
    className: "verdict-subject",
    text: `${deps.sampleName} · ${deps.selection.variant}`,
  });
  root.replaceChildren(heading(COPY.headingVerdict), which, score, headline, perfect, renderGraveyard(), renderStats(report));
  const parts = [renderGroups(report), renderInconclusive(report), renderMismatchSection(report), renderShrunk(report)];
  for (const part of parts) if (part !== undefined) root.append(part);
  root.append(button(RETURN_LABEL, "btn-return", () => deps.onReturn(deps.selection)));

  const kind = headlineFor(report.matchScore);
  countUp(score, report.matchScore, deps, () => {
    headline.textContent = headlineText(kind);
    headline.className = `verdict-headline ${headlineColorClass(kind)}`;
    score.className = `match-score ${headlineColorClass(kind)}`;
    if (report.matchScore === 1) perfect.textContent = perfectScoreLine(report.conclusiveCount);
  });
}

function interruptCauseText(state: ViewState): string {
  switch (state.interruptCause) {
    case "aborted":
      return "Cause: the proof was aborted.";
    case "budget":
      return "Cause: the time budget was reached.";
    case "cancelled":
      return "Cause: cancelled.";
    case "stream-ended":
    case undefined:
      return "Cause: the stream ended early.";
  }
}

/** Renders the Interrupted view: cause, cases run, partial mismatches, never a score. */
export function renderInterruptedView(
  root: HTMLElement,
  state: ViewState,
  onReturn: () => void,
): void {
  const partial = state.incompleteReport;
  root.replaceChildren(heading(COPY.interruptedTitle), el("p", { className: "interrupt-cause", text: interruptCauseText(state) }));
  if (partial !== undefined) {
    root.append(el("p", { className: "interrupt-cases", text: `Cases run: ${partial.casesRun}` }));
    const table = renderMismatchTable(partial.mismatches);
    if (table !== undefined) {
      root.append(el("h3", { text: "Partial mismatches" }), table);
    }
  }
  root.append(button("Return to the Crypt", "btn-return", onReturn));
}
