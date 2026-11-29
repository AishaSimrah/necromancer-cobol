import {
  initialBusyState,
  nextBusyStep,
  type BusyEvent,
  type BusyState,
  type BusyStep,
} from "../core/busy-retry.js";
import type { ClassifiedLine } from "../core/classify-line.js";
import type { StreamEvent } from "../core/view-state.js";
import { startProve, type FetchFn, type ProveOutcome } from "./api-client.js";
import { COPY } from "./copy.js";
import type { TimerApi, WakeTimer } from "./wake-timer.js";

export interface PageEvents {
  addEventListener(type: "pagehide", listener: () => void): void;
}

export interface ProofSessionDeps extends TimerApi {
  readonly fetch: FetchFn;
  readonly dispatch: (event: StreamEvent) => void;
  readonly wake: WakeTimer;
  readonly page: PageEvents;
}

export interface ProofSession {
  start(sampleId: string, variant: string): void;
  cancel(): void;
}

interface Run {
  readonly sampleId: string;
  readonly variant: string;
  busy: BusyState;
  controller: AbortController | undefined;
  timer: unknown;
  timerPending: boolean;
  active: boolean;
}

function toStreamEvent(line: ClassifiedLine): StreamEvent {
  return line.kind === "unreadable" ? { kind: "unreadable", message: COPY.unreadable } : line;
}

export function createProofSession(deps: ProofSessionDeps): ProofSession {
  let run: Run | undefined;

  const isCurrent = (r: Run): boolean => run === r && r.active;

  const clearRetryTimer = (r: Run): void => {
    if (r.timerPending) {
      deps.clearTimeout(r.timer);
      r.timerPending = false;
    }
  };

  const halt = (r: Run): void => {
    r.active = false;
    clearRetryTimer(r);
    r.controller?.abort();
    deps.wake.clear();
  };

  const finish = (r: Run, event: StreamEvent): void => {
    r.active = false;
    deps.wake.clear();
    deps.dispatch(event);
  };

  const feed = (r: Run, event: BusyEvent): BusyStep => {
    const transition = nextBusyStep(r.busy, event);
    r.busy = transition.state;
    return transition.step;
  };

  const readStream = async (
    r: Run,
    controller: AbortController,
    lines: AsyncGenerator<ClassifiedLine, void, undefined>,
  ): Promise<void> => {
    for await (const line of lines) {
      if (!isCurrent(r)) return;
      deps.wake.clear();
      const event = toStreamEvent(line);
      if (event.kind === "progress") {
        deps.dispatch(event);
        continue;
      }
      if (event.kind === "unreadable") controller.abort();
      finish(r, event);
      return;
    }
    if (isCurrent(r)) finish(r, { kind: "stream-ended" });
  };

  const executeStep = (r: Run, step: BusyStep): void => {
    switch (step.kind) {
      case "wait":
        deps.dispatch({ kind: "busy-wait", attempt: step.attempt });
        r.timerPending = true;
        r.timer = deps.setTimeout(() => onTimer(r), step.delayMs);
        return;
      case "send":
        void send(r);
        return;
      case "give-up":
        finish(r, { kind: "busy-exhausted", error: step.error });
        return;
      case "cancelled":
      case "finished":
      case "none":
        return;
    }
  };

  const onTimer = (r: Run): void => {
    r.timerPending = false;
    if (!isCurrent(r)) return;
    executeStep(r, feed(r, { kind: "timer-fired" }));
  };

  const handleOutcome = async (r: Run, controller: AbortController, outcome: ProveOutcome): Promise<void> => {
    switch (outcome.kind) {
      case "aborted":
        return;
      case "client-failure":
        feed(r, { kind: "other-response" });
        finish(r, { kind: "client-failure", failure: outcome.failure });
        return;
      case "error":
        if (outcome.status === 429 && outcome.error.code === "busy") {
          executeStep(r, feed(r, { kind: "busy-response", error: outcome.error }));
          return;
        }
        feed(r, { kind: "other-response" });
        finish(r, { kind: "error", value: outcome.error });
        return;
      case "stream":
        feed(r, { kind: "other-response" });
        await readStream(r, controller, outcome.lines);
        return;
    }
  };

  const send = async (r: Run): Promise<void> => {
    const controller = new AbortController();
    r.controller = controller;
    deps.wake.start();
    const outcome = await startProve(r.sampleId, r.variant, controller.signal, deps.fetch);
    if (!isCurrent(r)) return;
    deps.wake.clear();
    await handleOutcome(r, controller, outcome);
  };

  deps.page.addEventListener("pagehide", () => {
    if (run !== undefined) halt(run);
  });

  return {
    start(sampleId, variant) {
      if (run !== undefined) halt(run);
      const r: Run = {
        sampleId,
        variant,
        busy: initialBusyState(),
        controller: undefined,
        timer: undefined,
        timerPending: false,
        active: true,
      };
      run = r;
      void send(r);
    },
    cancel() {
      const r = run;
      if (r === undefined || !r.active) return;
      feed(r, { kind: "cancel" });
      halt(r);
      deps.dispatch({ kind: "cancelled" });
    },
  };
}
