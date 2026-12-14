import { describe, expect, it, vi } from "vitest";
import { config } from "../src/config.js";
import { type Kind, TEST_ID_IMAGE, aadhaar, setup } from "./helpers.js";

const cfg = config as unknown as { adminEmails: string[]; adminPasscode: string; production: boolean; autoHideReports: number; limits: { writesPerMin: number } };
const tok = (email: string, name = "") => ({ idToken: `dev:${email}:${name}` });
const worker = (name: string) => ({
  name, trade: "plumber", headline: "Fixes taps", bio: "Ten years of plumbing work in Nagpur.", city: "Nagpur", locality: "Dharampeth",
  experienceYears: 5, startingPrice: 300, visitCharge: 100, languages: ["Hindi"], services: [{ name: "Tap repair", price: 300 }],
  contact: { phone: "9876543210", whatsapp: "", instagram: "", facebook: "" }, serviceAreas: ["Dharampeth"], radiusKm: 10, travelsOutstation: false,
});

describe.each<Kind>(["memory", "firestore"])("staff accounts on the %s store", (kind) => {
  it("signs staff in with Google, enforces roles, names the person in the audit log, and removes access", async () => {
    cfg.adminEmails = ["boss@sab.in"];
    try {
      const s = await setup(kind);
      expect((await s.call("POST", "/auth/admin-google", null, tok("stranger@x.in", "Stranger"))).status).toBe(403);
      const boss = await s.call("POST", "/auth/admin-google", null, tok("boss@sab.in", "Boss Person"));
      expect(boss.status).toBe(200);
      expect(boss.body["admin"].role).toBe("owner");
      const bt = boss.body["token"] as string;
      // owner adds a reviewer and an admin
      expect((await s.call("POST", "/admin/admins", bt, { email: "rev@sab.in", name: "Riya", role: "reviewer" })).status).toBe(200);
      expect((await s.call("POST", "/admin/admins", bt, { email: "adm@sab.in", name: "Amit", role: "admin" })).status).toBe(200);
      const rev = (await s.call("POST", "/auth/admin-google", null, tok("rev@sab.in", "Riya"))).body["token"] as string;
      const adm = (await s.call("POST", "/auth/admin-google", null, tok("adm@sab.in", "Amit"))).body["token"] as string;
      // roles
      expect((await s.call("GET", "/admin/data", rev)).status).toBe(403); // full admin data (payments, payouts, staff) is for admins only
      expect((await s.call("PUT", "/admin/settings", rev, { platformFee: 5 })).status).toBe(403);
      expect((await s.call("POST", "/admin/admins", adm, { email: "x@sab.in", role: "admin" })).status).toBe(403);
      expect((await s.call("POST", "/admin/users/nope/status", rev, { status: "Suspended" })).status).toBe(403);
      // a reviewer approves a worker; the audit log names her
      const w = await s.login("staffw");
      const saved = await s.call("PUT", "/me/worker", w.token, worker("Ravi Plumber"));
      const wid = saved.body["worker"].id as string;
      expect((await s.call("POST", `/admin/workers/${wid}/status`, rev, { status: "Live" })).status).toBe(200);
      let data = (await s.call("GET", "/admin/data", adm)).body;
      expect(data["audit"].some((a: any) => a.actor === "Riya <rev@sab.in>" && a.action.includes("→ Live"))).toBe(true);
      expect(data["admins"].map((a: any) => a.email)).toEqual(expect.arrayContaining(["boss@sab.in", "rev@sab.in", "adm@sab.in"]));
      // an admin cancels nothing, but an owner removes the reviewer: her token stops working at once
      expect((await s.call("POST", "/admin/admins/rev%40sab.in/active", adm, { active: false })).status).toBe(403);
      expect((await s.call("POST", "/admin/admins/rev%40sab.in/active", bt, { active: false })).status).toBe(200);
      expect((await s.call("GET", "/admin/data", rev)).status).toBe(401);
      expect((await s.call("POST", "/auth/admin-google", null, tok("rev@sab.in", "Riya"))).status).toBe(403);
      // owners cannot lock themselves out
      expect((await s.call("POST", "/admin/admins/boss%40sab.in/active", bt, { active: false })).status).toBe(409);
      data = (await s.call("GET", "/admin/data", bt)).body;
      expect(data["audit"].some((a: any) => a.action.includes("Removed staff rev@sab.in"))).toBe(true);
      expect(data["audit"].some((a: any) => a.action.includes("without access"))).toBe(true);
    } finally {
      cfg.adminEmails = [];
    }
  });

  it("refuses the shared passcode in production", async () => {
    cfg.adminPasscode = "correct-horse-battery";
    const s = await setup(kind);
    const ok = await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" });
    expect(ok.status).toBe(200);
    cfg.production = true;
    try {
      expect((await s.call("GET", "/admin/data", ok.body["token"])).status).toBe(401);
      expect((await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).status).toBe(401);
    } finally {
      cfg.production = false;
      cfg.adminPasscode = "";
    }
  });
});

describe.each<Kind>(["memory", "firestore"])("abuse control on the %s store", (kind) => {
  it("hides a worker after reports from several different people", async () => {
    cfg.autoHideReports = 3;
    cfg.adminEmails = ["boss@sab.in"];
    const s = await setup(kind);
    const w = await s.login("hidew");
    const saved = await s.call("PUT", "/me/worker", w.token, worker("Sunil Plumber"));
    const wid = saved.body["worker"].id as string;
    const boss = (await s.call("POST", "/auth/admin-google", null, tok("boss@sab.in", "Boss"))).body["token"] as string;
    await s.call("POST", `/admin/workers/${wid}/status`, boss, { status: "Live" });
    for (let i = 0; i < 3; i++) {
      const u = await s.login(`hidr${i}`);
      const r = await s.call("POST", "/reports", u.token, { id: `rep_hide${i}`, targetType: "Worker", targetId: wid, targetName: "Sunil Plumber", reason: "Scam" });
      expect(r.status).toBe(200);
      const live = (await s.call("GET", "/workers", null)).body["workers"].some((x: any) => x.id === wid);
      expect(live).toBe(i < 2);
    }
    const data = (await s.call("GET", "/admin/data", boss)).body;
    expect(data["audit"].some((a: any) => a.actor === "System (auto-hide)")).toBe(true);
    expect(data["workers"].find((x: any) => x.id === wid).status).toBe("Pending review");
    cfg.adminEmails = [];
  });

  it("slows down an address that sends too many writes", async () => {
    const old = cfg.limits.writesPerMin;
    cfg.limits.writesPerMin = 5;
    try {
      const s = await setup(kind);
      const codes: number[] = [];
      for (let i = 0; i < 8; i++) codes.push((await s.call("POST", "/tickets", null, { id: `t${i}xxx` })).status);
      expect(codes.slice(0, 5).every((c) => c !== 429)).toBe(true);
      expect(codes.slice(5).every((c) => c === 429)).toBe(true);
    } finally {
      cfg.limits.writesPerMin = old;
    }
  });
});

describe.each<Kind>(["memory", "firestore"])("worker ID check on the %s store", (kind) => {
  it("runs submit → staff decision → badge, and keeps the number short", async () => {
    cfg.adminEmails = ["boss@sab.in"];
    try {
      const s = await setup(kind);
      const boss = (await s.call("POST", "/auth/admin-google", null, tok("boss@sab.in", "Boss"))).body["token"] as string;
      const w = await s.login("idw");
      const body = { idType: "Aadhaar", idNumber: "1234", nameOnId: "Ravi Kumar", maskedImage: TEST_ID_IMAGE, maskConfirmed: true, liveSelfie: TEST_ID_IMAGE, selfieConsent: true };
      expect((await s.call("POST", "/me/verification", w.token, body)).status).toBe(409); // no profile yet
      const put = (await s.call("PUT", "/me/worker", w.token, worker("Ravi Kumar"))).body["worker"] as { id: string; name: string };
      const wid = put.id;
      expect((await s.call("POST", "/me/verification", w.token, body)).status).toBe(400); // name differs from the profile (sign-in) name
      body.nameOnId = put.name;
      expect((await s.call("POST", "/me/verification", null, body)).status).toBe(401);
      expect((await s.call("POST", "/me/verification", w.token, { ...body, idNumber: aadhaar() })).status).toBe(400);
      expect((await s.call("POST", "/me/verification", w.token, body)).status).toBe(200);
      expect((await s.call("POST", "/me/verification", w.token, body)).status).toBe(409); // already waiting
      const data = (await s.call("GET", "/admin/data", boss)).body;
      const row = data["modules"]["verification"].verifications[0];
      expect(row.phone).toBeUndefined(); // hidden until staff open it
      expect(row.idLast4).toBeUndefined();
      expect(JSON.stringify(data)).not.toContain(aadhaar()); // the number never travels in the admin list
      expect(JSON.stringify(data)).not.toContain("base64");
      expect((await s.call("POST", `/admin/verifications/${row.id}/decide`, boss, { decision: "approve" })).status).toBe(409); // open first
      const opened = (await s.call("POST", `/admin/verifications/${row.id}/open`, boss, {})).body;
      expect(opened["details"].idLast4).toBe(aadhaar().slice(-4));
      expect(opened["details"].idNumber).toBe(""); // Aadhaar is never revealed in full, including to staff
      expect(opened["details"].imageMaskStatus).toBe("Pending");
      expect((await s.call("POST", `/admin/verifications/${row.id}/mask-review`, boss, { decision: "confirm" })).status).toBe(200);
      expect(opened["details"].image).toBe(TEST_ID_IMAGE);
      expect(opened["details"].phone).toBe("9876543210");
      expect(opened["details"].nameMatches).toBe(true);
      expect((await s.call("POST", `/admin/verifications/${row.id}/decide`, w.token, { decision: "approve" })).status).toBe(401);
      expect((await s.call("POST", `/admin/verifications/${row.id}/decide`, boss, { decision: "reject" })).status).toBe(400); // reason needed
      expect((await s.call("POST", `/admin/verifications/${row.id}/decide`, boss, { decision: "reject", note: "Name does not match" })).status).toBe(200);
      let snap = (await s.call("GET", "/sync?since=0", w.token)).body;
      expect(snap["x"]["verification"].verification.status).toBe("Rejected");
      expect(snap["worker"].verified).toBe(false);
      // A rejected check can be resubmitted with a fresh masked image and selfie.
      expect((await s.call("POST", "/me/verification", w.token, body)).status).toBe(200);
      expect((await s.call("POST", `/admin/verifications/${row.id}/reset`, w.token, {})).status).toBe(401);
      expect((await s.call("POST", `/admin/verifications/${row.id}/reset`, boss, {})).status).toBe(200);
      expect((await s.call("POST", "/me/verification", w.token, body)).status).toBe(200); // a fresh ID after support cleared it
      await s.call("POST", `/admin/verifications/${row.id}/open`, boss, {});
      expect((await s.call("POST", `/admin/verifications/${row.id}/mask-review`, boss, { decision: "confirm" })).status).toBe(200);
      await s.call("POST", `/admin/verifications/${row.id}/decide`, boss, { decision: "approve" });
      snap = (await s.call("GET", "/sync?since=0", w.token)).body;
      expect(snap["worker"].verified).toBe(true);
      expect(snap["worker"].id).toBe(wid);
      expect((await s.call("POST", `/admin/verifications/${row.id}/decide`, boss, { decision: "approve" })).status).toBe(409);
    } finally {
      cfg.adminEmails = [];
    }
  });
});

describe.each<Kind>(["memory", "firestore"])("analytics and monitoring on the %s store", (kind) => {
  it("counts real people and bookings per day, and answers the uptime checks", async () => {
    (config as unknown as { adminPasscode: string }).adminPasscode = "correct-horse-battery";
    try {
      const s = await setup(kind);
      const admin = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
      await s.login("an1");
      await s.login("an2");
      const a = (await s.call("GET", "/admin/analytics?days=7", admin)).body;
      expect(a["series"]).toHaveLength(14);
      expect(a["series"].reduce((t: number, r: any) => t + r.signups, 0)).toBe(2);
      expect(a["funnel"][0].value).toBe(2);
      expect((await s.call("GET", "/admin/analytics?days=7", null)).status).toBe(401);
      expect((await s.call("GET", "/health", null)).body["ok"]).toBe(true);
      expect((await s.call("GET", "/ready", null)).status).toBe(200);
      expect((await s.call("POST", "/client-error", null, { message: "boom" })).status).toBe(204);
      const data = (await s.call("GET", "/admin/data", admin)).body;
      expect(data["usage"].limits.reads).toBe(50000);
    } finally {
      (config as unknown as { adminPasscode: string }).adminPasscode = "";
    }
  });
});

describe("admin screens and the free quota", () => {
  it("an open admin tab costs no reads while nothing changes, and shows a change at once", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    (config as unknown as { adminPasscode: string }).adminPasscode = "correct-horse-battery";
    try {
      const s = await setup("firestore");
      const admin = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
      await s.login("quota1");
      await s.call("GET", "/admin/data", admin); // first build
      const before = s.store.reads;
      for (let i = 0; i < 60; i += 1) {
        vi.advanceTimersByTime(15_000); // the admin tab polls every 15 seconds
        await s.call("GET", "/admin/data", admin);
      }
      expect(s.store.reads - before).toBeLessThanOrEqual(10); // only the settings, re-read every two minutes
      // a staff action shows up on the very next call
      await s.call("PUT", "/admin/settings", admin, { platformCharge: 61 });
      const after = (await s.call("GET", "/admin/data", admin)).body;
      expect(after["audit"].some((a: any) => a.action.includes("Settings changed"))).toBe(true);
      expect(after["settings"].platformCharge).toBe(61);
    } finally {
      vi.useRealTimers();
      (config as unknown as { adminPasscode: string }).adminPasscode = "";
    }
  });
});

describe("response headers", () => {
  it("never lets private answers be cached, and stops content sniffing", async () => {
    const s = await setup("memory");
    const u = await s.login("hdr1");
    const sync = await s.app.inject({ method: "GET", url: "/sync?since=0", headers: { authorization: `Bearer ${u.token}` } });
    expect(sync.headers["cache-control"]).toBe("no-store");
    expect(sync.headers["x-content-type-options"]).toBe("nosniff");
    const pub = await s.app.inject({ method: "GET", url: "/workers" });
    expect(String(pub.headers["cache-control"])).toContain("max-age");
  });
});
