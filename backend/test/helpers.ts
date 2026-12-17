import { buildApp } from "../src/app-builder.js";
import { devVerifier } from "../src/auth.js";
import { Core } from "../src/core.js";
import { config } from "../src/config.js";
import { CITIES } from "../src/shared/geo.js";
import { FirestoreStore } from "../src/store/firestore.js";
import { MemoryStore } from "../src/store/memory.js";
import { FakeFirestore } from "./fake-firestore.js";

export type Kind = "memory" | "firestore";

/** Registration now needs a map pin: fixtures that only name a city get that city's centre. */
function withCityPin<T>(input: T): T {
  const w = input as { city?: string; lat?: number; lng?: number } | undefined;
  if (!w?.city || w.lat !== undefined || w.lng !== undefined) return input;
  const at = CITIES.find((c) => c.name === w.city);
  return at ? ({ ...w, lat: at.lat, lng: at.lng } as T) : input;
}

export async function setup(kind: Kind = "memory") {
  // Existing integration tests assume the feature is enabled; access-denial behavior is tested separately.
  config.businessFlowEnabled = true;
  const store = kind === "memory" ? new MemoryStore() : new FirestoreStore(new FakeFirestore() as never);
  const clock = { t: Date.parse("2026-10-27T10:00:00+05:30") };
  const core = new Core(store, () => new Date(clock.t).toISOString());
  await core.init();
  const saveWorker = core.saveWorker.bind(core);
  core.saveWorker = ((id: string, input: never, ...rest: never[]) =>
    (saveWorker as (...a: unknown[]) => unknown)(id, withCityPin(input), ...rest)) as typeof core.saveWorker;
  const app = buildApp(core, devVerifier);
  const call = async (method: string, url: string, token: string | null, payload?: unknown) => {
    const res = await app.inject({
      method: method as "GET",
      url,
      ...(payload !== undefined
        ? { payload: (method === "PUT" && url === "/me/worker" ? withCityPin(payload) : payload) as object }
        : {}),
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
// A tiny valid-looking PDF, enough for the type check.
export const PDF_B64 = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF").toString("base64");
type Caller = { call: (m: string, p: string, t: string | null, b?: unknown) => Promise<{ status: number; body: Record<string, any> }> };
export async function uploadResume(s: Caller, token: string) {
  const r = await s.call("PUT", "/me/resume-file", token, { name: "cv.pdf", data: PDF_B64 });
  if (r.status !== 200) throw new Error(`resume upload failed ${r.status}`);
}

// ---- pictures and numbers for the government ID tests ----
import { verhoeffValid } from "../src/shared/govid.js";
/** A tiny but real-looking JPEG (right first bytes, over the minimum size). */
export const TEST_ID_IMAGE = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]).toString("base64")}`;
/** An Aadhaar-shaped number that passes the check digit: the 11 digits given plus the right last digit. */
export function aadhaar(first11 = "23456789012"): string {
  for (let d = 0; d < 10; d += 1) if (verhoeffValid(`${first11}${d}`)) return `${first11}${d}`;
  throw new Error("no check digit");
}
