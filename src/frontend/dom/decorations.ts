import { decorationAttrs, type DecorationKind } from "../core/decor-spec.js";
import { ritualGhostCount, ritualSpeedStep } from "../core/ghost-count.js";

/** Creates a decorative element (div for fog, img otherwise). Attributes are set with setAttribute only. */
export function createDecoration(kind: DecorationKind): HTMLElement {
  const node = document.createElement(kind === "fog" ? "div" : "img");
  for (const [name, value] of Object.entries(decorationAttrs(kind))) {
    node.setAttribute(name, value);
  }
  return node;
}

/** Wake notice: the "Waking the crypt…" line and the Skeleton, always shown and removed together. */
export function wakeNotice(text: string): readonly [HTMLElement, HTMLElement] {
  const line = document.createElement("p");
  line.textContent = text;
  return [line, createDecoration("skeleton")];
}

export const SKELETON_FAST_CLASS = "skeleton-fast";

/** The one permanent Crypt skeleton, hanging in the right gutter. Created once by boot. */
export function createCryptSkeleton(): HTMLElement {
  const skeleton = createDecoration("skeleton");
  skeleton.classList.add("crypt-skeleton");
  return skeleton;
}

/** Faster swing while "Waking the crypt…" is shown. */
export function setSkeletonFast(skeleton: HTMLElement, fast: boolean): void {
  if (fast) skeleton.classList.add(SKELETON_FAST_CLASS);
  else skeleton.classList.remove(SKELETON_FAST_CLASS);
}

export interface TimerApi {
  readonly setTimeout: (callback: () => void, delayMs: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
}

export interface MotionDeps {
  readonly timers: TimerApi;
  /** True when `prefers-reduced-motion: reduce` matches. */
  readonly reducedMotion: () => boolean;
}

export const SUMMON_SMOKE_MS = 1000;
export const GHOST_FADE_MS = 600;
const VERDICT_GHOST_MAX = 20;

export interface RitualGhosts {
  /** Sets the ghost count and speed from a progress line. No-op under reduced motion. */
  update(completed: number, target: number): void;
  /** Fades the ghosts and the smoke out, then removes them. */
  finish(): void;
}

function ghostKind(index: number): DecorationKind {
  return index % 2 === 0 ? "ghost-a" : "ghost-b";
}

function removeSpeedClasses(node: HTMLElement): void {
  for (const name of Array.from(node.classList)) {
    if (name.startsWith("ghost-speed-")) node.classList.remove(name);
  }
}

/** Ritual ghosts and smoke, appended to `host`. */
export function createRitualGhosts(host: HTMLElement, deps: MotionDeps): RitualGhosts {
  let ghosts: HTMLElement[] = [];
  let smoke: HTMLElement | undefined;

  const grow = (count: number): void => {
    while (ghosts.length < count) {
      const ghost = createDecoration(ghostKind(ghosts.length));
      ghost.classList.add(`ghost-slot-${ghosts.length + 1}`);
      host.append(ghost);
      ghosts.push(ghost);
    }
  };

  return {
    update(completed: number, target: number): void {
      if (deps.reducedMotion()) return;
      if (smoke === undefined) {
        smoke = createDecoration("smoke");
        smoke.classList.add("ritual-smoke");
        host.append(smoke);
      }
      grow(ritualGhostCount(completed, target));
      const speed = `ghost-speed-${ritualSpeedStep(completed, target)}`;
      for (const ghost of ghosts) {
        removeSpeedClasses(ghost);
        ghost.classList.add(speed);
      }
    },
    finish(): void {
      const leaving = smoke === undefined ? ghosts : [...ghosts, smoke];
      ghosts = [];
      smoke = undefined;
      for (const node of leaving) node.classList.add("decor-fade-out");
      if (leaving.length === 0) return;
      deps.timers.setTimeout(() => {
        for (const node of leaving) node.remove();
      }, GHOST_FADE_MS);
    },
  };
}

/** Smoke plume for the Summon button. Removed after SUMMON_SMOKE_MS (below 1200 ms). */
export function playSummonSmoke(host: HTMLElement, deps: MotionDeps): void {
  if (deps.reducedMotion()) return;
  const plume = createDecoration("smoke");
  plume.classList.add("summon-smoke");
  host.append(plume);
  deps.timers.setTimeout(() => plume.remove(), SUMMON_SMOKE_MS);
}

/** Red ghosts that rise once in the Verdict. Returns the number added. */
export function addVerdictGhosts(host: HTMLElement, count: number): number {
  const total = Math.min(VERDICT_GHOST_MAX, Math.max(0, Math.floor(count)));
  for (let index = 0; index < total; index += 1) {
    const ghost = createDecoration("verdict-ghost");
    ghost.classList.add("verdict-ghost-rise", `verdict-ghost-${index + 1}`);
    host.append(ghost);
  }
  return total;
}
