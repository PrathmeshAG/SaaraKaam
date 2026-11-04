// Admin gate for the UI-only build.
//
// IMPORTANT: this is a front-end convenience, not security. Everything here ships to the browser, so a
// determined person can bypass it. It keeps admin screens out of the normal user's way (no links, no
// indexing, a plain 404 at /admin) until the real backend exists. When the backend is added, enforce the
// "admin" role on the server for every admin API call and delete this file.
//
// The passcode is never stored in plain text. Set VITE_ADMIN_PASSCODE_SHA256 (hex SHA-256) in the
// environment. The fallback below is the hash of the development passcode "sabkaam-admin" and MUST be
// replaced before sharing the site publicly.

import { useSyncExternalStore } from "react";
import { ApiError, api, apiEnabled, getAdminToken, setAdminToken } from "@/lib/api";

const DEV_HASH = "acc627aa4dc938ea7c02060affbbfc0bb8de7f9e89a45f9c1fe27444781bf32f";
const ENV_HASH = (import.meta.env?.["VITE_ADMIN_PASSCODE_SHA256"] as string | undefined)
  ?.trim()
  .toLowerCase();
const EXPECTED = ENV_HASH && /^[0-9a-f]{64}$/.test(ENV_HASH) ? ENV_HASH : DEV_HASH;
export const usingDevPasscode = EXPECTED === DEV_HASH;

const KEY = "sab-admin-session";
const SESSION_MS = 30 * 60 * 1000;
const MAX_TRIES = 5;
const LOCK_MS = 60 * 1000;

let tries = 0;
let lockedUntil = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** Constant-time compare so the check does not leak how many characters matched. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readExpiry(): number {
  try {
    const raw = sessionStorage.getItem(KEY);
    const exp = raw ? Number(raw) : 0;
    return Number.isFinite(exp) ? exp : 0;
  } catch {
    return 0;
  }
}
export const isAdminNow = () =>
  readExpiry() > Date.now() && (!apiEnabled || getAdminToken() !== "");

export type AdminWho = { name: string; email: string; role: "owner" | "admin" | "reviewer" };
const WHO_KEY = "sab-admin-who";
export function getAdminWho(): AdminWho | null {
  try {
    const raw = sessionStorage.getItem(WHO_KEY);
    return raw ? (JSON.parse(raw) as AdminWho) : null;
  } catch {
    return null;
  }
}
const rememberWho = (who: AdminWho | undefined) => {
  try {
    if (who) sessionStorage.setItem(WHO_KEY, JSON.stringify(who));
    else sessionStorage.removeItem(WHO_KEY);
  } catch {
    /* the screens just will not show the name */
  }
};
let whoCache = "";
const whoSnapshot = () => {
  const raw = (() => {
    try {
      return sessionStorage.getItem(WHO_KEY) ?? "";
    } catch {
      return "";
    }
  })();
  if (raw !== whoCache) whoCache = raw;
  return whoCache;
};

/** Staff sign in with their own Google account. The server checks the staff list. */
export async function adminLoginGoogle(): Promise<LoginResult> {
  try {
    const { signInWithGoogle } = await import("@/lib/firebase-auth");
    const r = await signInWithGoogle();
    if (r.kind !== "token") return { ok: false, message: "Could not sign in with Google." };
    const res = await api<{ token: string; admin: AdminWho }>("/auth/admin-google", {
      body: { idToken: r.idToken },
    });
    setAdminToken(res.token);
    rememberWho(res.admin);
    sessionStorage.setItem(KEY, String(Date.now() + SESSION_MS));
    emit();
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof ApiError ? e.message : "Google sign-in did not finish. Try again.",
    };
  }
}

export type LoginResult = { ok: true } | { ok: false; message: string };
export async function adminLogin(passcode: string): Promise<LoginResult> {
  const now = Date.now();
  if (now < lockedUntil)
    return {
      ok: false,
      message: `Too many tries. Wait ${Math.ceil((lockedUntil - now) / 1000)} seconds.`,
    };
  if (!passcode || passcode.length > 200) return { ok: false, message: "Enter the passcode." };
  if (typeof crypto === "undefined" || !crypto.subtle)
    return {
      ok: false,
      message: "This browser cannot check the passcode. Use https or localhost.",
    };
  if (apiEnabled) {
    // With a real server the server checks the passcode (and limits wrong tries).
    try {
      const res = await api<{ token: string; admin?: AdminWho }>("/auth/admin", {
        body: { passcode },
      });
      setAdminToken(res.token);
      rememberWho(res.admin);
      sessionStorage.setItem(KEY, String(Date.now() + SESSION_MS));
      emit();
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        message: e instanceof ApiError ? e.message : "Could not reach the server.",
      };
    }
  }
  const hash = await sha256Hex(passcode);
  if (same(hash, EXPECTED)) {
    tries = 0;
    try {
      sessionStorage.setItem(KEY, String(Date.now() + SESSION_MS));
    } catch {
      return { ok: false, message: "Allow site storage to sign in." };
    }
    emit();
    return { ok: true };
  }
  tries += 1;
  if (tries >= MAX_TRIES) {
    tries = 0;
    lockedUntil = Date.now() + LOCK_MS;
    return { ok: false, message: "Too many tries. Wait 60 seconds." };
  }
  return { ok: false, message: "That passcode is not correct." };
}
export function adminLogout() {
  if (apiEnabled) setAdminToken("");
  rememberWho(undefined);
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  // Re-check once a minute so an expired session closes itself, and when another tab signs out.
  const t = window.setInterval(cb, 30_000);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.clearInterval(t);
    window.removeEventListener("storage", cb);
  };
}
/** True only on the client, only with a valid, unexpired admin session. The server always renders false. */
export const useIsAdmin = () => useSyncExternalStore(subscribe, isAdminNow, () => false);

/** Who is signed in to the admin area on this tab, or null. */
export function useAdminWho(): AdminWho | null {
  const raw = useSyncExternalStore(subscribe, whoSnapshot, () => "");
  try {
    return raw ? (JSON.parse(raw) as AdminWho) : null;
  } catch {
    return null;
  }
}
