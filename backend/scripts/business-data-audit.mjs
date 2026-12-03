/**
 * Read-only audit of existing business/job data.
 *
 * Run from backend/:
 *   node scripts/business-data-audit.mjs
 *
 * Requires FIREBASE_PROJECT_ID and FIREBASE_SERVICE_ACCOUNT in backend/.env
 * (or the equivalent environment variables). This script never writes data.
 */
import { readFileSync } from "node:fs";
import { process } from "node:process";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

try {
  process.loadEnvFile(".env");
} catch {
  // Environment variables may be injected by the shell/CI.
}

const projectId = process.env.FIREBASE_PROJECT_ID;
const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT;

if (!projectId || !serviceAccountRaw) {
  console.error("Missing FIREBASE_PROJECT_ID or FIREBASE_SERVICE_ACCOUNT.");
  console.error("Set them in backend/.env or export them in your shell.");
  process.exit(1);
}

let serviceAccount;
try {
  serviceAccount = JSON.parse(serviceAccountRaw);
} catch {
  console.error("FIREBASE_SERVICE_ACCOUNT must be the complete service-account JSON on one line.");
  process.exit(1);
}

if (getApps().length === 0) {
  initializeApp({ credential: cert(serviceAccount), projectId });
}

const db = getFirestore();
const count = async (query) => {
  const snap = await query.count().get();
  return snap.data().count;
};
const safeText = (value) => (typeof value === "string" ? value.trim() : "");
const looksTest = (value) => /(^|\\b)(test|demo|sample|dummy|fake|example|qa|staging)(\\b|$)/i.test(value);

const [allListings, jobListings, workPosts, businessesSnapshot] = await Promise.all([
  count(db.collection("listings")),
  count(db.collection("listings").where("kind", "==", "Job")),
  count(db.collection("listings").where("kind", "==", "Work post")),
  db.collection("businesses").get(),
]);

const businessRows = businessesSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
const namedBusinesses = businessRows.filter((row) => safeText(row.name));
const listingSamples = await db.collection("listings").orderBy("createdAt", "desc").limit(50).get();

const businessTestCount = namedBusinesses.filter((row) =>
  looksTest([row.name, row.category, row.city, row.about].join(" ")),
).length;
const businessRealLikeCount = namedBusinesses.length - businessTestCount;
const listingDocs = listingSamples.docs.map((doc) => doc.data());
const listingTestCount = listingDocs.filter((row) =>
  looksTest([row.title, row.owner, row.city, row.description].join(" ")),
).length;
const listingRealLikeCount = listingDocs.length - listingTestCount;

console.log("\\nSaaraKaam read-only data audit");
console.log("==============================");
console.log(`Firestore project: ${projectId}`);
console.log("No documents were created, updated, or deleted.");
console.log("");
console.log("Exact counts");
console.log(`- listings (all kinds): ${allListings}`);
console.log(`- job listings:         ${jobListings}`);
console.log(`- work posts:           ${workPosts}`);
console.log(`- business documents:   ${businessRows.length}`);
console.log(`- businesses with name:${namedBusinesses.length}`);
console.log("");
console.log("Data-quality indicators (heuristic, not a definitive authenticity check)");
console.log(`- businesses with test/demo-like text: ${businessTestCount}`);
console.log(`- businesses without test/demo-like text: ${businessRealLikeCount}`);
console.log(`- recent listing sample size: ${listingDocs.length} (maximum 50)`);
console.log(`- sampled listings with test/demo-like text: ${listingTestCount}`);
console.log(`- sampled listings without test/demo-like text: ${listingRealLikeCount}`);
console.log("");
console.log("Business sample (name/category/city only; no contact details):");
for (const row of namedBusinesses.slice(0, 20)) {
  console.log(`- ${safeText(row.name) || "(unnamed)"} | ${safeText(row.category)} | ${safeText(row.city)}`);
}
console.log("");
console.log("Recent job sample (title/city/createdAt only; no owner or contact details):");
for (const row of listingDocs.filter((item) => item.kind === "Job").slice(0, 20)) {
  console.log(`- ${safeText(row.title)} | ${safeText(row.city)} | ${safeText(row.createdAt)}`);
}
console.log("");
console.log("Interpretation: test/demo-like text is only a flag for manual review. A record without those words is not automatically verified as real.");
