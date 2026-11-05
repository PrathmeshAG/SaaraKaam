// Turns the Firebase service-account key file into ONE line you can paste into Vercel.
//   node scripts/service-account-oneline.mjs path/to/key.json
// Paste the printed line as the FIREBASE_SERVICE_ACCOUNT environment variable. Never commit the key file.
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/service-account-oneline.mjs path/to/service-account.json");
  process.exit(1);
}
const key = JSON.parse(readFileSync(file, "utf8"));
for (const field of ["project_id", "client_email", "private_key"]) {
  if (!key[field]) {
    console.error(`This file has no "${field}". Download it again from Firebase console > Project settings > Service accounts.`);
    process.exit(1);
  }
}
console.log(JSON.stringify(key));
console.error(`\nOK for project ${key.project_id}. Paste the line above as FIREBASE_SERVICE_ACCOUNT in Vercel.`);
