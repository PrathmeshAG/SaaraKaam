import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { RazorpayGateway, toPaise } from "../src/gateway.js";
import { slotsFor } from "../src/shared/schedule.js";
import { MIN_VISIT_FEE } from "../src/shared/workers.js";
import type { AuditDoc, BookingDoc, PaymentDoc } from "../src/domain/docs.js";
import { maskPhone } from "../src/modules/support.js";
import { setup } from "./helpers.js";

const cfg = config as unknown as { adminPasscode: string; production: boolean };

/** A booking that is waiting for payment, plus an admin token. */
async function world() {
  cfg.adminPasscode = "support-test-pass"; cfg.production = false;
  const s = await setup("memory");
  await s.core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 0, freeLeads: 20 }, "test");
  const w = await s.login("9500000011");
  const wid = (await s.call("PUT", "/me/worker", w.token, {
    name: "Support Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
    experienceYears: 5, languages: ["Hindi"], skills: ["Leaks"], price: 300, dayRate: 0, visitFee: MIN_VISIT_FEE, responseMins: 10, accepting: true,
    availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false, contact: { phone: "9811100022", whatsapp: "" },
  })).body["worker"].id as string;
  const c = await s.login("9500000012");
  const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
  const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
  const time = slotsFor(wk, date, new Date(s.clock.t))[0];
  const r = await s.call("POST", "/bookings", c.token, {
    id: "bk_support_1", workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Test Lane, Dharampeth", lat: 21.1458, lng: 79.0882,
    date, time, service: "Tap repair", estimate: 300, kind: "fixed", problem: "Leaking tap", urgent: false,
  });
  expect(r.status).toBe(200);
  const id = r.body["bookings"][0].id as string;
  await s.call("POST", `/bookings/${id}/accept`, w.token, {});
  const admin = (await s.call("POST", "/auth/admin", null, { passcode: "support-test-pass" })).body["token"] as string;
  return { s, id, admin, c, w };
}

afterEach(() => { cfg.adminPasscode = ""; });

describe("masking a phone number", () => {
  it("keeps the first two and last three digits", () => {
    expect(maskPhone("9876543210")).toBe("98•••••210");
    expect(maskPhone("12345")).toBe("•••••");
    expect(maskPhone("")).toBe("");
    expect(maskPhone(undefined)).toBe("");
  });
});

describe("booking support view", () => {
  it("shows the booking with masked numbers, and refuses anyone who is not staff", async () => {
    const { s, id, admin, c } = await world();
    const r = await s.call("GET", `/admin/bookings/${id}/support`, admin);
    expect(r.status).toBe(200);
    expect(r.body["booking"]).toMatchObject({ id, address: "12 Test Lane, Dharampeth", status: "Awaiting payment" });
    expect(r.body["people"].customer.phone).toMatch(/•/);
    expect(r.body["people"].customer.phone).not.toBe("9500000012");
    expect(r.body["people"].worker.phone).toMatch(/•/);
    expect(r.body["people"].worker.phone).not.toBe("9811100022");
    expect([401, 403]).toContain((await s.call("GET", `/admin/bookings/${id}/support`, c.token)).status);
    expect((await s.call("GET", `/admin/bookings/${id}/support`, null)).status).toBe(401);
    expect((await s.call("GET", "/admin/bookings/nope/support", admin)).status).toBe(404);
  });

  it("reveals a number only with a reason, and writes it to the activity log", async () => {
    const { s, id, admin } = await world();
    const path = `/admin/bookings/${id}/reveal-contact`;
    expect((await s.call("POST", path, admin, { who: "customer", reason: "no" })).status).toBe(400);
    const ok = await s.call("POST", path, admin, { who: "customer", reason: "Customer called support" });
    expect(ok.status).toBe(200);
    expect(ok.body["phone"]).toBe("9500000012");
    const worker = await s.call("POST", path, admin, { who: "worker", reason: "Check the worker number" });
    expect(worker.body["phone"]).toBe("9811100022");
    const log = (await s.store.query<AuditDoc>("audit", { limit: 100 })).map((a) => a.action);
    expect(log.some((a) => a.includes("Revealed the customer phone") && a.includes("Customer called support"))).toBe(true);
  });

  it("keeps internal notes, newest first", async () => {
    const { s, id, admin } = await world();
    const path = `/admin/bookings/${id}/notes`;
    expect((await s.call("POST", path, admin, { text: " " })).status).toBe(400);
    await s.call("POST", path, admin, { text: "Customer says the worker was late" });
    const second = await s.call("POST", path, admin, { text: "Called the worker, he agreed to refund the visit" });
    expect(second.body["notes"].map((n: { text: string }) => n.text)).toEqual(["Called the worker, he agreed to refund the visit", "Customer says the worker was late"]);
    const view = await s.call("GET", `/admin/bookings/${id}/support`, admin);
    expect(view.body["notes"]).toHaveLength(2);
    expect(view.body["notes"][0].by).toBeTruthy();
  });
});

describe("payment look-up and re-check", () => {
  const stubGateway = (s: Awaited<ReturnType<typeof world>>["s"], payment: { id: string; orderId: string; amountPaise: number; status: string; method: string } | Error) => {
    s.core.gateway = {
      mode: "razorpay", keyId: "rzp_test_x", payouts: false,
      fetchPayment: async () => { if (payment instanceof Error) throw payment; return payment; },
    } as never;
  };

  it("says so in demo mode and needs a payment id", async () => {
    const { s, id, admin } = await world();
    const demo = await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id });
    expect(demo.body["verdict"]).toBe("demo");
    stubGateway(s, new Error("x"));
    expect((await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id })).status).toBe(400);
    expect((await s.call("POST", "/admin/payments/recheck", admin, {})).status).toBe(400);
  });

  it("confirms a booking whose webhook never came, once, and never refunds", async () => {
    const { s, id, admin } = await world();
    const b = (await s.store.get<BookingDoc>("bookings", id))!;
    await s.store.update("bookings", id, { orderId: "order_test001" });
    stubGateway(s, { id: "pay_test001", orderId: "order_test001", amountPaise: toPaise(b.total), status: "captured", method: "upi" });
    const first = await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id, paymentId: "pay_test001" });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ verdict: "recovered", action: "confirmed" });
    const after = (await s.store.get<BookingDoc>("bookings", id))!;
    expect(after.status).not.toBe("Awaiting payment");
    expect(after.txn).toBe("pay_test001");
    const pays = await s.store.query<PaymentDoc>("payments", { where: [["ref", "==", id]], limit: 10 });
    expect(pays.filter((p) => p.kind === "booking")).toHaveLength(1);
    expect(pays.filter((p) => p.kind === "refund")).toHaveLength(0);
    // checking again only checks the ledger
    const again = await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id });
    expect(again.body).toMatchObject({ verdict: "ok", action: "ledger-checked" });
    expect((await s.store.query<PaymentDoc>("payments", { where: [["ref", "==", id]], limit: 10 })).filter((p) => p.kind === "booking")).toHaveLength(1);
    const log = (await s.store.query<AuditDoc>("audit", { limit: 100 })).map((a) => a.action);
    expect(log.some((a) => a.includes("Payment re-check pay_test001") && a.includes("recovered"))).toBe(true);
  });

  it("changes nothing when the payment is not captured, the amount is wrong, or Razorpay cannot find it", async () => {
    const { s, id, admin } = await world();
    const b = (await s.store.get<BookingDoc>("bookings", id))!;
    await s.store.update("bookings", id, { orderId: "order_test002" });
    stubGateway(s, { id: "pay_test002", orderId: "order_test002", amountPaise: toPaise(b.total), status: "failed", method: "upi" });
    expect((await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id, paymentId: "pay_test002" })).body["verdict"]).toBe("not-captured");
    stubGateway(s, { id: "pay_test002", orderId: "order_test002", amountPaise: toPaise(b.total) + 100, status: "captured", method: "upi" });
    expect((await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id, paymentId: "pay_test002" })).body["verdict"]).toBe("mismatch");
    stubGateway(s, { id: "pay_test002", orderId: "order_other", amountPaise: toPaise(b.total), status: "captured", method: "upi" });
    expect((await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id, paymentId: "pay_test002" })).body["verdict"]).toBe("mismatch");
    stubGateway(s, new Error("Razorpay: not found"));
    expect((await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id, paymentId: "pay_missing01" })).body["verdict"]).toBe("not-found");
    expect((await s.store.get<BookingDoc>("bookings", id))!.status).toBe("Awaiting payment");
  });

  it("finds the payment from the order id alone when the booking and the ledger have no payment id", async () => {
    const { s, id, admin } = await world();
    const b = (await s.store.get<BookingDoc>("bookings", id))!;
    await s.store.update("bookings", id, { orderId: "order_test004" });
    expect(b.txn).toBe("");
    const good = { id: "pay_test004", orderId: "order_test004", amountPaise: toPaise(b.total), status: "captured", method: "upi" };
    const failedTry = { id: "pay_test004a", orderId: "order_test004", amountPaise: toPaise(b.total), status: "failed", method: "upi" };
    s.core.gateway = {
      mode: "razorpay", keyId: "rzp_test_x", payouts: false,
      paymentsOfOrder: async () => [failedTry, good],
      fetchPayment: async (pid: string) => (pid === good.id ? good : failedTry),
    } as never;
    const r = await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id });
    expect(r.body).toMatchObject({ verdict: "recovered", action: "confirmed" });
    expect((await s.store.get<BookingDoc>("bookings", id))!.txn).toBe("pay_test004");
  });

  it("says the customer did not pay when Razorpay has no payment on the order, and stops on two captured payments", async () => {
    const { s, id, admin } = await world();
    const b = (await s.store.get<BookingDoc>("bookings", id))!;
    await s.store.update("bookings", id, { orderId: "order_test005" });
    const cap = (n: string) => ({ id: `pay_test005${n}`, orderId: "order_test005", amountPaise: toPaise(b.total), status: "captured", method: "upi" });
    let attempts: unknown[] = [];
    s.core.gateway = { mode: "razorpay", keyId: "rzp_test_x", payouts: false, paymentsOfOrder: async () => attempts, fetchPayment: async () => cap("x") } as never;
    expect((await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id })).body["verdict"]).toBe("not-found");
    attempts = [cap("a"), cap("b")];
    expect((await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id })).body["verdict"]).toBe("mismatch");
    expect((await s.store.get<BookingDoc>("bookings", id))!.status).toBe("Awaiting payment");
  });

  it("the real gateway asks Razorpay for the payments of an order", async () => {
    const calls: string[] = [];
    const http = async (url: string, init: { method: string }) => {
      calls.push(`${init.method} ${url.replace("https://api.razorpay.com/v1", "")}`);
      return { ok: true, status: 200, json: async () => ({ items: [{ id: "pay_x1", order_id: "order_x", amount: 7900, status: "captured", method: "upi" }] }) };
    };
    const gw = new RazorpayGateway("rzp_test_k", "secret", "hook", http as never);
    expect(await gw.paymentsOfOrder("order_x")).toEqual([{ id: "pay_x1", orderId: "order_x", amountPaise: 7900, status: "captured", method: "upi" }]);
    expect(calls).toEqual(["GET /orders/order_x/payments"]);
  });

  it("only reports a payment for a booking that is no longer open", async () => {
    const { s, id, admin } = await world();
    const b = (await s.store.get<BookingDoc>("bookings", id))!;
    await s.store.update("bookings", id, { orderId: "order_test003", status: "Cancelled" });
    stubGateway(s, { id: "pay_test003", orderId: "order_test003", amountPaise: toPaise(b.total), status: "captured", method: "upi" });
    const r = await s.call("POST", "/admin/payments/recheck", admin, { bookingId: id, paymentId: "pay_test003" });
    expect(r.body).toMatchObject({ verdict: "stray", action: "none" });
    expect((await s.store.get<BookingDoc>("bookings", id))!.status).toBe("Cancelled");
    expect(await s.store.query<PaymentDoc>("payments", { where: [["ref", "==", id]], limit: 10 })).toHaveLength(0);
  });

  it("finds a payment by Razorpay id, order id or booking id", async () => {
    const { s, id, admin, c } = await world();
    await s.store.set<PaymentDoc>("payments", { id: "pay_doc_1", userId: "u", kind: "booking", ref: id, label: "Tap repair", amount: 350, gst: 0, method: "UPI", status: "Paid", at: "2026-10-27T10:00:00.000Z", orderId: "order_look", paymentId: "pay_look", note: "" });
    for (const q of ["pay_look", "order_look", id]) {
      const r = await s.call("GET", `/admin/payments/lookup?q=${encodeURIComponent(q)}`, admin);
      expect(r.status).toBe(200);
      expect(r.body["payments"].map((p: { id: string }) => p.id)).toContain("pay_doc_1");
      expect(r.body["bookingIds"]).toContain(id);
    }
    expect((await s.call("GET", "/admin/payments/lookup?q=ab", admin)).status).toBe(400);
    expect([401, 403]).toContain((await s.call("GET", "/admin/payments/lookup?q=pay_look", c.token)).status);
  });
});
