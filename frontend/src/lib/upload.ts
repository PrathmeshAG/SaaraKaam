// Photos and voice intros go to the server, which stores them in Cloudflare R2 and sends back a link.
// When the server has no storage switched on (or the app runs without a server) the picture stays on the phone as before.
import { API_BASE, ApiError, apiEnabled, getToken } from "@/lib/api";

export type MediaKind = "photo" | "work" | "voice";

let enabled: Promise<boolean> | null = null;
/** Is photo storage switched on at the server? Asked once per visit. */
export function mediaEnabled(): Promise<boolean> {
  if (!apiEnabled) return Promise.resolve(false);
  enabled ??= fetch(`${API_BASE}/uploads/config`)
    .then((r) => (r.ok ? (r.json() as Promise<{ enabled?: boolean }>) : { enabled: false }))
    .then((j) => Boolean(j.enabled))
    .catch(() => false);
  return enabled;
}

export const isInline = (url: string) => url.startsWith("data:");

/** Send one file. Returns the link to keep in the profile. */
export async function uploadMedia(kind: MediaKind, file: Blob): Promise<string> {
  const res = await fetch(`${API_BASE}/uploads/${kind}`, {
    method: "POST",
    headers: { "content-type": file.type || "application/octet-stream", authorization: `Bearer ${getToken()}` },
    body: file,
  });
  const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !body.url) throw new ApiError(body.error ?? "Could not upload the file.", res.status);
  return body.url;
}

/** Same as uploadMedia for a picture or recording that is held as a data: link in the page. */
export async function uploadDataUrl(kind: MediaKind, dataUrl: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  return uploadMedia(kind, blob);
}

/** Upload when storage is on, otherwise keep the inline picture. */
export async function storeMedia(kind: MediaKind, dataUrl: string): Promise<string> {
  return (await mediaEnabled()) && isInline(dataUrl) ? uploadDataUrl(kind, dataUrl) : dataUrl;
}
