import { decorationAttrs, type DecorationKind } from "../core/decor-spec.js";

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