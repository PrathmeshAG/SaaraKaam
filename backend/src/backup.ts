// Copies every collection to plain files and back. Works with the real Firestore and with the test fake.
import { gunzipSync, gzipSync } from "node:zlib";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FsLike } from "./store/firestore.js";
import { COLLS } from "./store/types.js";

/** One file per collection: one JSON document per line, gzip-compressed. Returns how many documents were saved. */
export async function exportAll(fs: FsLike, dir: string): Promise<Record<string, number>> {
  mkdirSync(dir, { recursive: true });
  const counts: Record<string, number> = {};
  for (const name of COLLS) {
    const snap = await fs.collection(name).get();
    const lines = snap.docs.map((d) => JSON.stringify(d.data()));
    writeFileSync(join(dir, `${name}.jsonl.gz`), gzipSync(lines.join("\n")));
    counts[name] = lines.length;
  }
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ at: new Date().toISOString(), counts }, null, 2));
  return counts;
}

/** Writes the saved documents back. Existing documents with the same id are replaced; others are left alone. */
export async function importAll(fs: FsLike, dir: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".jsonl.gz"))) {
    const name = f.replace(".jsonl.gz", "");
    if (!(COLLS as readonly string[]).includes(name)) continue;
    const text = gunzipSync(readFileSync(join(dir, f))).toString("utf8");
    let n = 0;
    for (const line of text.split("\n").filter(Boolean)) {
      const doc = JSON.parse(line) as { id: string };
      await fs.collection(name).doc(doc.id).set(doc as unknown as Record<string, unknown>);
      n += 1;
    }
    counts[name] = n;
  }
  return counts;
}
