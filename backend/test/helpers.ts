import { buildApp } from "../src/app-builder.js";
import { devVerifier } from "../src/auth.js";
import { Core } from "../src/core.js";
import { FirestoreStore } from "../src/store/firestore.js";
import { MemoryStore } from "../src/store/memory.js";
import { FakeFirestore } from "./fake-firestore.js";

export type Kind = "memory" | "firestore";

export async function setup(kind: Kind = "memory") {
  const store = kind === "memory" ? new MemoryStore() : new FirestoreStore(new FakeFirestore() as never);
  const clock = { t: Date.parse("2026-10-27T10:00:00+05:30") };
  const core = new Core(store, () => new Date(clock.t).toISOString());
  await core.init();
  const app = buildApp(core, devVerifier);
  const call = async (method: string, url: string, token: string | null, payload?: unknown) => {
    const res = await app.inject({
      method: method as "GET",
      url,
      ...(payload !== undefined ? { payload: payload as object } : {}),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    return { status: res.statusCode, body: (res.body ? res.json() : {}) as Record<string, any> };
  };
  const login = async (tag: string) => {
    const r = await call("POST", "/auth/firebase", null, { idToken: `dev:u${tag}@test.in:Person ${tag}` });
    const token = r.body["token"] as string;
    // People who book need a mobile number: the tag is used as one when it looks like one.
    if (/^[6-9]\d{9}$/.test(tag)) await call("PATCH", "/me", token, { phone: tag });
    return { token, id: r.body["user"].id as string };
  };
  return { core, store, clock, app, call, login };
}


/** A tiny valid-looking PDF, enough for the type check. */
export const PDF_B64 = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF").toString("base64");
type Caller = { call: (m: string, p: string, t: string | null, b?: unknown) => Promise<{ status: number; body: Record<string, any> }> };
export async function uploadResume(s: Caller, token: string) {
  const r = await s.call("PUT", "/me/resume-file", token, { name: "cv.pdf", data: PDF_B64 });
  if (r.status !== 200) throw new Error(`resume upload failed ${r.status}`);
}
