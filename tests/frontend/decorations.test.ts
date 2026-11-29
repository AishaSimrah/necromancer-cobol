import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";
import {
  addVerdictGhosts,
  createCryptSkeleton,
  createRitualGhosts,
  setSkeletonFast,
  type MotionDeps,
} from "../../src/frontend/dom/decorations.js";
import { renderGraveyard } from "../../src/frontend/dom/verdict-view.js";

/** Minimal DOM stand-in: just what decorations.ts and renderGraveyard use. */
class FakeElement {
  readonly children: FakeElement[] = [];
  readonly attrs = new Map<string, string>();
  private readonly names = new Set<string>();
  readonly classList = {
    add: (...names: string[]): void => {
      for (const n of names) this.names.add(n);
    },
    remove: (n: string): void => void this.names.delete(n),
    has: (n: string): boolean => this.names.has(n),
    clear: (): void => this.names.clear(),
  };
  parent: FakeElement | undefined;
  textContent = "";
  constructor(readonly tag: string) {}  set className(value: string) {
    this.classList.clear();
    for (const n of value.split(" ")) if (n !== "") this.classList.add(n);
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  append(child: FakeElement): void {
    child.parent = this;
    this.children.push(child);
  }
  remove(): void {
    const siblings = this.parent?.children;
    if (siblings !== undefined) siblings.splice(siblings.indexOf(this), 1);
    this.parent = undefined;
  }
}

function asHtml(node: FakeElement): HTMLElement {
  return node as unknown as HTMLElement;
}

const css = readFileSync("public/app.css", "utf8");
const html = readFileSync("public/index.html", "utf8");

function rule(selector: string): string {
  const match = new RegExp(`(?:^|\\n)${selector.replace(".", "\\.")} \\{([^}]*)\\}`).exec(css);
  return match?.[1] ?? "";
}

beforeEach(() => {
  vi.stubGlobal("document", { createElement: (tag: string): FakeElement => new FakeElement(tag) });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ghost-graveyard", () => {
  it("is an aria-hidden, text-free container", () => {
    const graveyard = renderGraveyard() as unknown as FakeElement;
    expect(graveyard.classList.has("ghost-graveyard")).toBe(true);
    expect(graveyard.attrs.get("aria-hidden")).toBe("true");
    expect(graveyard.textContent).toBe("");
  });

  it("receives ghosts as in-flow children, each aria-hidden, capped at 20", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 60 }), (count) => {
        const host = new FakeElement("div");
        const added = addVerdictGhosts(asHtml(host), count);
        expect(added).toBe(Math.min(20, count));
        expect(host.children).toHaveLength(added);
        for (const ghost of host.children) {
          expect(ghost.attrs.get("aria-hidden")).toBe("true");
          expect(ghost.textContent).toBe("");
        }
      }),
    );
  });

  it("styles the container in flow with reserved height and no fixed ghosts", () => {
    const box = rule(".ghost-graveyard");
    expect(box).toMatch(/display:\s*flex/);
    expect(box).toMatch(/flex-wrap:\s*wrap/);
    expect(box).toMatch(/overflow:\s*hidden/);
    expect(box).toMatch(/height:\s*80px/);
    expect(box).not.toMatch(/position:\s*(fixed|absolute)/);
    expect(rule(".verdict-ghost-rise")).not.toMatch(/position:/);
    expect(rule(".verdict-ghost-rise")).toMatch(/opacity:\s*0\.7/);
    for (let n = 1; n <= 20; n += 1) expect(rule(`.verdict-ghost-${n}`)).not.toMatch(/left:/);
  });
});

describe("ritual-stage", () => {
  const reduced = (value: boolean): MotionDeps => ({
    timers: { setTimeout: () => 0, clearTimeout: () => undefined },
    reducedMotion: () => value,
  });

  it("holds the ghosts and the smoke, and nothing else", () => {
    const stage = new FakeElement("div");
    createRitualGhosts(asHtml(stage), reduced(false)).update(5, 10);
    const smoke = stage.children.filter((c) => c.classList.has("ritual-smoke"));
    expect(smoke).toHaveLength(1);
    expect(stage.children.length).toBeGreaterThan(1);
    expect(stage.children.every((c) => c.attrs.get("aria-hidden") === "true")).toBe(true);
  });

  it("adds nothing under reduced motion", () => {
    const stage = new FakeElement("div");
    createRitualGhosts(asHtml(stage), reduced(true)).update(5, 10);
    expect(stage.children).toHaveLength(0);
  });

  it("is a positioned, clipped, text-free block in index.html and slots are absolute", () => {
    expect(html).toMatch(/<div id="ritual-stage" class="ritual-stage" aria-hidden="true"><\/div>/);
    const box = rule(".ritual-stage");
    expect(box).toMatch(/position:\s*relative/);
    expect(box).toMatch(/overflow:\s*hidden/);
    expect(box).toMatch(/height:\s*200px/);
    for (let n = 1; n <= 12; n += 1) expect(rule(`.ghost-slot-${n}`)).toMatch(/position:\s*absolute/);
    expect(rule(".ritual-smoke")).toMatch(/position:\s*absolute/);
  });
});

describe("crypt skeleton", () => {
  it("is a single aria-hidden, text-free image and toggles skeleton-fast", () => {
    const skeleton = createCryptSkeleton() as unknown as FakeElement;
    expect(skeleton.tag).toBe("img");
    expect(skeleton.attrs.get("aria-hidden")).toBe("true");
    expect(skeleton.attrs.get("src")).toBe("/decor/skeleton.svg");
    expect(skeleton.attrs.get("alt")).toBe("");
    expect(skeleton.classList.has("crypt-skeleton")).toBe(true);
    setSkeletonFast(asHtml(skeleton), true);
    expect(skeleton.classList.has("skeleton-fast")).toBe(true);
    setSkeletonFast(asHtml(skeleton), false);
    expect(skeleton.classList.has("skeleton-fast")).toBe(false);
  });

  it("the Crypt wake text does not create a second skeleton (wakeNotice is for the Ritual)", () => {
    const crypt = readFileSync("src/frontend/dom/crypt-view.ts", "utf8");
    expect(crypt).not.toMatch(/wakeNotice|createDecoration/);
    const boot = readFileSync("src/frontend/dom/boot.ts", "utf8");
    expect(boot.match(/createCryptSkeleton\(\)/g)).toHaveLength(1);
    expect(boot).toMatch(/wakeNotice\(COPY\.wakingCrypt\)/);
  });

  it("is hidden by default, shown only from 1100px, pointer-events none, swings with transform only", () => {
    expect(rule(".crypt-skeleton")).toMatch(/display:\s*none/);
    const wide = /@media \(min-width: 1100px\) \{([\s\S]*?)\r?\n\}\r?\n/.exec(css)?.[1] ?? "";
    expect(wide).toMatch(/\.crypt-skeleton \{[^}]*display:\s*block/);
    expect(wide).toMatch(/\.crypt-skeleton \{[^}]*pointer-events:\s*none/);
    expect(wide).toMatch(/\.crypt-skeleton \{[^}]*top:\s*0/);
    expect(wide).toMatch(/\.crypt-skeleton\.skeleton-fast/);
    const swing = /@keyframes skeleton-swing \{([\s\S]*?)\r?\n\}\r?\n/.exec(css)?.[1] ?? "";
    expect(swing).toMatch(/transform:/);
    expect(swing).not.toMatch(/left|top|width|margin/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.crypt-skeleton,\s*\.crypt-skeleton\.skeleton-fast \{\s*animation:\s*none/);
    expect(rule(".decor")).toMatch(/pointer-events:\s*none/);
  });
});

describe("decor svg files", () => {
  const read = (name: string): string => readFileSync(`public/decor/${name}.svg`, "utf8");
  const forbidden = /<style|style=|<script|\son\w+=|<image|<use|<foreignObject|https?:\/\/(?!www\.w3\.org\/2000\/svg)/;

  it("every decor file is a plain SVG with no forbidden constructs", () => {
    for (const name of ["skeleton", "ghost-a", "ghost-b", "verdict-ghost", "smoke"]) {
      const text = read(name);
      expect(text).toMatch(/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      expect(text).not.toMatch(forbidden);
      expect(text).not.toMatch(/(?<!xlink:)href=/);
    }
  });

  it("smoke.svg is five to seven gradient circles with no paths", () => {
    const text = read("smoke");
    const circles = text.match(/<circle /g) ?? [];
    expect(circles.length).toBeGreaterThanOrEqual(5);
    expect(circles.length).toBeLessThanOrEqual(7);
    expect(text).toMatch(/<radialGradient/);
    expect(text).toMatch(/stop-opacity="0"/);
    expect(text).not.toMatch(/<path|stroke/);
    for (const fill of text.match(/fill="[^"]*"/g) ?? []) expect(fill).toMatch(/^fill="url\(#[\w-]+\)"$/);
  });
});
