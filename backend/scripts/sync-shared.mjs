// Copies the pure rule files from the frontend so both sides use the same rules.
// Run: npm run sync   (the test "shared rules are in sync" fails if you forget).
// The server runs as plain Node ESM, which needs ".js" at the end of relative imports,
// so the copy adds it. The comparison ignores that difference and spacing.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const FILES = ["workers", "flow", "schedule", "payments", "admin-data", "contact", "geo", "zones", "ranking", "resume", "legal-defaults", "sabkaam", "govid"];
const here = dirname(fileURLToPath(import.meta.url));
const from = join(here, "../../frontend/src/lib");
const to = join(here, "../src/shared");

const withJs = (s) => s.replace(/(from\s+["']\.\/[\w-]+)(["'])/g, "$1.js$2");
const plain = (s) => s.replace(/(from\s+["']\.\/[\w-]+)\.js(["'])/g, "$1$2").replace(/\s+/g, " ").trim();

export function inSync() {
  return FILES.every((f) => {
    const a = join(from, `${f}.ts`), b = join(to, `${f}.ts`);
    return !existsSync(a) || (existsSync(b) && plain(readFileSync(a, "utf8")) === plain(readFileSync(b, "utf8")));
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(to, { recursive: true });
  for (const f of FILES) writeFileSync(join(to, `${f}.ts`), withJs(readFileSync(join(from, `${f}.ts`), "utf8")));
  console.log(`Synced ${FILES.length} files into src/shared`);
}
