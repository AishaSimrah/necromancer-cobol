import {
  initialRitualState,
  reduceStreamEvent,
  type StreamEvent,
  type ViewName,
  type ViewState,
} from "../core/view-state.js";
import type { Selection } from "../core/selection.js";
import { COPY } from "./copy.js";
import { verdictGhostCount } from "../core/ghost-count.js";
import {
  addVerdictGhosts,
  createCryptSkeleton,
  createRitualGhosts,
  playSummonSmoke,
  setSkeletonFast,
  wakeNotice,
  type MotionDeps,
  type RitualGhosts,
} from "./decorations.js";
import { createCryptView, type CryptView } from "./crypt-view.js";
import { renderErrorView } from "./error-view.js";
import { createProofSession, type ProofSession } from "./proof-session.js";
import { createRitualView, type RitualView } from "./ritual-view.js";
import { renderInterruptedView, renderVerdictView } from "./verdict-view.js";
import { createWakeTimer } from "./wake-timer.js";

interface Shells {
  readonly app: HTMLElement;
  readonly live: HTMLElement;
  readonly crypt: HTMLElement;
  readonly cryptRoot: HTMLElement;
  readonly ritual: HTMLElement;
  readonly ritualWake: HTMLElement;
  readonly ritualRoot: HTMLElement;
  readonly ritualStage: HTMLElement;
  readonly verdict: HTMLElement;
}

function required(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`Missing element #${id} in index.html`);
  return node;
}

function findShells(): Shells {
  return {
    app: required("app"),
    live: required("live-region"),
    crypt: required("view-crypt"),
    cryptRoot: required("crypt-root"),
    ritual: required("view-ritual"),
    ritualWake: required("ritual-wake"),
    ritualRoot: required("ritual-root"),
    ritualStage: required("ritual-stage"),
    verdict: required("view-verdict"),
  };
}

function sectionFor(view: ViewName, shells: Shells): HTMLElement {
  switch (view) {
    case "crypt":
      return shells.crypt;
    case "ritual":
    case "busy":
      return shells.ritual;
    case "verdict":
    case "error":
    case "interrupted":
      return shells.verdict;
    default:
      return assertNever(view);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled view: ${String(value)}`);
}

/** The text-free Verdict ghost container rendered by the Verdict view. */
function graveyardIn(verdict: HTMLElement): HTMLElement {
  const node = verdict.querySelector<HTMLElement>(".ghost-graveyard");
  if (node === null) throw new Error("Missing .ghost-graveyard in the Verdict view");
  return node;
}

function selectedSampleName(shells: Shells, selection: Selection): string {
  const name = shells.cryptRoot.querySelector(".sample-card.selected .card-name");
  return name?.textContent ?? selection.sampleId;
}

export function boot(): void {
  const shells = findShells();
  const timers = {
    setTimeout: (callback: () => void, delayMs: number): unknown => window.setTimeout(callback, delayMs),
    clearTimeout: (handle: unknown): void => window.clearTimeout(handle as number),
  };
  const fetchFn = (input: string, init?: RequestInit): Promise<Response> => window.fetch(input, init);
  const reducedMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let state: ViewState = initialRitualState();
  let current: ViewName = "crypt";
  let selection: Selection | undefined;
  let ritualView: RitualView | undefined;
  const motion: MotionDeps = { timers, reducedMotion };
  let ritualGhosts: RitualGhosts = createRitualGhosts(shells.ritualStage, motion);

  const announceAndFocus = (view: ViewName): void => {
    const section = sectionFor(view, shells);
    const headingNode = section.querySelector<HTMLElement>(".view-heading");
    shells.live.textContent = headingNode?.textContent ?? "";
    headingNode?.focus();
  };

  const showSection = (view: ViewName): void => {
    for (const section of [shells.crypt, shells.ritual, shells.verdict]) {
      section.hidden = section !== sectionFor(view, shells);
    }
  };

  const returnToCrypt = (): void => {
    state = initialRitualState();
    setView("crypt");
  };

  const render = (view: ViewName): void => {
    switch (view) {
      case "crypt":
        return;
      case "ritual":
      case "busy":
        ritualView?.update(state);
        if (state.latestProgress !== undefined) {
          ritualGhosts.update(state.latestProgress.completed, state.latestProgress.target);
        }
        return;
      case "verdict":
        if (state.report !== undefined && selection !== undefined) {
          const report = state.report;
          renderVerdictView(shells.verdict, report, {
            sampleName: selectedSampleName(shells, selection),
            selection,
            onReturn: returnToCrypt,
            requestAnimationFrame: (cb) => window.requestAnimationFrame(cb),
            prefersReducedMotion: reducedMotion,
          });
          addVerdictGhosts(
            graveyardIn(shells.verdict),
            verdictGhostCount(report.mismatchCount, report.mismatches.length, report.matchScore),
          );
        }
        return;
      case "interrupted":
        renderInterruptedView(shells.verdict, state, returnToCrypt);
        return;
      case "error":
        if (state.error !== undefined) renderErrorView(shells.verdict, state.error, { onReturn: returnToCrypt });
        return;
      default:
        assertNever(view);
    }
  };

  const setView = (view: ViewName): void => {
    const changed = view !== current;
    current = view;
    cryptView.setProofRunning(view === "ritual" || view === "busy");
    showSection(view);
    if (view !== "ritual" && view !== "busy") ritualGhosts.finish();
    // Terminal views render once, so the Verdict ghosts rise only once.
    const terminal = view === "verdict" || view === "interrupted" || view === "error";
    if (changed || !terminal) render(view);
    if (changed) announceAndFocus(view);
  };

  const dispatch = (event: StreamEvent): void => {
    state = reduceStreamEvent(state, event);
    setView(state.view);
  };

  const cryptSkeleton = createCryptSkeleton();
  shells.crypt.append(cryptSkeleton);

  const wake = createWakeTimer({
    ...timers,
    onWake: () => {
      shells.ritualWake.replaceChildren(...wakeNotice(COPY.wakingCrypt));
      setSkeletonFast(cryptSkeleton, true);
    },
    onSettled: () => {
      shells.ritualWake.replaceChildren();
      setSkeletonFast(cryptSkeleton, false);
    },
  });

  const session: ProofSession = createProofSession({ ...timers, fetch: fetchFn, dispatch, wake, page: window });

  const cryptView: CryptView = createCryptView(shells.cryptRoot, {
    fetch: fetchFn,
    timers,
    onWakeChange: (waking: boolean): void => setSkeletonFast(cryptSkeleton, waking),
    onSummon: (chosen: Selection): void => {
      selection = chosen;
      state = initialRitualState();
      ritualGhosts.finish();
      ritualGhosts = createRitualGhosts(shells.ritualStage, motion);
      playSummonSmoke(shells.app, motion);
      ritualView = createRitualView(shells.ritualRoot, {
        onCancel: () => session.cancel(),
        now: () => Date.now(),
      });
      shells.ritualWake.replaceChildren();
      setView("ritual");
      session.start(chosen.sampleId, chosen.variant);
    },
  });

  showSection("crypt");
  cryptView.start();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
