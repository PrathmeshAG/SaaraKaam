// Usage:  npx tsx scripts/backup.ts [folder]            saves everything to backups/<date>/
//         npx tsx scripts/backup.ts --restore <folder>   puts a saved copy back (asks for --yes)
import { join } from "node:path";
import { exportAll, importAll } from "../src/backup.js";
import { ensureFirebaseApp } from "../src/firebase.js";
import type { FsLike } from "../src/store/firestore.js";

await ensureFirebaseApp();
const { getFirestore } = await import("firebase-admin/firestore");
const db = getFirestore() as unknown as FsLike;
const args = process.argv.slice(2);
if (args[0] === "--restore") {
  const dir = args[1];
  if (!dir) throw new Error("Give the folder to restore from.");
  if (!args.includes("--yes")) {
    console.log(`This writes the saved documents in ${dir} into the live database. Run again with --yes to continue.`);
    process.exit(1);
  }
  console.log("Restored:", await importAll(db, dir));
} else {
  const dir = args[0] ?? join("backups", new Date().toISOString().slice(0, 10));
  const counts = await exportAll(db, dir);
  console.log(`Saved to ${dir}:`, counts);
}
