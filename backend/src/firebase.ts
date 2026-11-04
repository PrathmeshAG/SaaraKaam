// One place that starts the Firebase Admin app, shared by the database and by sign-in checks.
import { config } from "./config.js";

let started = false;

export async function ensureFirebaseApp(): Promise<void> {
  if (started) return;

  const { initializeApp, cert, applicationDefault, getApps } = await import("firebase-admin/app");
  if (getApps().length > 0) {
    started = true;
    return;
  }

  let serviceAccount: Record<string, unknown> | undefined;
  if (config.firebaseServiceAccount) {
    try {
      serviceAccount = JSON.parse(config.firebaseServiceAccount) as Record<string, unknown>;
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT must contain the complete service-account JSON on one line.");
    }
  }

  const projectId =
    config.firebaseProjectId ||
    (typeof serviceAccount?.["project_id"] === "string" ? serviceAccount["project_id"] : "") ||
    process.env["GCLOUD_PROJECT"] ||
    process.env["GOOGLE_CLOUD_PROJECT"] ||
    "";

  if (!projectId) {
    throw new Error(
      "Firebase project ID is missing. Set FIREBASE_PROJECT_ID in Vercel to your Firebase Project ID (Firebase Console → Project settings → General).",
    );
  }

  if (!serviceAccount) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT is missing. Add the complete Firebase Admin service-account JSON as a Vercel environment variable; do not use a local credentials file on Vercel.",
    );
  }

  initializeApp({
    credential: cert(serviceAccount as Parameters<typeof cert>[0]),
    projectId,
  });
  started = true;
}
