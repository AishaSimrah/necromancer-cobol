import type { ProgressWire } from "../../server/wire.js";
import { shouldAnnounce } from "../core/announce.js";
import type { ViewState } from "../core/view-state.js";
import { COPY } from "./copy.js";
import { button, el, heading } from "./dom-util.js";

export interface RitualViewDeps {
  readonly onCancel: () => void;
  readonly now: () => number;
}

export interface RitualView {
  /** Renders a ritual or busy ViewState. Never shows a score or a percentage. */
  update(state: ViewState): void;
}

const PROGRESS_STEPS = 20;

export function progressStepClass(completed: number, target: number): string {
  const ratio = target > 0 && Number.isFinite(completed) ? Math.min(1, Math.max(0, completed / target)) : 0;
  return `progress-step-${Math.floor(ratio * PROGRESS_STEPS)}`;
}

function progressText(progress: ProgressWire): string {
  return `${progress.completed} of ${progress.target}`;
}

export function createRitualView(root: HTMLElement, deps: RitualViewDeps): RitualView {
  const title = heading(COPY.headingRitual);
  const text = el("p", { className: "ritual-progress-text", text: "0 of …" });
  const track = el("div", { className: "progress-track" });
  const bar = el("div", { className: "progress-bar progress-step-0" });
  track.append(bar);
  const counts = el("p", { className: "ritual-counts" });
  const group = el("p", { className: "ritual-group" });
  const busy = el("p", { className: "ritual-busy" });
  const live = el("div", { className: "sr-only" });
  live.setAttribute("aria-live", "polite");
  const cancel = button("Cancel", "btn-cancel", deps.onCancel);
  root.replaceChildren(title, busy, text, track, counts, group, cancel, live);

  let lastAnnouncedAt: number | undefined;

  const announce = (message: string): void => {
    const now = deps.now();
    if (!shouldAnnounce(lastAnnouncedAt, now)) return;
    lastAnnouncedAt = now;
    live.textContent = message;
  };

  const renderProgress = (progress: ProgressWire): void => {
    const message = progressText(progress);
    text.textContent = message;
    bar.className = `progress-bar ${progressStepClass(progress.completed, progress.target)}`;
    counts.textContent = `matched ${progress.matched} · mismatches ${progress.mismatches} · inconclusive ${progress.inconclusive}`;
    group.textContent = progress.group;
    announce(message);
  };

  return {
    update(state: ViewState): void {
      busy.textContent = state.view === "busy" && state.busyAttempt !== undefined ? COPY.busyWaiting(state.busyAttempt) : "";
      if (state.latestProgress !== undefined) renderProgress(state.latestProgress);
    },
  };
}
