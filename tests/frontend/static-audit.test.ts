import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decorationAttrs, type DecorationKind } from "../../src/frontend/core/decor-spec.js";
import { PUBLIC_DIR, REPO_ROOT, readPublic, requirePublicFile } from "./generated-files.js";

// Static audit of the built page. Validates: Requirements 1.3, 1.4, 1.6, 1.7, 10.1, 10.4, 10.9, 12.7, 12.8, 12.9

const KINDS: readonly DecorationKind[] = ["skeleton", "ghost-a", "ghost-b", "verdict-ghost", "smoke", "fog"];
const PAGE_FILES: readonly string[] = ["index.html", "app.css", "app.js"];
const ABSOLUTE_URL = /(?:https?:)?\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;

function stripSvgNamespace(text: string): string {
  return text.replace(/xmlns(?::\w+)?\s*=\s*"[^"]*"/g, "");
}

function keyframeBlocks(css: string): Array<{ name: string; body: string }> {
  const blocks: Array<{ name: string; body: string }> = [];
  const header = /@keyframes\s+([\w-]+)\s*\{/g;
  let match: RegExpExecArray | null = header.exec(css);
  while (match !== null) {
    let depth = 1;
    let i = header.lastIndex;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth += 1;
      if (css[i] === "}") depth -= 1;
      i += 1;
    }
    blocks.push({ name: match[1] ?? "", body: css.slice(header.lastIndex, i - 1) });
    match = header.exec(css);
  }
  return blocks;
}

function declaredProperties(body: string): string[] {
  const props: string[] = [];
  const decl = /([a-z-]+)\s*:/gi;
  for (const rule of body.matchAll(/\{([^{}]*)\}/g)) {
    for (const m of (rule[1] ?? "").matchAll(decl)) props.push((m[1] ?? "").toLowerCase());
  }
  return props;
}

describe("static audit: page files", () => {
  it("has no inline style attribute, style element, inline script or third-party URL", () => {
    for (const file of PAGE_FILES) {
      const text = readPublic(file);
      expect(text, `${file} style attribute`).not.toMatch(/\sstyle\s*=\s*["']/i);
      expect(text, `${file} <style`).not.toMatch(/<style/i);
      expect(text, `${file} third-party URL`).not.toMatch(ABSOLUTE_URL);
    }
    const html = readPublic("index.html");
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      expect(m[1] ?? "", "script must have src").toMatch(/\ssrc\s*=/i);
      expect((m[2] ?? "").trim(), "inline script body").toBe("");
    }
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
  });

  it("app.js uses no HTML-string or style-writing APIs", () => {
    const js = readPublic("app.js");
    for (const banned of ["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", ".style.", 'setAttribute("style"']) {
      expect(js.includes(banned), `app.js contains ${banned}`).toBe(false);
    }
    expect(js).not.toMatch(/setAttribute\(\s*'style'/);
  });

  it("generated fonts exist", () => {
    for (const f of ["jetbrains-mono-400.woff2", "jetbrains-mono-700.woff2", "cinzel-400.woff2"]) {
      requirePublicFile(join("fonts", f));
    }
  });
});

describe("static audit: decorations", () => {
  it("every decoration kind is aria-hidden and has no style or tabindex", () => {
    for (const kind of KINDS) {
      const attrs = decorationAttrs(kind);
      expect(attrs["aria-hidden"], kind).toBe("true");
      expect(attrs["style"], kind).toBeUndefined();
      expect(attrs["tabindex"], kind).toBeUndefined();
    }
  });

  it("decoration markup in index.html is aria-hidden", () => {
    const html = readPublic("index.html");
    for (const m of html.matchAll(/<[a-z]+\b[^>]*(?:data-decoration|class\s*=\s*"[^"]*\bdecor\b|\/decor\/)[^>]*>/gi)) {
      expect(m[0], "decoration element").toMatch(/aria-hidden\s*=\s*"true"/);
    }
    expect(html).toMatch(/id="ritual-stage"[^>]*aria-hidden="true"|aria-hidden="true"[^>]*id="ritual-stage"/);
  });

  it("@keyframes animate only transform and opacity", () => {
    const blocks = keyframeBlocks(readPublic("app.css"));
    expect(blocks.length).toBeGreaterThan(0);
    for (const { name, body } of blocks) {
      for (const prop of declaredProperties(body)) {
        expect(["transform", "opacity", "animation-timing-function"], `${name} animates ${prop}`).toContain(prop);
      }
    }
  });
});

describe("static audit: package.json", () => {
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  it("dependencies equals decimal.js only", () => {
    expect(Object.keys(pkg.dependencies ?? {})).toEqual(["decimal.js"]);
  });

  it("@fontsource packages are devDependencies only", () => {
    expect(Object.keys(pkg.dependencies ?? {}).filter((n) => n.startsWith("@fontsource/"))).toEqual([]);
    expect(Object.keys(pkg.devDependencies ?? {}).filter((n) => n.startsWith("@fontsource/")).length).toBeGreaterThan(0);
  });
});

describe("static audit: public/decor/*.svg", () => {
  const dir = join(PUBLIC_DIR, "decor");
  const files = readdirSync(dir).filter((f) => f.endsWith(".svg"));

  it("has the expected artwork", () => {
    expect(files.length).toBeGreaterThanOrEqual(5);
  });

  for (const file of files) {
    it(`${file} has no style, script, handlers, data: or external href`, () => {
      const text = stripSvgNamespace(readFileSync(join(dir, file), "utf8"));
      expect(text).not.toMatch(/<style/i);
      expect(text).not.toMatch(/\sstyle\s*=/i);
      expect(text).not.toMatch(/<script/i);
      expect(text).not.toMatch(/\son[a-z]+\s*=/i);
      expect(text).not.toMatch(/data:/i);
      for (const m of text.matchAll(/(?:xlink:)?href\s*=\s*"([^"]*)"/gi)) {
        expect(m[1] ?? "", "href must be a local fragment").toMatch(/^#/);
      }
      expect(text).not.toMatch(ABSOLUTE_URL);
    });
  }
});
