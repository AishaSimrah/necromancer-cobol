import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { runEquivalence } from "../../src/equivalence/index.js";
import type { CompiledHandle, RunResult } from "../../src/oracle/index.js";
import { createApp, type App } from "../../src/server/app.js";
import { contentTypeFor } from "../../src/server/static-files.js";
import type { AppDeps, OracleBackend } from "../../src/server/types.js";
import { getSample, getTranslation } from "../../src/translator/index.js";
import { PUBLIC_DIR, requirePublicFile } from "./generated-files.js";

interface Reply {
  readonly status: number;
  readonly contentType: string | undefined;
  readonly bytes: number;
}

interface Expectation {
  readonly urlPath: string;
  readonly file: string;
  readonly contentType: string;
}

const EXPECTED: readonly Expectation[] = [
  { urlPath: "/", file: "index.html", contentType: "text/html; charset=utf-8" },
  { urlPath: "/app.js", file: "app.js", contentType: "text/javascript; charset=utf-8" },
  { urlPath: "/app.css", file: "app.css", contentType: "text/css; charset=utf-8" },
  { urlPath: "/fonts/jetbrains-mono-400.woff2", file: "fonts/jetbrains-mono-400.woff2", contentType: "font/woff2" },
  { urlPath: "/decor/skeleton.svg", file: "decor/skeleton.svg", contentType: "image/svg+xml; charset=utf-8" },
];

const NO_RESULT: RunResult = {
  status: "environment_error",
  stdout: "",
  stderr: "",
  exitCode: null,
  truncated: false,
  durationMs: 0,
  message: "fake backend",
};

/** Fake Oracle: static serving never touches it. */
const fakeBackend: OracleBackend = {
  compileCobol: () => Promise.resolve(NO_RESULT),
  runCompiled: () => Promise.resolve(NO_RESULT),
  releaseHandle: () => Promise.resolve(),
  isCompiledHandle: (value: unknown): value is CompiledHandle => {
    void value;
    return false;
  },
  shutdown: () => Promise.resolve(),
};

const throwingEngine = ((): Promise<never> =>
  Promise.reject(new Error("engine must not run"))) as unknown as typeof runEquivalence;

function makeDeps(staticRoot: string): AppDeps {
  return {
    config: {
      port: 0,
      defaultCaseCount: 1000,
      maxCaseCount: 2000,
      timeBudgetMs: 60_000,
      workRoot: path.join(os.tmpdir(), "necro-frontend-smoke-work"),
    },
    timings: {
      abortBackstopGraceMs: 50,
      engineExitGraceMs: 50,
      probeTimeoutMs: 500,
      probeMinIntervalMs: 0,
      shutdownDeadlineMs: 500,
    },
    backend: fakeBackend,
    engine: throwingEngine,
    catalog: { getSample, getTranslation },
    staticRoot,
    cobcVersion: () => Promise.resolve("3.1.2.0"),
    logger: { line: () => undefined },
    now: () => Date.now(),
    execAllowed: true,
  };
}

function get(port: number, urlPath: string): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, method: "GET", path: urlPath, headers: { Connection: "close" }, agent: false },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            contentType: res.headers["content-type"],
            bytes: Buffer.concat(chunks).length,
          });
        });
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("static front end smoke test", () => {
  let app: App;
  let port: number;

  beforeAll(async () => {
    for (const item of EXPECTED) requirePublicFile(item.file);
    app = createApp(makeDeps(PUBLIC_DIR));
    port = await new Promise<number>((resolve, reject) => {
      app.server.once("error", reject);
      app.server.listen(0, "127.0.0.1", () => {
        resolve((app.server.address() as AddressInfo).port);
      });
    });
  });

  afterAll(async () => {
    if (app !== undefined) await app.shutdown();
  });

  for (const item of EXPECTED) {
    it(`GET ${item.urlPath} answers 200 with ${item.contentType}`, async () => {
      const reply = await get(port, item.urlPath);
      expect(reply.status).toBe(200);
      expect(reply.contentType).toBe(item.contentType);
      expect(reply.contentType).toBe(contentTypeFor(item.file));
      expect(reply.bytes).toBeGreaterThan(0);
    });
  }
});
