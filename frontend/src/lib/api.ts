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

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; admin?: boolean } = {},
): Promise<T> {
  const token = init.admin ? getAdminToken() : getToken();
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: {
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    throw new ApiError("Cannot reach SaaraKaam right now. Check your internet and try again.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Try again.", res.status);
  return data;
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
