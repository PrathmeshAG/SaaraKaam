// Talks to the SaaraKaam backend. When VITE_API_URL is not set the app stays in demo mode.
const BASE = (import.meta.env["VITE_API_URL"] as string | undefined)?.replace(/\/$/, "") ?? "";
const TOKEN_KEY = "sab-kaam-token";

export const apiEnabled = BASE !== "";
export const API_BASE = BASE;

const ADMIN_KEY = "sab-kaam-admin-token";
export const getAdminToken = (): string => {
  try {
    return window.sessionStorage.getItem(ADMIN_KEY) ?? "";
  } catch {
    return "";
  }
};
/** The admin token lives only in this tab, so closing the tab signs the staff member out. */
export const setAdminToken = (token: string) => {
  try {
    if (token) window.sessionStorage.setItem(ADMIN_KEY, token);
    else window.sessionStorage.removeItem(ADMIN_KEY);
    window.dispatchEvent(new Event("sabkaam:admin-token"));
  } catch {
    /* storage blocked: staff sign in again */
  }
};

export const getToken = (): string => {
  try {
    return window.localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
};
export const setToken = (token: string) => {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
    window.dispatchEvent(new Event("sabkaam:token"));
  } catch {
    /* storage blocked: the person signs in again next visit */
  }
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const OFFLINE_MESSAGE = "You are offline. Connect to the internet and try again.";
export const WEAK_NETWORK_MESSAGE = "Your internet connection is weak, so the server did not answer in time. Please try again.";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** True for an error that means "the network failed" (offline, no answer, timed out), not "the server said no". */
export const isNetworkError = (e: unknown) => e instanceof ApiError && e.status === 0;

export async function api<T>(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    admin?: boolean;
    /** Give up waiting after this long (a weak connection otherwise leaves a spinner for minutes). */
    timeoutMs?: number;
    /** Extra tries when the network fails. Reads try again by themselves; writes only when asked. */
    retries?: number;
  } = {},
): Promise<T> {
  const token = init.admin ? getAdminToken() : getToken();
  const method = init.method ?? (init.body ? "POST" : "GET");
  const tries = (init.retries ?? (method === "GET" ? 3 : 0)) + 1;
  for (let attempt = 1; ; attempt += 1) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) throw new ApiError(OFFLINE_MESSAGE, 0);
    const ctl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctl.abort();
    }, init.timeoutMs ?? (method === "GET" ? 45_000 : 30_000)); // a sleeping free server needs up to ~40 s to wake
    try {
      const res = await fetch(`${BASE}${path}`, {
        method,
        signal: ctl.signal,
        // Owner worker profiles contain private fields; always fetch them without browser caching.
        ...(path.startsWith("/workers/") || path.startsWith("/legal") ? { cache: "no-store" as RequestCache } : {}),
        headers: {
          ...(init.body ? { "content-type": "application/json" } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
      clearTimeout(timer);
      if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Try again.", res.status);
      return data;
    } catch (e) {
      clearTimeout(timer);
      if (e instanceof ApiError) throw e; // the server answered: do not retry
      if (attempt >= tries) {
        throw new ApiError(timedOut ? WEAK_NETWORK_MESSAGE : "Cannot reach SaaraKaam right now. Check your internet and try again.", 0);
      }
      await sleep(700 * attempt);
    }
  }
}

/** Wakes a sleeping free server early, so the first real request does not have to wait for it. Safe to call many times. */
let warmed = false;
export function warmUpApi() {
  if (warmed || !apiEnabled || typeof window === "undefined") return;
  warmed = true;
  void fetch(`${BASE}/health`, { cache: "no-store" }).catch(() => { warmed = false; });
}

export type ApiUser = {
  id: string;
  email: string;
  phone: string;
  name: string;
  city: string;
  locality: string;
};
/** Trades the token Firebase gave the app for a SaaraKaam session. */
export const exchangeIdToken = (idToken: string) =>
  api<{ token: string; user: ApiUser }>("/auth/firebase", { body: { idToken } });
