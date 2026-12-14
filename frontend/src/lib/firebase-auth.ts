// Google and email sign-in through Firebase. Loaded only when someone actually signs in.
import { ApiError, exchangeIdToken, setToken } from "@/lib/api";

const env = import.meta.env as Record<string, string | undefined>;
const config = {
  apiKey: env["VITE_FIREBASE_API_KEY"] ?? "",
  authDomain: env["VITE_FIREBASE_AUTH_DOMAIN"] ?? "",
  projectId: env["VITE_FIREBASE_PROJECT_ID"] ?? "",
  appId: env["VITE_FIREBASE_APP_ID"] ?? "",
};
/** False on a test server without a Firebase project: sign-in then uses the dev stand-in. */
export const firebaseConfigured = config.apiKey !== "" && config.projectId !== "";

const MESSAGES: Record<string, string> = {
  "auth/invalid-email": "That email does not look right.",
  "auth/invalid-credential": "Email or password is not right.",
  "auth/wrong-password": "Email or password is not right.",
  "auth/user-not-found": "Email or password is not right.",
  "auth/email-already-in-use": "This email already has an account. Sign in instead.",
  "auth/weak-password": "Use a password with at least 6 characters.",
  "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
  "auth/popup-closed-by-user": "The Google window was closed before finishing.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups and try again.",
  "auth/network-request-failed": "Cannot reach the internet. Check your connection.",
  "auth/user-disabled": "This account has been disabled. Contact support.",
};
export const authError = (e: unknown): string => {
  if (e instanceof ApiError) return e.message;
  const code = (e as { code?: string } | null)?.code ?? "";
  return MESSAGES[code] ?? "Sign-in did not work. Try again.";
};

async function sdk() {
  const [{ initializeApp, getApps }, auth] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
  ]);
  const app = getApps()[0] ?? initializeApp(config);
  return { auth, instance: auth.getAuth(app) };
}

export type AuthResult =
  { kind: "token"; idToken: string } | { kind: "verify-email"; email: string };

/** Refreshes the SaaraKaam session from the already signed-in Firebase user. */
export async function refreshAppSession(): Promise<boolean> {
  if (!firebaseConfigured) return false;
  try {
    const { instance } = await sdk();
    // Wait for Firebase to finish restoring its persisted user before reading currentUser.
    await instance.authStateReady();
    const currentUser = instance.currentUser;
    if (!currentUser) return false;
    const idToken = await currentUser.getIdToken(true);
    const session = await exchangeIdToken(idToken);
    setToken(session.token);
    return true;
  } catch {
    // The caller must treat every refresh failure as an expired app session.
    return false;
  }
}

/** Clears the stale app session and notifies the app shell to clear its hydrated signed-in state. */
export async function clearExpiredAppSession(): Promise<void> {
  setToken("");
  if (typeof window !== "undefined") window.dispatchEvent(new Event("sabkaam:session-expired"));
  await firebaseSignOut().catch(() => undefined);
}

export async function signInWithGoogle(): Promise<AuthResult> {
  if (!firebaseConfigured) throw new Error("not-configured");
  const { auth, instance } = await sdk();
  const cred = await auth.signInWithPopup(instance, new auth.GoogleAuthProvider());
  return { kind: "token", idToken: await cred.user.getIdToken() };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  name: string,
): Promise<AuthResult> {
  if (!firebaseConfigured) return { kind: "token", idToken: `dev:${email}:${name}` };
  const { auth, instance } = await sdk();
  const cred = await auth.createUserWithEmailAndPassword(instance, email, password);
  if (name) await auth.updateProfile(cred.user, { displayName: name });
  await auth.sendEmailVerification(cred.user);
  await auth.signOut(instance);
  return { kind: "verify-email", email };
}

export async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  if (!firebaseConfigured) return { kind: "token", idToken: `dev:${email}:` };
  const { auth, instance } = await sdk();
  const cred = await auth.signInWithEmailAndPassword(instance, email, password);
  if (!cred.user.emailVerified) {
    await auth.sendEmailVerification(cred.user);
    await auth.signOut(instance);
    return { kind: "verify-email", email };
  }
  return { kind: "token", idToken: await cred.user.getIdToken() };
}

export async function sendReset(email: string): Promise<void> {
  if (!firebaseConfigured) return;
  const { auth, instance } = await sdk();
  await auth.sendPasswordResetEmail(instance, email);
}

export async function firebaseSignOut(): Promise<void> {
  if (!firebaseConfigured) return;
  const { auth, instance } = await sdk();
  await auth.signOut(instance);
}
