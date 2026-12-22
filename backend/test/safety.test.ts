import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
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
describe("SOS", () => {
  it("reaches the team, refuses strangers and can be closed", async () => {
    const { s, adm: rev, c, w, bookingId } = await world();
    const url = `/bookings/${bookingId}/sos`;
    expect((await s.call("POST", url, c.token, {})).status).toBe(400); // not accepted yet
    await s.store.update("bookings", bookingId, { status: "Confirmed" });
    const stranger = await s.login("9500000001");
    expect((await s.call("POST", url, stranger.token, {})).status).toBe(404);
    expect((await s.call("POST", url, c.token, { start: true })).status).toBe(200);
    expect((await s.call("POST", url, c.token, { lat: 21.1, lng: 79.1 })).status).toBe(200);
    expect((await s.call("POST", url, w.token, {})).status).toBe(200);
    expect((await s.call("GET", "/admin/sos", c.token)).status).toBe(401);
    const listed = await s.call("GET", "/admin/sos", rev);
    expect(listed).toMatchObject({ status: 200 });
    const alerts = listed.body["alerts"] as { id: string; by: string; lat: number | null; phone: string }[];
    expect(alerts.map((a) => a.by).sort()).toEqual(["customer", "worker"]);
    const mine = alerts.find((a) => a.by === "customer")!;
    expect([mine.lat, mine.phone]).toEqual([21.1, "9500000099"]);
    expect((await s.call("POST", `/admin/sos/${mine.id}/close`, rev, {})).status).toBe(200);
    expect(((await s.call("GET", "/admin/sos", rev)).body["alerts"] as unknown[]).length).toBe(1);
    // A late location update stays closed; a new press opens it again.
    expect((await s.call("POST", url, c.token, { lat: 21.2, lng: 79.2 })).body["closed"]).toBe(true);
    expect((await s.call("POST", url, c.token, { start: true })).status).toBe(200);
    expect(((await s.call("GET", "/admin/sos", rev)).body["alerts"] as unknown[]).length).toBe(2);
    await s.store.update("bookings", bookingId, { status: "Completed" });
    expect((await s.call("POST", url, c.token, { start: true })).status).toBe(400);
  });
});
