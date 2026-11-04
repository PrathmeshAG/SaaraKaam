import { config } from "./config.js";
import { ensureFirebaseApp } from "./firebase.js";

/** Who Firebase (or the dev stand-in) says the person is. */
export type Identity = {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  provider: "google" | "password" | "dev";
};

/** Anything that can turn the token the app sends into an Identity. */
export interface IdentityVerifier {
  verify(idToken: string): Promise<Identity | null>;
}

export const firebaseVerifier: IdentityVerifier = {
  async verify(idToken) {
    await ensureFirebaseApp();
    const { getAuth } = await import("firebase-admin/auth");
    try {
      // checkRevoked: a disabled or signed-out-everywhere account is refused.
      const t = await getAuth().verifyIdToken(idToken, true);
      if (!t.email) return null;
      const provider = t.firebase?.sign_in_provider === "google.com" ? "google" : "password";
      return {
        uid: t.uid,
        email: t.email.toLowerCase(),
        emailVerified: t.email_verified === true,
        name: typeof t["name"] === "string" ? t["name"] : "",
        provider,
      };
    } catch {
      return null;
    }
  },
};

/**
 * For trying the app without a Firebase project: the token is "dev:email:name".
 * It refuses to exist in production.
 */
export const devVerifier: IdentityVerifier = {
  async verify(idToken) {
    if (config.production) return null;
    const m = /^dev:([^:\s@]+@[^:\s@]+\.[^:\s]+):?(.*)$/.exec(idToken);
    if (!m) return null;
    const email = (m[1] as string).toLowerCase();
    return { uid: `dev-${email}`, email, emailVerified: true, name: m[2] ?? "", provider: "dev" };
  },
};

export const defaultVerifier = (): IdentityVerifier =>
  config.authProvider === "firebase" ? firebaseVerifier : devVerifier;
