import type { DisplayError } from "../core/view-state.js";
import { COPY } from "./copy.js";
import { button, el, heading } from "./dom-util.js";

export interface ErrorViewDeps {
  readonly onReturn: () => void;
}

export const RETURN_TO_CRYPT = "Return to the Crypt";

/** Text lines for an error, per the design mapping table. Pure, no DOM. */
export function errorLines(error: DisplayError): readonly string[] {
  if (error.source === "client") return [error.message];
  const lines = [error.message, `Code: ${error.code}`];
  if (error.code === "oracle_unavailable") lines.push(COPY.noProofRun);
  return lines;
}

/** Renders an error view: text only, never a score, always a way back to the Crypt. */
export function renderErrorView(root: HTMLElement, error: DisplayError, deps: ErrorViewDeps): void {
  const body = el("div", { className: "error-body" });
  for (const line of errorLines(error)) body.append(el("p", { className: "error-line", text: line }));
  root.replaceChildren(
    heading(COPY.headingRitual),
    body,
    button(RETURN_TO_CRYPT, "btn-return", deps.onReturn),
  );
}
