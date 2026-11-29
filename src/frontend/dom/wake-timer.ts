import { WAKE_DELAY_MS } from "../core/wake.js";

/** Injected timer functions, so tests can use fakes. Handles are opaque. */
export interface TimerApi {
  readonly setTimeout: (callback: () => void, delayMs: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
}

export interface WakeTimerDeps extends TimerApi {
  /** Called when WAKE_DELAY_MS passed with no response. */
  readonly onWake: () => void;
  /** Called when a shown wake notice must be removed. */
  readonly onSettled: () => void;
}

export interface WakeTimer {
  /** Call when a request is sent. */
  start(): void;
  /** Call on first headers or first line, or when the request ends. */
  clear(): void;
}

export function createWakeTimer(deps: WakeTimerDeps): WakeTimer {
  let handle: unknown;
  let pending = false;
  let shown = false;

  const clear = (): void => {
    if (pending) {
      deps.clearTimeout(handle);
      pending = false;
    }
    if (shown) {
      shown = false;
      deps.onSettled();
    }
  };

  const start = (): void => {
    clear();
    pending = true;
    handle = deps.setTimeout(() => {
      pending = false;
      shown = true;
      deps.onWake();
    }, WAKE_DELAY_MS);
  };

  return { start, clear };
}
