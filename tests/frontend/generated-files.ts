import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT: string = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PUBLIC_DIR: string = join(REPO_ROOT, "public");

const MISSING_MESSAGE = "Run npm run build:frontend && npm run build:fonts first";

/** Reads a file under public/. Fails (never skips) when it is missing. */
export function readPublic(relative: string): string {
  const path = join(PUBLIC_DIR, relative);
  if (!existsSync(path)) {
    throw new Error(`${MISSING_MESSAGE} (missing ${path})`);
  }
  return readFileSync(path, "utf8");
}

/** Fails when a generated binary file is missing. */
export function requirePublicFile(relative: string): void {
  const path = join(PUBLIC_DIR, relative);
  if (!existsSync(path)) {
    throw new Error(`${MISSING_MESSAGE} (missing ${path})`);
  }
}
