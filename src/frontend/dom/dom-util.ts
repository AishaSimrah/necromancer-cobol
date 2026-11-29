export interface ElementOptions {
  readonly className?: string;
  readonly text?: string;
}

/** Creates an element; text is always inserted through textContent. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElementOptions = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className !== undefined) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  return node;
}

export function button(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const node = el("button", { className, text });
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

/** Screen heading that boot.ts can focus (tabindex -1). */
export function heading(text: string): HTMLHeadingElement {
  const node = el("h2", { className: "view-heading", text });
  node.setAttribute("tabindex", "-1");
  return node;
}
