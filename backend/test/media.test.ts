import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../src/config.js";
import { setup } from "./helpers.js";

const cfg = config as unknown as { media: Record<string, string | number> };
const BASE = "https://media.test.example";
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
const worker = (extra: Record<string, unknown> = {}) => ({
  name: "Ravi Plumber", trade: "plumber", headline: "Fixes taps", bio: "Ten years of plumbing work in Nagpur.",
  city: "Nagpur", area: "Dharampeth", experienceYears: 5, price: 300, languages: ["Hindi"],
  contact: { phone: "9876543210", whatsapp: "", instagram: "ravi.paints", facebook: "ravi.fb", allowCall: true, allowSms: true, allowWhatsapp: true },
  ...extra,
});

describe("photo and voice uploads (Cloudflare R2)", () => {
  const saved = { ...cfg.media };
  let puts: { url: string; init: { headers?: ConstructorParameters<typeof Headers>[0] | undefined } }[] = [];
  beforeEach(() => {
    puts = [];
    Object.assign(cfg.media, { accountId: "acc123", accessKeyId: "AKID", secretAccessKey: "SECRET", bucket: "sab-media", publicBase: BASE });
    vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
      const u = url instanceof Request ? url.url : String(url);
      puts.push({ url: u, init: { ...(init ?? {}), headers: url instanceof Request ? url.headers : init?.headers } });
      return new Response(null, { status: 200 });
    }));
  });
  afterEach(() => {
    Object.assign(cfg.media, saved);
    vi.unstubAllGlobals();
  });

  const upload = (s: Awaited<ReturnType<typeof setup>>, kind: string, token: string | null, body: Buffer, type = "image/jpeg") =>
    s.app.inject({ method: "POST", url: `/uploads/${kind}`, payload: body, headers: { "content-type": type, ...(token ? { authorization: `Bearer ${token}` } : {}) } });

  it("checks type, size and real file signature, then stores in the person's own folder", async () => {
    const s = await setup("memory");
    const me = await s.login("m1");
    expect((await upload(s, "photo", null, JPEG)).statusCode).toBe(401);
    // The endpoint is worker-only. A customer without a worker profile must not upload.
    expect((await upload(s, "photo", me.token, JPEG)).statusCode).toBe(403);
    // Create the worker record with an owned profile-photo URL, then exercise uploads.
    // The upload endpoint itself verifies worker ownership before accepting any media.
    const profilePhoto = `${BASE}/u/${me.id}/photo-seed-Abcdef12.jpg`;
    expect((await s.call("PUT", "/me/worker", me.token, worker({ photo: profilePhoto }))).status).toBe(200);
    expect((await upload(s, "photo", me.token, JPEG, "text/html")).statusCode).toBe(415);
    expect((await upload(s, "photo", me.token, Buffer.alloc(10, 1))).statusCode).toBe(400);
    expect((await upload(s, "photo", me.token, Buffer.alloc(300, 7))).statusCode).toBe(415); // not a real JPEG
    expect((await upload(s, "photo", me.token, Buffer.concat([JPEG, Buffer.alloc(config.media.imageMaxBytes)]))).statusCode).toBe(413);
    expect((await upload(s, "nope", me.token, JPEG)).statusCode).toBe(400);
    expect(puts).toHaveLength(0);

    const ok = await upload(s, "photo", me.token, JPEG);
    expect(ok.statusCode).toBe(200);
    const url = (ok.json() as { url: string }).url;
    expect(url.startsWith(`${BASE}/u/${me.id}/photo-`)).toBe(true);
    expect(puts).toHaveLength(1);
    expect(puts[0]!.url.startsWith("https://acc123.r2.cloudflarestorage.com/sab-media/u/" + me.id + "/photo-")).toBe(true);
    const h = new Headers(puts[0]!.init.headers as ConstructorParameters<typeof Headers>[0]);
    expect(h.get("authorization") ?? "").toContain("AWS4-HMAC-SHA256");
    expect(h.get("content-type")).toBe("image/jpeg");
  });

  it("is off until R2 is configured", async () => {
    Object.assign(cfg.media, { accountId: "" });
    const s = await setup("memory");
    const me = await s.login("m2");
    expect(((await s.app.inject({ method: "GET", url: "/uploads/config" })).json() as { enabled: boolean }).enabled).toBe(false);
    const profilePhoto = `${BASE}/u/${me.id}/photo-seed-Abcdef12.jpg`;
    expect((await s.call("PUT", "/me/worker", me.token, worker({ photo: profilePhoto }))).status).toBe(200);
    expect((await upload(s, "photo", me.token, JPEG)).statusCode).toBe(503);
  });

  it("makes the profile photo compulsory, limits work photos (5, or 10 with Pro) and keeps social links for Pro", async () => {
    const s = await setup("memory");
    const me = await s.login("m3");
    const mine = (name: string, i: number) => `${BASE}/u/${me.id}/${name}-abc${i}-Abcdef1${i % 10}.jpg`;
    // no photo: refused
    expect((await s.call("PUT", "/me/worker", me.token, worker())).status).toBe(400);
    // somebody else's file or a plain link does not count as a photo
    expect((await s.call("PUT", "/me/worker", me.token, worker({ photo: `${BASE}/u/someone-else/photo-abc-Abcdef12.jpg` }))).status).toBe(400);
    expect((await s.call("PUT", "/me/worker", me.token, worker({ photo: "https://example.com/x.jpg" }))).status).toBe(400);

    const portfolio = Array.from({ length: 12 }, (_, i) => mine("work", i));
    const saved = await s.call("PUT", "/me/worker", me.token, worker({ photo: mine("photo", 1), portfolio }));
    expect(saved.status).toBe(200);
    const w = saved.body["worker"] as { photo: string; portfolio: string[]; contact: Record<string, string> };
    expect(w.photo).toBe(mine("photo", 1));
    expect(w.portfolio).toHaveLength(5); // free limit
    expect(w.contact["instagram"]).toBe(""); // locked without Pro
    expect(w.contact["facebook"]).toBe("");

    // Pro: 10 photos and social links
    const wid = (saved.body["worker"] as { id: string }).id;
    await s.store.update("workers", wid, { proUntil: "2099-01-01T00:00:00.000Z" });
    s.core.workers.upsert((await s.store.get("workers", wid)) as never);
    const pro = await s.call("PUT", "/me/worker", me.token, worker({ photo: mine("photo", 1), portfolio }));
    const p = pro.body["worker"] as { portfolio: string[]; contact: Record<string, string> };
    expect(p.portfolio).toHaveLength(10);
    expect(p.contact["instagram"]).toBe("ravi.paints");
    // removing the photo is refused
    expect((await s.call("PUT", "/me/worker", me.token, worker({ photo: "" }))).status).toBe(400);
  });
});
