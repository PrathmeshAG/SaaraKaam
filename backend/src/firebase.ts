// One place that starts the Firebase Admin app, shared by the database and by sign-in checks.
import { config } from "./config.js";

let started = false;
export async function ensureFirebaseApp(): Promise<void> {
  if (started) return;
  const { initializeApp, cert, applicationDefault, getApps } = await import("firebase-admin/app");
  if (getApps().length === 0)
    initializeApp({
      credential: config.firebaseServiceAccount
        ? cert(JSON.parse(config.firebaseServiceAccount))
        : applicationDefault(),
      ...(config.firebaseProjectId ? { projectId: config.firebaseProjectId } : {}),
    });
  started = true;
}
