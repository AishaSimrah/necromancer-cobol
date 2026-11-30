import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProofSession, type ProofSession } from "../../src/frontend/dom/proof-session.js";
import { COPY } from "../../src/frontend/dom/copy.js";
import type { StreamEvent } from "../../src/frontend/core/view-state.js";

const BUSY_BODY = '{"type":"error","code":"busy","message":"busy"}\n';
const PROGRESS = '{"type":"progress","group":"g","completed":1,"target":2,"matched":1,"mismatches":0,"inconclusive":0}\n';

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(0);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

interface Harness {
  readonly session: ProofSession;
  readonly events: StreamEvent[];
  readonly fetchMock: ReturnType<typeof vi.fn>;
  readonly wake: { start: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> };
  readonly pagehide: () => void;
}

function make(responder: () => Promise<Response>): Harness {
  const events: StreamEvent[] = [];
  const fetchMock = vi.fn((input: string, init?: RequestInit) => {
    void input;
    void init;
    return responder();
  });
  const wake = { start: vi.fn(), clear: vi.fn() };
  let hide: () => void = () => undefined;
  const session = createProofSession({
    fetch: fetchMock,
    dispatch: (e) => events.push(e),
    wake,
    page: { addEventListener: (_t, l) => (hide = l) },
    setTimeout: (cb, ms) => setTimeout(cb, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  });
  return { session, events, fetchMock, wake, pagehide: () => hide() };
}

const busy = (): Promise<Response> => Promise.resolve(new Response(BUSY_BODY, { status: 429 }));
const kinds = (events: readonly StreamEvent[]): string[] => events.map((e) => e.kind);

/** Validates: Requirements 4.7, 4.8, 5.1, 5.3, 7.8, 7.12, 7.13, 7.16, 7.17 */
describe("createProofSession", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends a body with exactly sampleId and variant", async () => {
    const h = make(() => Promise.resolve(new Response(PROGRESS, { status: 200 })));
    h.session.start("interest", "faithful");
    await flush();
    expect(h.fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = h.fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/prove");
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["sampleId", "variant"]);
    expect(body).toEqual({ sampleId: "interest", variant: "faithful" });
  });

  it("retries busy every 5000 ms and gives up after 6 retries", async () => {
    const h = make(busy);
    h.session.start("tax", "v");
    await flush();
    expect(h.fetchMock).toHaveBeenCalledTimes(1);
    for (let n = 1; n <= 6; n++) {
      await vi.advanceTimersByTimeAsync(4999);
      await flush();
      expect(h.fetchMock).toHaveBeenCalledTimes(n);
      await vi.advanceTimersByTimeAsync(1);
      await flush();
      expect(h.fetchMock).toHaveBeenCalledTimes(n + 1);
    }
    await vi.advanceTimersByTimeAsync(60_000);
    await flush();
    expect(h.fetchMock).toHaveBeenCalledTimes(7);
    const waits = h.events.filter((e) => e.kind === "busy-wait").map((e) => (e as { attempt: number }).attempt);
    expect(waits).toEqual([1, 2, 3, 4, 5, 6]);
    expect(h.events[h.events.length - 1]?.kind).toBe("busy-exhausted");
  });

  it("cancel clears the retry timer and sends no further request", async () => {
    const h = make(busy);
    h.session.start("tax", "v");
    await flush();
    expect(kinds(h.events)).toEqual(["busy-wait"]);
    h.session.cancel();
    await vi.advanceTimersByTimeAsync(30_000);
    await flush();
    expect(h.fetchMock).toHaveBeenCalledTimes(1);
    expect(kinds(h.events)).toEqual(["busy-wait", "cancelled"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("pagehide stops the session without a further request", async () => {
    const h = make(busy);
    h.session.start("tax", "v");
    await flush();
    h.pagehide();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(h.fetchMock).toHaveBeenCalledTimes(1);
  });

  it("aborts on an unreadable line and dispatches unreadable", async () => {
    const h = make(() => Promise.resolve(new Response("not json\n", { status: 200 })));
    h.session.start("tax", "v");
    await flush();
    expect(h.events).toEqual([{ kind: "unreadable", message: COPY.unreadable }]);
    const init = h.fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.signal?.aborted).toBe(true);
  });

  it("dispatches stream-ended when the stream ends without a terminal line", async () => {
    const h = make(() => Promise.resolve(new Response(PROGRESS, { status: 200 })));
    h.session.start("tax", "v");
    await flush();
    expect(kinds(h.events)).toEqual(["progress", "stream-ended"]);
  });

  it("maps a network failure to the unreachable client failure", async () => {
    const h = make(() => Promise.reject(new TypeError("fail")));
    h.session.start("tax", "v");
    await flush();
    expect(h.events).toEqual([
      { kind: "client-failure", failure: { source: "client", kind: "unreachable", message: COPY.unreachable } },
    ]);
  });

  it("maps a non-200 without an Error_Line to the http-status client failure", async () => {
    const h = make(() => Promise.resolve(new Response("<html>oops</html>", { status: 502 })));
    h.session.start("tax", "v");
    await flush();
    expect(h.events).toEqual([
      {
        kind: "client-failure",
        failure: { source: "client", kind: "http-status", message: COPY.httpStatus(502), status: 502 },
      },
    ]);
  });
});
