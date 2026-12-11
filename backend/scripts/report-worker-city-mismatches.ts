// Read-only report: list workers whose service city differs from their account city.
// Usage: cd backend && npx tsx scripts/report-worker-city-mismatches.ts
// This script performs Firestore reads only. It contains no write/update/delete operations.
import { ensureFirebaseApp } from "../src/firebase.js";
import type { UserDoc, WorkerDoc } from "../src/domain/docs.js";

await ensureFirebaseApp();
const { getFirestore } = await import("firebase-admin/firestore");
const db = getFirestore();

const normalize = (value: unknown) =>
  typeof value === "string" ? value.trim().toLocaleLowerCase("en-IN") : "";

const workersSnapshot = await db.collection("workers").get();
const mismatches: Array<{
  workerId: string;
  workerName: string;
  ownerId: string;
  workerCity: string;
  userCity: string | null;
  reason: "city-mismatch" | "user-document-missing";
}> = [];

for (const doc of workersSnapshot.docs) {
  const worker = { id: doc.id, ...doc.data() } as WorkerDoc;
  if (!worker.ownerId) continue;
  const userSnapshot = await db.collection("users").doc(worker.ownerId).get();
  const user = userSnapshot.exists
    ? ({ id: userSnapshot.id, ...userSnapshot.data() } as UserDoc)
    : undefined;

  if (!user || normalize(worker.city) !== normalize(user.city)) {
    mismatches.push({
      workerId: worker.id,
      workerName: worker.name ?? "",
      ownerId: worker.ownerId,
      workerCity: worker.city ?? "",
      userCity: user?.city ?? null,
      reason: user ? "city-mismatch" : "user-document-missing",
    });
  }
}

console.log(JSON.stringify({
  mode: "DRY-RUN — READ ONLY",
  workersScanned: workersSnapshot.size,
  mismatchCount: mismatches.length,
  mismatches,
}, null, 2));
