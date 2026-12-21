import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { maskEmail } from "../src/modules/support.js";
import type { AuditDoc, BookingDoc, NotificationDoc, PayoutDoc, UserDoc, WorkerDoc } from "../src/domain/docs.js";
import { slotsFor } from "../src/shared/schedule.js";
import { TEST_ID_IMAGE, setup } from "./helpers.js";

const cfg = config as unknown as { adminEmails: string[]; requireWorkerId: boolean };
const tok = (email: string, name = "") => ({ idToken: `dev:${email}:${name}` });
const profile = {
  name: "Person 9811111111", dateOfBirth: "1990-01-01", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work.", city: "Nagpur", area: "Dharampeth", lat: 21.1458, lng: 79.0882,
  experienceYears: 5, languages: ["Hindi"], skills: ["Leak repair"], price: 300, dayRate: 0, responseMins: 10, accepting: true, travel: { mode: "local", localRadiusKm: 10 },
  contact: { phone: "9811111111", whatsapp: "9811111111", instagram: "", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true },
  availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
};
const govId = { idType: "Aadhaar", idNumber: "1234", nameOnId: "Person 9811111111", maskedImage: TEST_ID_IMAGE, maskConfirmed: true, liveSelfie: TEST_ID_IMAGE, selfieConsent: true };

beforeEach(() => { cfg.adminEmails = ["boss@sab.in"]; cfg.requireWorkerId = true; });
afterEach(() => { cfg.adminEmails = []; cfg.requireWorkerId = false; });

async function world() {
  const s = await setup("memory");
  await s.core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 0, freeLeads: 20 }, "test");
  const boss = (await s.call("POST", "/auth/admin-google", null, tok("boss@sab.in", "Boss"))).body["token"] as string;
  await s.call("POST", "/admin/admins", boss, { email: "rev@sab.in", name: "Riya", role: "reviewer" });
  await s.call("POST", "/admin/admins", boss, { email: "adm@sab.in", name: "Amit", role: "admin" });
  const rev = (await s.call("POST", "/auth/admin-google", null, tok("rev@sab.in", "Riya"))).body["token"] as string;
  const adm = (await s.call("POST", "/auth/admin-google", null, tok("adm@sab.in", "Amit"))).body["token"] as string;
  const w = await s.login("9811111111");
  const created = await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
  expect(created.status).toBe(200);
  const wid = created.body["worker"].id as string;
  const c = await s.login("9500000099");
  const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
  const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
  const time = slotsFor(wk, date, new Date(s.clock.t))[0];
  const booked = await s.call("POST", "/bookings", c.token, {
    id: "bk_people_1", workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Test Lane", lat: 21.1458, lng: 79.0882,
    date, time, service: "Tap repair", estimate: 300, kind: "fixed", problem: "Leaking tap", urgent: false,
  });
  expect(booked.status).toBe(200);
  return { s, boss, rev, adm, w, wid, c, bookingId: booked.body["bookings"][0].id as string };
}
const audit = async (s: Awaited<ReturnType<typeof world>>["s"]) => (await s.store.query<AuditDoc>("audit", { limit: 300 })).map((a) => a.action);

describe("masking an email", () => {
  it("keeps the first letter and the domain", () => {
    expect(maskEmail("jane.doe@gmail.com")).toBe("j•••@gmail.com");
    expect(maskEmail("")).toBe("");
    expect(maskEmail("nonsense")).toBe("");
  });
});

describe("customer details for support", () => {
  it("shows bookings, payments and notes with the phone and email masked, and only to admins", async () => {
    const { s, adm, rev, c, bookingId } = await world();
    await s.store.update("users", c.id, { phone: "9500000099" });
    const r = await s.call("GET", `/admin/users/${c.id}/support`, adm);
    expect(r.status).toBe(200);
    expect(r.body["person"].phone).toMatch(/•/);
    expect(r.body["person"].phone).not.toBe("9500000099");
    expect(r.body["person"].email).toMatch(/•••@/);
    expect(r.body["bookings"].map((b: { id: string }) => b.id)).toContain(bookingId);
    expect([401, 403]).toContain((await s.call("GET", `/admin/users/${c.id}/support`, rev)).status);
    expect([401, 403]).toContain((await s.call("GET", `/admin/users/${c.id}/support`, c.token)).status);
    expect((await s.call("GET", "/admin/users/nope/support", adm)).status).toBe(404);
  });

  it("reveals the phone or email only with a reason, and logs it", async () => {
    const { s, adm, c } = await world();
    await s.store.update("users", c.id, { phone: "9500000099" });
    const path = `/admin/users/${c.id}/reveal-contact`;
    expect((await s.call("POST", path, adm, { what: "phone", reason: "no" })).status).toBe(400);
    const phone = await s.call("POST", path, adm, { what: "phone", reason: "Customer asked us to call" });
    expect(phone.body["value"]).toBe("9500000099");
    const email = await s.call("POST", path, adm, { what: "email", reason: "Send the invoice copy" });
    expect(email.body["value"]).toContain("@");
    const log = await audit(s);
    expect(log.some((a) => a.includes("Revealed the phone") && a.includes("Customer asked us to call"))).toBe(true);
  });

  it("keeps notes, newest first", async () => {
    const { s, adm, c } = await world();
    await s.call("POST", `/admin/users/${c.id}/notes`, adm, { text: "First call done" });
    const r = await s.call("POST", `/admin/users/${c.id}/notes`, adm, { text: "Asked for a refund on the visit" });
    expect(r.body["notes"].map((n: { text: string }) => n.text)).toEqual(["Asked for a refund on the visit", "First call done"]);
    expect((await s.call("POST", `/admin/users/${c.id}/notes`, adm, { text: " " })).status).toBe(400);
  });
});

describe("worker details for support", () => {
  it("shows prices, hours, wallet, payouts, bookings and the ID status, with contacts masked", async () => {
    const { s, adm, wid, w } = await world();
    await s.store.update("users", w.id, { wallet: 240 });
    await s.store.set<PayoutDoc>("payouts", { id: "po_1", userId: w.id, workerName: "Person 9811111111", amount: 100, fee: 5, net: 95, upi: "ravi@upi", status: "Paid", requestedAt: "2026-10-26T10:00:00.000Z", decidedAt: "", decidedBy: "", note: "UTR 123" });
    const r = await s.call("GET", `/admin/workers/${wid}/support`, adm);
    expect(r.status).toBe(200);
    expect(r.body["worker"]).toMatchObject({ id: wid, ownerId: w.id, workingDays: "Every day", hours: "9 AM – 7 PM" });
    expect(r.body["contact"].listedPhone).toMatch(/•/);
    expect(r.body["contact"].listedPhone).not.toBe("9811111111");
    expect(r.body["wallet"].balance).toBe(240);
    expect(r.body["wallet"].payouts[0]).toMatchObject({ id: "po_1", net: 95, status: "Paid" });
    expect(r.body["wallet"].payouts[0].upi).not.toBe("ravi@upi");
    expect(r.body["bookings"].length).toBeGreaterThan(0);
    expect(r.body["verification"]).toMatchObject({ id: w.id, idType: "Aadhaar", idLast4: "1234" });
    expect(r.body["canAdjustCredits"]).toBe(false);
    expect(JSON.stringify(r.body)).not.toContain("idNumberSealed");
  });

  it("only owners see the lead-credit control, and only admins see any of this", async () => {
    const { s, boss, rev, wid } = await world();
    expect((await s.call("GET", `/admin/workers/${wid}/support`, boss)).body["canAdjustCredits"]).toBe(true);
    expect([401, 403]).toContain((await s.call("GET", `/admin/workers/${wid}/support`, rev)).status);
    expect((await s.call("GET", "/admin/workers/nope/support", boss)).status).toBe(404);
  });

  it("reveals a worker number with a reason, and keeps notes", async () => {
    const { s, adm, wid } = await world();
    const path = `/admin/workers/${wid}/reveal-contact`;
    expect((await s.call("POST", path, adm, { what: "listedPhone", reason: "x" })).status).toBe(400);
    expect((await s.call("POST", path, adm, { what: "listedPhone", reason: "Customer cannot reach him" })).body["value"]).toBe("9811111111");
    expect((await audit(s)).some((a) => a.includes("listedPhone") && a.includes("Customer cannot reach him"))).toBe(true);
    const n = await s.call("POST", `/admin/workers/${wid}/notes`, adm, { text: "Called, will fix prices" });
    expect(n.body["notes"]).toHaveLength(1);
  });
});

describe("staff edits to a worker", () => {
  it("changes starting prices and hours with a reason and one audit row per field", async () => {
    const { s, adm, wid, w } = await world();
    const path = `/admin/workers/${wid}/pricing-hours`;
    expect((await s.call("PATCH", path, adm, { hours: "8 AM – 6 PM", reason: "short" })).status).toBe(400);
    expect((await s.call("PATCH", path, adm, { reason: "Worker asked us over the phone" })).status).toBe(400);
    expect((await s.call("PATCH", path, adm, { hours: "nonsense", reason: "Worker asked us over the phone" })).status).toBe(400);
    expect((await s.call("PATCH", path, adm, { phone: "1", hours: "8 AM – 6 PM", reason: "Worker asked us over the phone" })).status).toBe(400);
    const ok = await s.call("PATCH", path, adm, { jobPrices: { "tap-repair": 250 }, hours: "8 AM – 6 PM", workingDays: "Mon – Sat", reason: "Worker asked us over the phone" });
    expect(ok.status).toBe(200);
    expect(ok.body["auditEntries"]).toBe(3);
    const saved = (await s.store.get<WorkerDoc>("workers", wid))!;
    expect(saved).toMatchObject({ jobPrices: { "tap-repair": 250 }, hours: "8 AM – 6 PM", workingDays: "Mon – Sat" });
    const rows = (await s.store.query<AuditDoc>("audit", { limit: 300 })).filter((a) => a.targetUserId === w.id && a.reason === "Worker asked us over the phone");
    expect(rows.map((r) => r.field).sort()).toEqual(["hours", "jobPrices", "workingDays"]);
    expect((await s.call("PATCH", path, adm, { hours: "8 AM – 6 PM", reason: "Worker asked us over the phone" })).status).toBe(409);
  });

  it("removes a profile photo or a work photo, tells the worker, and keeps the photo out of the log", async () => {
    const { s, adm, wid, w } = await world();
    const path = `/admin/workers/${wid}/remove-photo`;
    expect((await s.call("POST", path, adm, { target: "photo", reason: "Photo shows a phone number" })).status).toBe(409); // none yet
    await s.store.update("workers", wid, { photo: "data:image/jpeg;base64,AAAA", portfolio: ["data:image/jpeg;base64,BBBB", "data:image/jpeg;base64,CCCC"] });
    expect((await s.call("POST", path, adm, { target: "portfolio", reason: "Photo shows a phone number" })).status).toBe(400); // which one?
    expect((await s.call("POST", path, adm, { target: "portfolio", index: 5, reason: "Photo shows a phone number" })).status).toBe(404);
    expect((await s.call("POST", path, adm, { target: "photo", reason: "short" })).status).toBe(400);
    expect((await s.call("POST", path, adm, { target: "portfolio", index: 0, reason: "Photo shows a phone number" })).status).toBe(200);
    expect((await s.store.get<WorkerDoc>("workers", wid))!.portfolio).toEqual(["data:image/jpeg;base64,CCCC"]);
    expect((await s.call("POST", path, adm, { target: "photo", reason: "Photo shows a phone number" })).status).toBe(200);
    expect((await s.store.get<WorkerDoc>("workers", wid))!.photo).toBe("");
    const told = (await s.store.query<NotificationDoc>("notifications", { where: [["userId", "==", w.id]], limit: 20 })).filter((n) => n.title.includes("photo was removed"));
    expect(told.length).toBe(2);
    expect(JSON.stringify(await s.store.query("audit", { limit: 300 }))).not.toContain("AAAA");
    const photos = await s.call("GET", `/admin/workers/${wid}/photos`, adm);
    expect(photos.body["portfolio"]).toEqual(["data:image/jpeg;base64,CCCC"]);
  });

  it("lets only an owner add or take back lead credits, never below zero", async () => {
    const { s, boss, adm, wid } = await world();
    const path = `/admin/workers/${wid}/lead-credits`;
    const before = (await s.store.get<WorkerDoc>("workers", wid))!.leadCredits;
    expect([401, 403]).toContain((await s.call("POST", path, adm, { delta: 5, reason: "Goodwill after a complaint" })).status);
    expect((await s.call("POST", path, boss, { delta: 0, reason: "Goodwill after a complaint" })).status).toBe(400);
    expect((await s.call("POST", path, boss, { delta: 5, reason: "short" })).status).toBe(400);
    expect((await s.call("POST", path, boss, { delta: 5, reason: "Goodwill after a complaint" })).status).toBe(200);
    expect((await s.store.get<WorkerDoc>("workers", wid))!.leadCredits).toBe(before + 5);
    expect((await s.call("POST", path, boss, { delta: -50, reason: "Credits were added by mistake" })).status).toBe(200);
    expect((await s.store.get<WorkerDoc>("workers", wid))!.leadCredits).toBe(0);
    const row = (await s.store.query<AuditDoc>("audit", { limit: 300 })).find((a) => a.field === "leadCredits" && a.reason === "Goodwill after a complaint");
    expect(row).toMatchObject({ oldValue: before, newValue: before + 5 });
  });

  it("never touches the wallet, the phone or the account", async () => {
    const { s, adm, wid, w } = await world();
    await s.store.update("users", w.id, { wallet: 500 });
    for (const field of [{ wallet: 9999 }, { phone: "9000000000" }, { leadCredits: 99 }, { verified: true }])
      expect((await s.call("PATCH", `/admin/workers/${wid}/pricing-hours`, adm, { hours: "8 AM – 6 PM", ...field, reason: "Trying protected fields" })).status).toBe(400);
    expect((await s.store.get<UserDoc>("users", w.id))!.wallet).toBe(500);
  });
});

describe("viewing an ID that is already on file", () => {
  it("needs the admin role and a written reason, and writes both to the log", async () => {
    const { s, adm, rev, boss, w } = await world();
    const path = `/admin/verifications/${w.id}/view`;
    expect([401, 403]).toContain((await s.call("POST", path, rev, { reason: "Customer dispute" })).status);
    expect((await s.call("POST", path, adm, {})).status).toBe(400);
    expect((await s.call("POST", path, adm, { reason: "no" })).status).toBe(400);
    const ok = await s.call("POST", path, adm, { reason: "Customer dispute about identity" });
    expect(ok.status).toBe(200);
    expect(ok.body["details"]).toMatchObject({ idType: "Aadhaar", idLast4: "1234", idNumber: "", image: TEST_ID_IMAGE });
    expect(ok.body["worker"].name).toBe("Person 9811111111");
    expect((await audit(s)).some((a) => a.includes("Viewed the ID, selfie and photo") && a.includes("Reason: Customer dispute about identity"))).toBe(true);
    expect((await s.call("POST", `/admin/verifications/${w.id}/view`, boss, { reason: "Owner check of the record" })).status).toBe(200);
    expect((await s.call("POST", "/admin/verifications/nobody/view", adm, { reason: "Customer dispute about identity" })).status).toBe(404);
  });

  it("does not count as the review step, so a decision still needs the normal open", async () => {
    const { s, adm, w } = await world();
    await s.call("POST", `/admin/verifications/${w.id}/view`, adm, { reason: "Customer dispute about identity" });
    expect((await s.call("POST", `/admin/verifications/${w.id}/decide`, adm, { decision: "approve" })).status).toBe(409);
    expect((await s.call("POST", `/admin/verifications/${w.id}/open`, adm, {})).status).toBe(200);
  });
});
