// Copies the pure rule files from the frontend so both sides use the same rules.
// Run: npm run sync   (the test "shared rules are in sync" fails if you forget).
import { copyFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const FILES = ["workers", "flow", "schedule", "payments", "admin-data", "contact", "geo", "zones", "ranking", "resume", "legal-defaults", "sabkaam"];
const here = dirname(fileURLToPath(import.meta.url));
const from = join(here, "../../frontend/src/lib");
const to = join(here, "../src/shared");

export function inSync() {
  return FILES.every((f) => {
    const a = join(from, `${f}.ts`), b = join(to, `${f}.ts`);
    return !existsSync(a) || (existsSync(b) && readFileSync(a, "utf8") === readFileSync(b, "utf8"));
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(to, { recursive: true });
  for (const f of FILES) copyFileSync(join(from, `${f}.ts`), join(to, `${f}.ts`));
  console.log(`Synced ${FILES.length} files into src/shared`);
}
