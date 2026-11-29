import type { SampleDetail, SampleSummary, TranslationWire } from "../../server/wire.js";
import type { Selection, Variant } from "../core/selection.js";
import {
  getHealth,
  getSampleDetail,
  getSamples,
  type ApiResult,
  type FetchFn,
} from "./api-client.js";
import { COPY } from "./copy.js";
import { createWakeTimer, type TimerApi } from "./wake-timer.js";

export const VARIANTS: readonly Variant[] = ["correct", "subtle", "naive"];

export interface CryptViewDeps {
  readonly fetch: FetchFn;
  readonly timers: TimerApi;
  /** Called when the user presses Summon with the current selection. */
  readonly onSummon: (selection: Selection) => void;
  /** Called with true when "Waking the crypt…" appears and false when it is removed. */
  readonly onWakeChange?: (waking: boolean) => void;
}

export interface CryptView {
  /** Loads the catalog (and health once). `restore` re-selects a previous sample and variant. */
  start(restore?: Selection): void;
  /** Disables Summon, cards and the variant selector while a Proof runs. */
  setProofRunning(running: boolean): void;
  getSelection(): Selection | undefined;
}

type ElementOptions = { readonly className?: string; readonly text?: string };

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElementOptions = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className !== undefined) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  return node;
}

function curseLineSet(detail: SampleDetail): ReadonlySet<number> {
  return new Set(detail.curses.flatMap((curse) => curse.lines));
}

function markerLineSet(translation: TranslationWire | undefined): ReadonlySet<number> {
  return new Set((translation?.markers ?? []).map((marker) => marker.line));
}

export function renderCodePanel(
  title: string,
  source: string,
  highlighted: ReadonlySet<number>,
  highlightClass: "line-curse" | "line-marker",
): HTMLElement {
  const panel = el("div", { className: "code-panel" });
  panel.append(el("h3", { className: "code-title", text: title }));
  const body = el("div", { className: "code-body" });
  source.split("\n").forEach((text, index) => {
    const lineNo = index + 1;
    const line = el("div", {
      className: highlighted.has(lineNo) ? `code-line ${highlightClass}` : "code-line",
    });
    line.append(el("span", { className: "line-no", text: String(lineNo) }));
    line.append(el("span", { className: "line-text", text }));
    body.append(line);
  });
  panel.append(body);
  return panel;
}

function renderCurseChips(detail: SampleDetail): HTMLElement {
  const chips = el("ul", { className: "curse-chips" });
  for (const curse of detail.curses) {
    chips.append(el("li", { className: "curse-chip", text: curse.label }));
  }
  return chips;
}

function renderPact(detail: SampleDetail): HTMLElement {
  const box = el("div", { className: "fidelity-pact" });
  box.append(el("h3", { text: "Fidelity pact" }));
  const list = el("ul");
  for (const item of detail.fidelityPact) list.append(el("li", { text: item }));
  box.append(list);
  return box;
}

function provenanceText(translation: TranslationWire): string {
  const { label, generatedWith, date } = translation.provenance;
  const parts = label.includes(generatedWith) ? [label, date] : [label, generatedWith, date];
  return parts.join(" · ");
}

function renderProvenance(translation: TranslationWire | undefined): HTMLElement {
  const text =
    translation === undefined
      ? ""
      : provenanceText(translation);
  return el("p", { className: "provenance", text });
}

export function createCryptView(root: HTMLElement, deps: CryptViewDeps): CryptView {
  const status = el("div", { className: "crypt-status" });
  const notice = el("p", { className: "oracle-notice" });
  const cards = el("div", { className: "sample-cards" });
  const detailBox = el("div", { className: "crypt-detail" });
  const selectorHost = el("div", { className: "variant-host" });
  const contentHost = el("div", { className: "content-host" });
  const actions = el("div", { className: "crypt-actions" });
  const summon = el("button", { className: "btn-summon", text: "Summon" });
  summon.type = "button";
  summon.disabled = true;
  actions.append(summon);
  root.replaceChildren(status, notice, cards, detailBox, actions);

  let selection: Selection | undefined;
  let detail: SampleDetail | undefined;
  let running = false;
  let detailToken = 0;
  let cardButtons: ReadonlyMap<string, HTMLButtonElement> = new Map();
  let radios: readonly HTMLInputElement[] = [];

  const refreshDisabled = (): void => {
    summon.disabled = running || detail === undefined;
    for (const button of cardButtons.values()) button.disabled = running;
    for (const radio of radios) radio.disabled = running;
  };

  const showStatus = (message: string, withRetry?: () => void): void => {
    status.replaceChildren(el("p", { text: message }));
    if (withRetry !== undefined) {
      const retry = el("button", { className: "btn-retry", text: "Retry" });
      retry.type = "button";
      retry.addEventListener("click", withRetry);
      status.append(retry);
    }
  };

  const renderDetail = (): void => {
    if (detail === undefined || selection === undefined) return;
    const translation = detail.translations.find((t) => t.variant === selection?.variant);
    const panels = el("div", { className: "code-panels" });
    panels.append(renderCodePanel("COBOL", detail.cobolSource, curseLineSet(detail), "line-curse"));
    const right = renderCodePanel(
      "TypeScript",
      translation?.source ?? "",
      markerLineSet(translation),
      "line-marker",
    );
    right.append(renderProvenance(translation));
    panels.append(right);
    const content = el("div", { className: "crypt-content" });
    content.append(renderProvenance(translation), renderCurseChips(detail), panels, renderPact(detail));
    if (selectorHost.parentElement !== detailBox) detailBox.replaceChildren(selectorHost, contentHost);
    contentHost.replaceChildren(content);
    refreshDisabled();
  };

  const renderVariantSelector = (): HTMLElement => {
    const group = el("div", { className: "variant-selector" });
    group.setAttribute("role", "radiogroup");
    const created: HTMLInputElement[] = [];
    for (const variant of VARIANTS) {
      const label = el("label", { className: "variant-option" });
      const radio = el("input");
      radio.type = "radio";
      radio.name = "variant";
      radio.value = variant;
      radio.checked = selection?.variant === variant;
      radio.addEventListener("change", () => {
        if (selection !== undefined && radio.checked) {
          selection = { sampleId: selection.sampleId, variant };
          renderDetail();
        }
      });
      created.push(radio);
      label.append(radio, el("span", { text: variant }));
      group.append(label);
    }
    radios = created;
    return group;
  };

  const showDetailFailure = (message: string | undefined): void => {
    detail = undefined;
    radios = [];
    detailBox.replaceChildren(el("p", { className: "detail-failed", text: message ?? COPY.detailFailed }));
    refreshDisabled();
  };

  const loadDetail = async (sampleId: string): Promise<void> => {
    const token = ++detailToken;
    detail = undefined;
    refreshDisabled();
    const result: ApiResult<SampleDetail> = await getSampleDetail(sampleId, deps.fetch);
    if (token !== detailToken) return;
    if (!result.ok) {
      showDetailFailure(result.message);
      return;
    }
    detail = result.value;
    selectorHost.replaceChildren(renderVariantSelector());
    renderDetail();
  };

  const select = (sampleId: string, variant: Variant): void => {
    selection = { sampleId, variant };
    for (const [id, button] of cardButtons) {
      button.classList.toggle("selected", id === sampleId);
      button.setAttribute("aria-pressed", id === sampleId ? "true" : "false");
    }
    void loadDetail(sampleId);
  };

  const renderCards = (samples: readonly SampleSummary[]): void => {
    const map = new Map<string, HTMLButtonElement>();
    cards.replaceChildren();
    for (const sample of samples) {
      const card = el("button", { className: "sample-card" });
      card.type = "button";
      card.append(el("span", { className: "card-name", text: sample.name }));
      card.append(el("span", { className: "card-trap", text: sample.trapLabel }));
      card.addEventListener("click", () => {
        if (!running) select(sample.id, "correct");
      });
      map.set(sample.id, card);
      cards.append(card);
    }
    cardButtons = map;
  };

  const loadCatalog = async (restore: Selection | undefined): Promise<void> => {
    const wake = createWakeTimer({
      ...deps.timers,
      onWake: () => {
        status.replaceChildren(el("p", { text: COPY.wakingCrypt }));
        deps.onWakeChange?.(true);
      },
      onSettled: () => {
        status.replaceChildren();
        deps.onWakeChange?.(false);
      },
    });
    status.replaceChildren();
    wake.start();
    const result = await getSamples(deps.fetch);
    wake.clear();
    if (!result.ok) {
      showStatus(result.message ?? COPY.catalogFailed, () => void loadCatalog(restore));
      return;
    }
    status.replaceChildren();
    renderCards(result.value);
    const target = result.value.find((s) => s.id === restore?.sampleId) ?? result.value[0];
    if (target !== undefined) select(target.id, restore?.variant ?? "correct");
  };

  const loadHealth = async (): Promise<void> => {
    const result = await getHealth(deps.fetch);
    if (result.ok && result.value.oracle === "unavailable") {
      notice.textContent = COPY.oracleUnavailableNotice;
    }
  };

  summon.addEventListener("click", () => {
    if (!running && detail !== undefined && selection !== undefined) deps.onSummon(selection);
  });

  return {
    start(restore?: Selection): void {
      void loadHealth();
      void loadCatalog(restore);
    },
    setProofRunning(value: boolean): void {
      running = value;
      refreshDisabled();
    },
    getSelection: () => selection,
  };
}
