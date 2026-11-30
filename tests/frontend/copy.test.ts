import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { COPY } from "../../src/frontend/dom/copy.js";

/** Validates: Requirements 7.8, 7.12, 11.9 */
describe("COPY", () => {
  it("httpStatus contains the status number", () => {
    expect(COPY.httpStatus(503)).toContain("503");
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 599 }), (status) => COPY.httpStatus(status).includes(String(status))),
    );
  });

  it("busyWaiting contains the attempt number and the required text", () => {
    expect(COPY.busyWaiting(3)).toContain("The crypt is busy, another soul is being judged…");
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), (n) => {
        const text = COPY.busyWaiting(n);
        return text.includes(String(n)) && text.includes("The crypt is busy, another soul is being judged…");
      }),
    );
  });

  it("no copy string claims proof or guarantee", () => {
    const strings: string[] = [];
    for (const value of Object.values(COPY)) {
      if (typeof value === "string") strings.push(value);
    }
    strings.push(COPY.busyWaiting(1), COPY.httpStatus(500));
    expect(strings.length).toBeGreaterThan(10);
    for (const s of strings) expect(s).not.toMatch(/proven|proof of|guarantee/i);
  });
});
