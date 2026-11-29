import { perfectScoreLine } from "../core/score-format.js";

/** Every fixed string the page shows that the server does not supply (Req 11.9). */
export const COPY = {
  headingCrypt: "The Crypt",
  headingRitual: "The Ritual",
  headingVerdict: "The Verdict",
  headlineItLives: "It lives",
  headlineAlmostFaithful: "Almost faithful. Not yet safe.",
  headlineNotFaithful: "Not faithful",
  perfectScoreLine,
  interruptedTitle: "Interrupted, not a verdict",
  wakingCrypt: "Waking the crypt…",
  unreadable: "The server sent an unreadable response.",
  unreachable: "The server could not be reached.",
  catalogFailed: "The catalog of samples could not be loaded.",
  detailFailed: "The sample could not be loaded.",
  oracleUnavailableNotice: "The oracle is unavailable. A proof may not be able to run.",
  noProofRun: "No proof was run.",
  busyWaiting(attempt: number): string {
    return `The crypt is busy, another soul is being judged… Retry attempt ${attempt}.`;
  },
  httpStatus(status: number): string {
    return `The server answered with HTTP status ${status}.`;
  },
} as const;
