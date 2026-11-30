import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWakeTimer } from "../../src/frontend/dom/wake-timer.js";

/** Validates: Requirements 3.2, 7.13 */
describe("createWakeTimer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function make() {
    const onWake = vi.fn();
    const onSettled = vi.fn();
    const timer = createWakeTimer({
      setTimeout: (cb, ms) => setTimeout(cb, ms),
      clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      onWake,
      onSettled,
    });
    return { timer, onWake, onSettled };
  }

  it("does not fire when cleared before 3000 ms", () => {
    const { timer, onWake, onSettled } = make();
    timer.start();
    vi.advanceTimersByTime(2999);
    timer.clear();
    vi.advanceTimersByTime(10_000);
    expect(onWake).not.toHaveBeenCalled();
    expect(onSettled).not.toHaveBeenCalled();
  });

  it("fires at 3000 ms", () => {
    const { timer, onWake } = make();
    timer.start();
    vi.advanceTimersByTime(2999);
    expect(onWake).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onWake).toHaveBeenCalledTimes(1);
  });

  it("removes a shown notice when cleared on first byte", () => {
    const { timer, onWake, onSettled } = make();
    timer.start();
    vi.advanceTimersByTime(3000);
    expect(onWake).toHaveBeenCalledTimes(1);
    timer.clear();
    expect(onSettled).toHaveBeenCalledTimes(1);
    timer.clear();
    expect(onSettled).toHaveBeenCalledTimes(1);
  });
});
