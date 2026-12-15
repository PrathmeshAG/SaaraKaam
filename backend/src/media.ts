// Profile and work photos live in Cloudflare R2. The server checks every file (type, size, real file signature)
// and stores it under the person's own folder, so a worker can only ever point their profile at their own files.
import { AwsClient } from "aws4fetch";
import { config } from "./config.js";

export type MediaKind = "photo" | "work";

const IMAGE_TYPES = ["image/jpeg", "image/webp", "image/png"] as const;
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/png": "png",
};
export const MEDIA_TYPES: string[] = [...IMAGE_TYPES];

export const mediaEnabled = () => {
  const m = config.media;
  return Boolean(m.accountId && m.accessKeyId && m.secretAccessKey && m.bucket && m.publicBase);
};

/** The content type, without parameters such as ";codecs=opus", lower-cased. */
export const baseType = (t: string) => (t.split(";")[0] ?? "").trim().toLowerCase();

export function allowedType(_kind: MediaKind, type: string): boolean {
  const t = baseType(type);
  return (IMAGE_TYPES as readonly string[]).includes(t);
}
export const maxBytes = (_kind: MediaKind) => config.media.imageMaxBytes;

/** Does the file really start like the type it says it is? Stops renamed scripts and other files. */
export function looksLike(type: string, b: Uint8Array): boolean {
  const t = baseType(type);
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  switch (t) {
    case "image/jpeg": return at(0, 0xff, 0xd8, 0xff);
    case "image/png": return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/webp": return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50);
    default: return false;
  }
}

const folder = (userId: string) => `u/${userId}/`;
export const keyFor = (userId: string, kind: MediaKind, type: string, rand: string) =>
  `${folder(userId)}${kind}-${Date.now().toString(36)}-${rand}.${EXT[baseType(type)] ?? "bin"}`;
export const publicUrl = (key: string) => `${config.media.publicBase}/${key}`;

/** True only for a file this person uploaded through the server. */
export function isOwnMedia(url: string, userId: string): boolean {
  if (!config.media.publicBase || typeof url !== "string") return false;
  const prefix = `${config.media.publicBase}/${folder(userId)}`;
  if (!url.startsWith(prefix) || url.length > 300) return false;
  const rest = url.slice(prefix.length);
  return /^[a-z]+-[a-z0-9]+-[A-Za-z0-9_-]+\.(jpg|webp|png)$/.test(rest);
}
export const keyOf = (url: string) => url.slice(config.media.publicBase.length + 1);

const client = () =>
  new AwsClient({
    accessKeyId: config.media.accessKeyId,
    secretAccessKey: config.media.secretAccessKey,
    service: "s3",
    region: "auto",
  });
const objectUrl = (key: string) =>
  `${config.media.endpoint || `https://${config.media.accountId}.r2.cloudflarestorage.com`}/${config.media.bucket}/${key}`;

export async function putMedia(key: string, type: string, body: Uint8Array): Promise<void> {
  const res = await client().fetch(objectUrl(key), {
    method: "PUT",
    body: Buffer.from(body) as unknown as NonNullable<RequestInit["body"]>,
    headers: {
      "content-type": baseType(type),
      // The file name is unique and never changes, so browsers and Cloudflare can keep it for a year.
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
  if (!res.ok) throw new Error(`R2 upload failed (${res.status})`);
}

const bucketUrl = () => `${config.media.endpoint || `https://${config.media.accountId}.r2.cloudflarestorage.com`}/${config.media.bucket}`;

/** The file keys inside an R2 "list objects" answer. */
export const keysInListing = (xml: string): string[] => [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]!);

/**
 * Which of a person's stored files are no longer used. A file counts as unused when the profile does not point at it and it is
 * older than `minAgeMs`: a photo uploaded a moment ago may belong to a save that has not happened yet. The upload time is part of
 * the file name (see keyFor), so no extra lookup is needed.
 */
export function unusedMedia(keys: string[], keep: ReadonlySet<string>, now: number, minAgeMs = 10 * 60 * 1000): string[] {
  return keys.filter((k) => {
    const m = /^u\/[^/]+\/[a-z]+-([a-z0-9]+)-[A-Za-z0-9_-]+\.[a-z0-9]+$/.exec(k);
    if (!m) return false; // not one of our files: never touch it
    const url = publicUrl(k);
    const at = parseInt(m[1]!, 36);
    if (k.includes("/voice-")) return false; // Never auto-delete legacy voice recordings.
    return !keep.has(url) && Number.isFinite(at) && now - at >= minAgeMs;
  });
}

/**
 * Remove every file this person has in storage except the ones still in use: replaced photos, and uploads that were never saved.
 * Best effort and never throws.
 */
export async function pruneMedia(userId: string, keepUrls: string[], now = Date.now()): Promise<void> {
  if (!mediaEnabled()) return;
  try {
    const res = await client().fetch(`${bucketUrl()}?list-type=2&max-keys=300&prefix=${encodeURIComponent(folder(userId))}`);
    if (!res.ok) return;
    const stale = unusedMedia(keysInListing(await res.text()), new Set(keepUrls), now);
    await deleteMedia(stale.map(publicUrl), userId);
  } catch {
    /* a leftover file costs almost nothing */
  }
}

/** Delete private verification media strictly so callers can log and retry failed deletions. */
export async function deleteMediaStrict(urls: string[], userId: string): Promise<void> {
  for (const url of urls) {
    if (!isOwnMedia(url, userId)) throw new Error("Refusing to delete media outside the user folder.");
    if (!mediaEnabled()) throw new Error("R2 media storage is not configured.");
    const res = await client().fetch(objectUrl(keyOf(url)), { method: "DELETE" });
    if (!res.ok && res.status !== 404) throw new Error(`R2 delete failed (${res.status})`);
  }
}

/** Best effort: remove files a worker replaced or deleted, so storage does not fill up. Never throws. */
export async function deleteMedia(urls: string[], userId: string): Promise<void> {
  if (!mediaEnabled()) return;
  for (const u of urls) {
    if (!isOwnMedia(u, userId)) continue;
    try {
      await client().fetch(objectUrl(keyOf(u)), { method: "DELETE" });
    } catch {
      /* a leftover file costs almost nothing */
    }
  }
}
