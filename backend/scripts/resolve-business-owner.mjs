/**
 * Resolve Firebase Authentication UID to SaaraKaam's internal users.id.
 * Read-only: this script never writes to Firestore.
 *
 * Run from backend/:
 *   node scripts/resolve-business-owner.mjs <FIREBASE_AUTH_UID>
 *
 * Uses FIREBASE_PROJECT_ID and FIREBASE_SERVICE_ACCOUNT from backend/.env
 * (or equivalent shell environment variables).
 */
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

try {
  process.loadEnvFile(".env");
} catch {
  // Environment variables may be injected by the shell.
}

const authUid = process.argv[2]?.trim();
const projectId = process.env.FIREBASE_PROJECT_ID;
const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT;

if (!authUid) {
  console.error("Usage: node scripts/resolve-business-owner.mjs <FIREBASE_AUTH_UID>");
  process.exit(1);
}
if (!projectId) {
  console.error("Missing FIREBASE_PROJECT_ID in backend/.env.");
  process.exit(1);
}

let credential;
if (serviceAccountRaw) {
  try {
    credential = cert(JSON.parse(serviceAccountRaw));
  } catch {
    console.error("FIREBASE_SERVICE_ACCOUNT must be the complete service-account JSON on one line.");
    process.exit(1);
  }
}

if (getApps().length === 0) initializeApp({ projectId, ...(credential ? { credential } : {}) });

const db = getFirestore();
const matches = await db.collection("users").where("authUid", "==", authUid).limit(3).get();

if (matches.empty) {
  console.log("No users document matched this Firebase UID.");
  process.exit(2);
}
if (matches.size !== 1) {
  console.error(`Expected exactly one users document; found ${matches.size}. Do not add any ID to the allowlist until this is resolved.`);
  for (const doc of matches.docs) console.error(`- documentId=${doc.id}, users.id=${String(doc.get("id") ?? "")}`);
  process.exit(3);
}

const doc = matches.docs[0];
const internalId = doc.get("id");
if (typeof internalId !== "string" || !internalId.trim()) {
  console.error("Matched document has no valid users.id field.");
  process.exit(4);
}

console.log("Firebase UID matched exactly one user.");
console.log(`Firebase authUid: ${authUid}`);
console.log(`Firestore document ID: ${doc.id}`);
console.log(`Internal users.id: ${internalId}`);
console.log(`Document ID equals users.id: ${doc.id === internalId ? "yes" : "NO"}`);
if (doc.id !== internalId) {
  console.error("Document ID and users.id do not match. Investigate this record before adding any value to the allowlist.");
  process.exit(5);
}
console.log("");
console.log("Only the internal users.id belongs in BUSINESS_FLOW_ALLOWED_USER_IDS.");
