import { createCipheriv, createDecipheriv, createHash as sealHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function signToken(payload: Record<string, unknown>, secret: string, ttlSec: number): string {
  const head = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec }));
  const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

export function verifyToken(token: string, secret: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [head, body, sig] = parts as [string, string, string];
  const expected = createHmac("sha256", secret).update(`${head}.${body}`).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<string, unknown>;
    return typeof data["exp"] === "number" && data["exp"] > Date.now() / 1000 ? data : null;
  } catch {
    return null;
  }
}

export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url")}`;

// ---- sealing: sensitive text (an ID number, an ID photo) is encrypted before it is stored ----
const sealKey = (secret: string) => sealHash("sha256").update(`saarakaam-seal-v1:${secret}`).digest();
/** AES-256-GCM. The result is one text value: iv.tag.data (base64url). Only `openSealed` with the same secret can read it. */
export function seal(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", sealKey(secret), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}
/** Null when the text was not sealed with this secret, or was changed. */
export function openSealed(sealed: string, secret: string): string | null {
  try {
    const [iv, tag, data] = sealed.split(".").map((x) => Buffer.from(x, "base64url"));
    if (!iv || !tag || !data) return null;
    const d = createDecipheriv("aes-256-gcm", sealKey(secret), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
