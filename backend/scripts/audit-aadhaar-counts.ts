// Read-only audit. Usage from backend/: npx tsx scripts/audit-aadhaar-counts.ts
// Reads only the legacy verification collections and prints aggregate counts; it never writes or logs document data.
import { ensureFirebaseApp } from "../src/firebase.js";
await ensureFirebaseApp();
const { getFirestore } = await import("firebase-admin/firestore");
const db = getFirestore();
const [verificationSnap, imageSnap] = await Promise.all([
  db.collection("verifications").get(),
  db.collection("verificationImages").get(),
]);
const aadhaarIds = new Set(verificationSnap.docs.filter(doc => doc.get("idType") === "Aadhaar").map(doc => doc.id));
const fullAadhaarNumbers = verificationSnap.docs.filter(doc => {
  if (doc.get("idType") !== "Aadhaar") return false;
  const sealed = doc.get("idNumberSealed"), raw = doc.get("idNumber");
  return (typeof sealed === "string" && sealed.length > 0)
    || (typeof raw === "string" && /^\d{12}$/.test(raw.replace(/\D/g, "")));
}).length;
const aadhaarImages = imageSnap.docs.filter(doc => aadhaarIds.has(doc.id) && typeof doc.get("sealed") === "string").length;
process.stdout.write(`legacy_full_aadhaar_number_records=${fullAadhaarNumbers}\nlegacy_aadhaar_image_records_to_review=${aadhaarImages}\n`);
