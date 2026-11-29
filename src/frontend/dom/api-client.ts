import type { ErrorWire, HealthBody, SampleDetail, SampleSummary } from "../../server/wire.js";
import { classifyLine, type ClassifiedLine } from "../core/classify-line.js";
import { createLineSplitter } from "../core/ndjson.js";
import type { ClientDisplayError } from "../core/view-state.js";
import { COPY } from "./copy.js";

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type ApiResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string | undefined };

export type ProveOutcome =
  | { readonly kind: "stream"; readonly lines: AsyncGenerator<ClassifiedLine, void, undefined> }
  | { readonly kind: "error"; readonly status: number; readonly error: ErrorWire }
  | { readonly kind: "client-failure"; readonly failure: ClientDisplayError }
  | { readonly kind: "aborted" };

function parseErrorLine(text: string): ErrorWire | undefined {
  const first = text.split("\n").find((line) => line.trim() !== "");
  if (first === undefined) return undefined;
  const classified = classifyLine(first);
  return classified.kind === "error" ? classified.value : undefined;
}

async function readErrorBody(response: Response): Promise<ErrorWire | undefined> {
  try {
    return parseErrorLine(await response.text());
  } catch {
    return undefined;
  }
}

async function getJson<T>(path: string, fetchFn: FetchFn): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetchFn(path);
  } catch {
    return { ok: false, message: undefined };
  }
  if (response.status !== 200) {
    const error = await readErrorBody(response);
    return { ok: false, message: error?.message };
  }
  try {
    return { ok: true, value: (await response.json()) as T };
  } catch {
    return { ok: false, message: undefined };
  }
}

export function getHealth(fetchFn: FetchFn = fetch): Promise<ApiResult<HealthBody>> {
  return getJson<HealthBody>("/api/health", fetchFn);
}

export function getSamples(fetchFn: FetchFn = fetch): Promise<ApiResult<readonly SampleSummary[]>> {
  return getJson<readonly SampleSummary[]>("/api/samples", fetchFn);
}

export function getSampleDetail(id: string, fetchFn: FetchFn = fetch): Promise<ApiResult<SampleDetail>> {
  return getJson<SampleDetail>(`/api/samples/${encodeURIComponent(id)}`, fetchFn);
}

async function* streamLines(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<ClassifiedLine, void, undefined> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const splitter = createLineSplitter();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const line of splitter.push(decoder.decode(value, { stream: true }))) {
        if (line.trim() !== "") yield classifyLine(line);
      }
    }
    for (const line of splitter.push(decoder.decode())) {
      if (line.trim() !== "") yield classifyLine(line);
    }
    for (const line of splitter.flush()) {
      if (line.trim() !== "") yield classifyLine(line);
    }
  } catch {
    // Read failure or abort: the stream just ends; the caller decides what that means.
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function clientFailure(kind: ClientDisplayError["kind"], message: string, status?: number): ProveOutcome {
  const failure: ClientDisplayError =
    status === undefined ? { source: "client", kind, message } : { source: "client", kind, message, status };
  return { kind: "client-failure", failure };
}

export async function startProve(
  sampleId: string,
  variant: string,
  signal: AbortSignal,
  fetchFn: FetchFn = fetch,
): Promise<ProveOutcome> {
  let response: Response;
  try {
    response = await fetchFn("/api/prove", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sampleId, variant }),
      signal,
    });
  } catch {
    return signal.aborted ? { kind: "aborted" } : clientFailure("unreachable", COPY.unreachable);
  }
  if (response.status === 200 && response.body !== null) {
    return { kind: "stream", lines: streamLines(response.body) };
  }
  const error = await readErrorBody(response);
  if (error !== undefined) return { kind: "error", status: response.status, error };
  if (signal.aborted) return { kind: "aborted" };
  return clientFailure("http-status", COPY.httpStatus(response.status), response.status);
}
