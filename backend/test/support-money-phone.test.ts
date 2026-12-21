import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import type { AuditDoc, BookingDoc, NotificationDoc, PaymentDoc, UserDoc, WorkerDoc } from "../src/domain/docs.js";
import { toPaise } from "../src/gateway.js";
import { slotsFor } from "../src/shared/schedule.js";
import { TEST_ID_IMAGE, setup } from "./helpers.js";

const cfg = config as unknown as { adminEmails: string[]; requireWorkerId: boolean };
const tok = (email: string, name = "") => ({ idToken: `dev:${email}:${name}` });
const profile = (tag: string) => ({
  name: `Person ${tag}`, dateOfBirth: "1990-01-01", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work.", city: "Nagpur", area: "Dharampeth", lat: 21.1458, lng: 79.0882,
  experienceYears: 5, languages: ["Hindi"], skills: ["Leak repair"], price: 300, dayRate: 0, responseMins: 10, accepting: true, travel: { mode: "local", localRadiusKm: 10 },
  contact: { phone: tag, whatsapp: tag, instagram: "", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true },
  availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
});
const govId = (tag: string) => ({ idType: "Aadhaar", idNumber: "1234", nameOnId: `Person ${tag}`, maskedImage: TEST_ID_IMAGE, maskConfirmed: true, liveSelfie: TEST_ID_IMAGE, selfieConsent: true });

beforeEach(() => { cfg.adminEmails = ["boss@sab.in"]; cfg.requireWorkerId = true; });
afterEach(() => { cfg.adminEmails = []; cfg.requireWorkerId = false; });

async function world() {
  const s = await setup("memory");
  await s.core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 0, freeLeads: 20 }, "test");
  const boss = (await s.call("POST", "/auth/admin-google", null, tok("boss@sab.in", "Boss"))).body["token"] as string;
  await s.call("POST", "/admin/admins", boss, { email: "adm@sab.in", name: "Amit", role: "admin" });
  const adm = (await s.call("POST", "/auth/admin-google", null, tok("adm@sab.in", "Amit"))).body["token"] as string;
  const w = await s.login("9811111111");
  const wid = (await s.call("PUT", "/me/worker", w.token, { ...profile("9811111111"), govId: govId("9811111111") })).body["worker"].id as string;
  const w2 = await s.login("9822222222");
  await s.call("PUT", "/me/worker", w2.token, { ...profile("9822222222"), govId: govId("9822222222") });
  const c = await s.login("9500000099");
  const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
  const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
  const time = slotsFor(wk, date, new Date(s.clock.t))[0];
  const booked = await s.call("POST", "/bookings", c.token, {
    id: "bk_money_1", workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Test Lane", lat: 21.1458, lng: 79.0882,
    date, time, service: "Tap repair", estimate: 300, kind: "fixed", problem: "Leaking tap", urgent: false,
  });
  expect(booked.status).toBe(200);
  const id = booked.body["bookings"][0].id as string;
  const b = (await s.store.get<BookingDoc>("bookings", id))!;
  return { s, boss, adm, w, w2, wid, c, id, b };
}
type World = Awaited<ReturnType<typeof world>>;
const audit = async (s: World["s"]) => (await s.store.query<AuditDoc>("audit", { limit: 400 })).map((a) => a.action);

/** A fake Razorpay that knows a few payments and records every refund it is asked for. */
function fakeRazorpay(s: World["s"], payments: Record<string, { orderId: string; amountPaise: number; status: string }>) {
  const refunds: { paymentId: string; amount: number; key?: string }[] = [];
  s.core.gateway = {
    mode: "razorpay", keyId: "rzp_test_x", payouts: false,
    fetchPayment: async (id: string) => {
      const p = payments[id];
      if (!p) throw new Error("not found");
      return { id, orderId: p.orderId, amountPaise: p.amountPaise, status: p.status, method: "upi" };
    },
    refund: async (paymentId: string, amount: number, _notes: unknown, key?: string) => { refunds.push({ paymentId, amount, ...(key ? { key } : {}) }); return { id: `rfnd_${refunds.length}`, status: "processed" }; },
    refundsOf: async () => [],
  } as never;
  return refunds;
}

describe("refunding a payment that no booking uses", () => {
  const ready = async () => {
    const w = await world();
    await w.s.store.update("bookings", w.id, { orderId: "order_ref001", status: "Cancelled" });
    const refunds = fakeRazorpay(w.s, { pay_refund001: { orderId: "order_ref001", amountPaise: toPaise(w.b.total), status: "captured" } });
    return { ...w, refunds };
  };
  const body = (id: string, over: Record<string, unknown> = {}) => ({ bookingId: id, paymentId: "pay_refund001", reason: "Customer paid after the booking expired", ...over });
  const path = "/admin/payments/refund-stray";

  it("is for owners only, needs a real reason, and needs real payments switched on", async () => {
    const { s, boss, adm, id, c } = await ready();
    expect([401, 403]).toContain((await s.call("POST", path, adm, body(id))).status);
    expect([401, 403]).toContain((await s.call("POST", path, c.token, body(id))).status);
    expect((await s.call("POST", path, boss, body(id, { reason: "short" }))).status).toBe(400);
    expect((await s.call("POST", path, boss, body("nope"))).status).toBe(404);
    // with real payments off (demo mode) there is nothing to refund
    const demo = await world();
    expect(demo.s.core.gateway.mode).not.toBe("razorpay");
    expect((await demo.s.call("POST", path, demo.boss, body(demo.id))).status).toBe(409);
  });

  it("sends the money back once, tells the customer, and keeps the staff reason out of the customer note", async () => {
    const { s, boss, id, b, c, refunds } = await ready();
    const r = await s.call("POST", path, boss, body(id));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, amount: b.total, status: "Refunded", already: false });
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ paymentId: "pay_refund001", amount: b.total });
    const row = (await s.store.query<PaymentDoc>("payments", { where: [["paymentId", "==", "pay_refund001"]], limit: 5 })).find((p) => p.kind === "refund")!;
    expect(row).toMatchObject({ status: "Refunded", ref: id, amount: b.total });
    expect(row.note).not.toContain("expired");
    const told = (await s.store.query<NotificationDoc>("notifications", { where: [["userId", "==", c.id]], limit: 30 })).filter((n) => n.title === "Payment refunded");
    expect(told).toHaveLength(1);
    expect((await audit(s)).some((a) => a.includes("Refunded the unused payment pay_refund001") && a.includes("Customer paid after the booking expired"))).toBe(true);
  });

  it("never refunds twice, however many times it is pressed", async () => {
    const { s, boss, id, refunds } = await ready();
    await s.call("POST", path, boss, body(id));
    const again = await s.call("POST", path, boss, body(id));
    expect(again.status).toBe(200);
    expect(again.body["already"]).toBe(true);
    await Promise.all([s.call("POST", path, boss, body(id)), s.call("POST", path, boss, body(id))]);
    expect(refunds).toHaveLength(1);
    expect(await s.store.query<PaymentDoc>("payments", { where: [["ref", "==", id]], limit: 20 }).then((r) => r.filter((p) => p.kind === "refund"))).toHaveLength(1);
  });

  it("refuses a payment that pays for the booking, a booking still waiting, another order, or a payment that was not captured", async () => {
    const { s, boss, id, b, refunds } = await ready();
    await s.store.update("bookings", id, { txn: "pay_refund001", status: "Confirmed" });
    expect((await s.call("POST", path, boss, body(id))).status).toBe(409); // it pays for the booking: cancel the booking instead
    await s.store.update("bookings", id, { txn: "", status: "Awaiting payment" });
    expect((await s.call("POST", path, boss, body(id))).status).toBe(409); // still waiting: confirm it instead
    await s.store.update("bookings", id, { status: "Cancelled", orderId: "order_other" });
    expect((await s.call("POST", path, boss, body(id))).status).toBe(409); // different order
    await s.store.update("bookings", id, { orderId: "order_ref001" });
    fakeRazorpay(s, { pay_refund001: { orderId: "order_ref001", amountPaise: toPaise(b.total), status: "failed" } });
    expect((await s.call("POST", path, boss, body(id))).status).toBe(409); // not captured
    expect((await s.call("POST", path, boss, body(id, { paymentId: "pay_unknown01" }))).status).toBe(502);
    expect(refunds).toHaveLength(0);
  });

  it("refunds a second payment on a booking that is already paid", async () => {
    const { s, boss, id, b } = await ready();
    await s.store.update("bookings", id, { status: "Confirmed", txn: "pay_first0001" });
    const refunds = fakeRazorpay(s, { pay_dup00001: { orderId: "order_ref001", amountPaise: toPaise(b.total), status: "captured" } });
    const r = await s.call("POST", path, boss, body(id, { paymentId: "pay_dup00001" }));
    expect(r.status).toBe(200);
    expect(refunds).toHaveLength(1);
    expect((await s.store.get<BookingDoc>("bookings", id))!.txn).toBe("pay_first0001");
  });

  it("offers the refund only to owners when a re-check finds an unused payment", async () => {
    const { s, boss, adm, id } = await ready();
    const asOwner = await s.call("POST", "/admin/payments/recheck", boss, { bookingId: id, paymentId: "pay_refund001" });
    expect(asOwner.body).toMatchObject({ verdict: "stray", canRefund: true });
    const asAdmin = await s.call("POST", "/admin/payments/recheck", adm, { bookingId: id, paymentId: "pay_refund001" });
    expect(asAdmin.body).toMatchObject({ verdict: "stray", canRefund: false });
  });
});

describe("changing a worker's phone number", () => {
  const path = (wid: string) => `/admin/workers/${wid}/change-phone`;
  const body = (over: Record<string, unknown> = {}) => ({ target: "listedPhone", phone: "9700000001", confirmPhone: "9700000001", reason: "Worker lost his old SIM, verified by call", ...over });

  it("is for owners only, and the support view says who may use it", async () => {
    const { s, boss, adm, wid } = await world();
    expect([401, 403]).toContain((await s.call("POST", path(wid), adm, body())).status);
    expect((await s.call("GET", `/admin/workers/${wid}/support`, boss)).body["canChangePhone"]).toBe(true);
    expect((await s.call("GET", `/admin/workers/${wid}/support`, adm)).body["canChangePhone"]).toBe(false);
  });

  it("checks the number, the two entries, the reason, and that nobody else uses it", async () => {
    const { s, boss, wid, c } = await world();
    expect((await s.call("POST", path(wid), boss, body({ phone: "12345", confirmPhone: "12345" }))).status).toBe(400);
    expect((await s.call("POST", path(wid), boss, body({ phone: "5700000001", confirmPhone: "5700000001" }))).status).toBe(400); // must start with 6 to 9
    expect((await s.call("POST", path(wid), boss, body({ confirmPhone: "9700000002" }))).status).toBe(400);
    expect((await s.call("POST", path(wid), boss, body({ reason: "short" }))).status).toBe(400);
    expect((await s.call("POST", path("nope"), boss, body())).status).toBe(404);
    expect((await s.call("POST", path(wid), boss, body({ phone: "9811111111", confirmPhone: "9811111111" }))).status).toBe(409); // already on file
    await s.store.update("users", c.id, { phone: "9700000001" });
    expect((await s.call("POST", path(wid), boss, body())).status).toBe(409); // on another account
    await s.store.update("users", c.id, { phone: "" });
    expect((await s.call("POST", path(wid), boss, body({ phone: "9822222222", confirmPhone: "9822222222" }))).status).toBe(409); // another worker lists it
    expect(((await s.store.get<WorkerDoc>("workers", wid))!).contact.phone).toBe("9811111111");
  });

  it("changes the listed number and the WhatsApp that matched it, masks the log, and tells the worker", async () => {
    const { s, boss, wid, w } = await world();
    const r = await s.call("POST", path(wid), boss, body());
    expect(r.status).toBe(200);
    const saved = (await s.store.get<WorkerDoc>("workers", wid))!;
    expect(saved.contact).toMatchObject({ phone: "9700000001", whatsapp: "9700000001" });
    const rows = (await s.store.query<AuditDoc>("audit", { limit: 400 })).filter((a) => a.targetUserId === w.id && String(a.field).startsWith("contact"));
    expect(rows.map((a) => a.field).sort()).toEqual(["contactPhone", "contactWhatsapp"]);
    expect(JSON.stringify(rows)).not.toContain("9700000001");
    expect(JSON.stringify(rows)).not.toContain("9811111111");
    expect(rows[0]!.reason).toBe("Worker lost his old SIM, verified by call");
    const told = (await s.store.query<NotificationDoc>("notifications", { where: [["userId", "==", w.id]], limit: 30 })).filter((n) => n.title === "Your phone number was changed");
    expect(told).toHaveLength(1);
    expect(told[0]!.text).toContain("001");
    expect(told[0]!.text).not.toContain("9700000001");
  });

  it("allows only one change a day, then again the next day", async () => {
    const { s, boss, wid } = await world();
    expect((await s.call("POST", path(wid), boss, body())).status).toBe(200);
    expect((await s.call("POST", path(wid), boss, body({ phone: "9700000003", confirmPhone: "9700000003" }))).status).toBe(429);
    s.clock.t += 25 * 3_600_000;
    expect((await s.call("POST", path(wid), boss, body({ phone: "9700000003", confirmPhone: "9700000003" }))).status).toBe(200);
    expect(((await s.store.get<WorkerDoc>("workers", wid))!).contact.phone).toBe("9700000003");
  });

  it("changes the account phone without touching the listed number", async () => {
    const { s, boss, wid, w } = await world();
    await s.store.update("users", w.id, { phone: "9811111111" });
    const r = await s.call("POST", path(wid), boss, body({ target: "accountPhone" }));
    expect(r.status).toBe(200);
    expect((await s.store.get<UserDoc>("users", w.id))!.phone).toBe("9700000001");
    expect(((await s.store.get<WorkerDoc>("workers", wid))!).contact.phone).toBe("9811111111");
    expect((await audit(s)).some((a) => a.includes("Changed worker accountPhone"))).toBe(true);
  });
});
