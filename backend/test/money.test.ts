import { describe, expect, it } from "vitest";
import { RazorpayGateway, signPayment, signWebhook } from "../src/gateway.js";
import { slotsFor } from "../src/shared/schedule.js";
import { setup } from "./helpers.js";

const KEY = "rzp_test_abc";
const SECRET = "secret_xyz";
const HOOK = "whsec_123";

/** A stand-in for api.razorpay.com that remembers what it was asked. */
function fakeRazorpay() {
  const calls: string[] = [];
  const payments = new Map<string, { order_id: string; amount: number; status: string }>();
  const refunds: { id: string; payment: string; ref: string }[] = [];
  let failRefunds = 0;
  let orders = 0;
  const http = async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace("https://api.razorpay.com/v1", "");
    calls.push(`${init.method} ${path}`);
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data });
    if (path === "/orders") {
      orders += 1;
      return ok({ id: `order_${orders}` });
    }
    const pm = path.match(/^\/payments\/([^/]+)(\/refunds?)?(\?.*)?$/);
    if (pm) {
      const id = pm[1]!;
      if (pm[2] === "/refund") {
        if (failRefunds > 0) {
          failRefunds -= 1;
          return { ok: false, status: 500, json: async () => ({ error: { description: "gateway down" } }) };
        }
        const notes = (JSON.parse(init.body ?? "{}") as { notes?: { ref?: string } }).notes ?? {};
        const r = { id: `rfnd_${refunds.length + 1}`, payment: id, ref: notes.ref ?? "" };
        refunds.push(r);
        return ok({ id: r.id, status: "processed" });
      }
      if (pm[2] === "/refunds") return ok({ items: refunds.filter((r) => r.payment === id).map((r) => ({ id: r.id, status: "processed", notes: { ref: r.ref } })) });
      const p = payments.get(id);
      return p ? ok({ id, ...p, method: "upi" }) : { ok: false, status: 404, json: async () => ({ error: { description: "not found" } }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { http, calls, payments, refunds, failNextRefunds: (n: number) => (failRefunds = n) };
}

async function world() {
  const s = await setup("memory");
  const rz = fakeRazorpay();
  s.core.gateway = new RazorpayGateway(KEY, SECRET, HOOK, rz.http);
  await s.core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 0, freeLeads: 20 }, "test");
  const w = await s.login("9500000001");
  const wid = (await s.call("PUT", "/me/worker", w.token, {
    name: "Money Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
    experienceYears: 5, languages: ["Hindi"], skills: ["Leaks"], price: 300, dayRate: 0, visitFee: 100, responseMins: 10, accepting: true,
    availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
  })).body["worker"].id as string;
  const c = await s.login("9500000002");
  const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
  const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
  const time = slotsFor(wk, date, new Date(s.clock.t))[0];
  let n = 0;
  const book = async () => {
    n += 1;
    const r = await s.call("POST", "/bookings", c.token, { id: `bk_money_${n}`, workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "Some address here", date, time, estimate: 300, kind: "visit" });
    const b = r.body["bookings"][0];
    await s.call("POST", `/bookings/${b.id}/accept`, w.token, {});
    return b.id as string;
  };
  return { s, rz, w, c, book, wid };
}

describe("a worker's own visit fee", () => {
  it("is what the customer pays the worker for the visit", async () => {
    const { s, c, book } = await world();
    const id = await book();
    const b = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
    expect(b.advance).toBe(100);
    expect(b.total).toBe(b.fee + 100);
  });
});

describe("Razorpay payment", () => {
  it("makes the order on the server, verifies the signature and the captured amount, and is safe to repeat", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const order = await s.call("POST", `/bookings/${id}/order`, c.token, {});
    expect(order.body["orderId"]).toBe("order_1");
    expect(order.body["keyId"]).toBe(KEY);
    // asking again reuses the same order
    expect((await s.call("POST", `/bookings/${id}/order`, c.token, {})).body["orderId"]).toBe("order_1");
    expect(rz.calls.filter((x) => x === "POST /orders")).toHaveLength(1);
    const total = order.body["amount"] as number;

    // a forged signature
    const forged = await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: "deadbeef" });
    expect(forged.status).toBe(400);
    // a valid signature but the gateway says the payment is not captured
    rz.payments.set("pay_1", { order_id: "order_1", amount: total * 100, status: "authorized" });
    const sig = signPayment(SECRET, "order_1", "pay_1");
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: sig })).status).toBe(402);
    // captured but for the wrong amount
    rz.payments.set("pay_1", { order_id: "order_1", amount: 100, status: "captured" });
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: sig })).status).toBe(402);
    // an order id from somewhere else
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_9", razorpay_payment_id: "pay_1", razorpay_signature: signPayment(SECRET, "order_9", "pay_1") })).status).toBe(400);
    // no proof at all
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" })).status).toBe(400);

    rz.payments.set("pay_1", { order_id: "order_1", amount: total * 100, status: "captured" });
    const ok = await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: sig });
    expect(ok.body["booking"].status).toBe("Confirmed");
    // the same answer again changes nothing and records no second payment
    const again = await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: sig });
    expect(again.status).toBe(200);
    const pays = (await s.call("GET", "/sync?since=0", c.token)).body["payments"].filter((p: { kind: string }) => p.kind === "booking");
    expect(pays).toHaveLength(1);
  });

  it("refunds through the gateway on cancel; a failed refund stays pending and the sweep retries it once", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const total = (await s.call("POST", `/bookings/${id}/order`, c.token, {})).body["amount"] as number;
    rz.payments.set("pay_2", { order_id: "order_1", amount: total * 100, status: "captured" });
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_2", razorpay_signature: signPayment(SECRET, "order_1", "pay_2") });
    rz.failNextRefunds(1);
    expect((await s.call("POST", `/bookings/${id}/cancel`, c.token, {})).status).toBe(200);
    const refundOf = async () => (await s.call("GET", "/sync?since=0", c.token)).body["payments"].find((p: { kind: string }) => p.kind === "refund");
    expect((await refundOf()).status).toBe("Refund pending");
    await s.core.sweep();
    expect((await refundOf()).status).toBe("Refunded");
    expect(rz.refunds).toHaveLength(1);
    await s.core.sweep();
    expect(rz.refunds).toHaveLength(1); // never twice
  });

  it("webhook: bad signature refused, a payment confirms a waiting booking, a replay is ignored, a late payment is refunded", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const total = (await s.call("POST", `/bookings/${id}/order`, c.token, {})).body["amount"] as number;
    const body = (event: string, pay: string, order: string, amount: number) =>
      JSON.stringify({ event, payload: { payment: { entity: { id: pay, order_id: order, amount, method: "upi", status: "captured" } } } });
    const send = (raw: string, eventId: string, sig = signWebhook(HOOK, raw)) =>
      s.app.inject({ method: "POST", url: "/webhooks/razorpay", payload: raw, headers: { "content-type": "application/json", "x-razorpay-signature": sig, "x-razorpay-event-id": eventId } });

    const raw = body("payment.captured", "pay_3", "order_1", total * 100);
    expect((await send(raw, "evt_1", "bad")).statusCode).toBe(401);
    expect((await send(raw, "evt_1")).statusCode).toBe(200);
    const st = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
    expect(st.status).toBe("Confirmed"); // customer closed the tab, the webhook did it
    expect(JSON.parse((await send(raw, "evt_1")).body).note).toBe("duplicate");

    // A second booking whose payment window passed before the money arrived
    const id2 = await book();
    const o2 = await s.call("POST", `/bookings/${id2}/order`, c.token, {});
    const total2 = o2.body["amount"] as number;
    s.clock.t += 3 * 86_400_000;
    await s.core.sweep(); // expires it
    const late = body("payment.captured", "pay_4", "order_2", total2 * 100);
    const r = await send(late, "evt_2");
    expect(JSON.parse(r.body).note).toBe("refunded");
    expect(rz.refunds.map((x) => x.payment)).toContain("pay_4");
  });
});

describe("worker wallet", () => {
  it("credits the visit charge on the code, and takes it back if the team later refunds", async () => {
    const { s, w, c, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    const id = await book();
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
    const code = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id).visitCode as string;
    const bal = async () => ((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number }).balance;
    expect(await bal()).toBe(0);
    expect((await s.call("POST", `/bookings/${id}/verify`, w.token, { code: "0000" === code ? "1111" : "0000" })).status).toBe(400);
    expect(await bal()).toBe(0);
    await s.call("POST", `/bookings/${id}/verify`, w.token, { code });
    expect(await bal()).toBe(0); // the code alone releases nothing
    expect((await s.call("POST", `/bookings/${id}/verify`, w.token, { code })).status).toBe(400);
    await s.call("POST", `/bookings/${id}/quote`, w.token, { amount: 300, days: 1, note: "" });
    await s.call("POST", `/bookings/${id}/quote/accept`, c.token, {});
    await s.call("POST", `/bookings/${id}/start`, w.token, { photoCount: 1 });
    await s.call("POST", `/bookings/${id}/done`, w.token, { finalAmount: 300, receivedAmount: 0, note: "done", photoCount: 1 });
    expect(await bal()).toBe(0); // still held until the customer accepts
    await s.call("POST", `/bookings/${id}/confirm`, c.token, {});
    expect(await bal()).toBe(100);
    await s.call("POST", `/bookings/${id}/confirm`, c.token, {});
    expect(await bal()).toBe(100); // never twice
  });

  it("customer who does not hire after the visit: no refund, the worker keeps the visit charge", async () => {
    const { s, w, c, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    const id = await book();
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
    const code = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id).visitCode as string;
    expect((await s.call("POST", `/bookings/${id}/reject-visit`, c.token, {})).status).toBe(400); // not visited yet
    await s.call("POST", `/bookings/${id}/verify`, w.token, { code });
    const r = await s.call("POST", `/bookings/${id}/reject-visit`, c.token, { reason: "Price too high" });
    expect(r.status).toBe(200);
    const mine = (await s.call("GET", "/sync?since=0", c.token)).body;
    const b = mine["bookings"].find((x: { id: string }) => x.id === id);
    expect(b.status).toBe("Completed");
    expect(b.metOnly).toBe(true);
    expect((mine["payments"] as { kind: string }[]).some((p) => p.kind === "refund")).toBe(false);
    const bal = ((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number }).balance;
    expect(bal).toBe(100);
    expect((await s.call("POST", `/bookings/${id}/reject-visit`, c.token, {})).status).toBe(400); // only once
    expect(((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number }).balance).toBe(100);
  });
});

describe("withdrawals", () => {
  it("min amount, fee + GST, balance check, one debit per request id, admin pays or rejects", async () => {
    const { s, w, c, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    (await import("../src/config.js")).config.adminPasscode = "correct-horse-battery";
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
    // earn ₹100 + ₹100 + ₹100 + ₹100 = 400 from four visits
    for (let i = 0; i < 4; i += 1) {
      const id = await book();
      await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
      const code = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id).visitCode as string;
      await s.call("POST", `/bookings/${id}/verify`, w.token, { code });
      await s.call("POST", `/bookings/${id}/quote`, w.token, { amount: 300, days: 1, note: "" });
      await s.call("POST", `/bookings/${id}/quote/accept`, c.token, {});
      await s.call("POST", `/bookings/${id}/start`, w.token, { photoCount: 1 });
      await s.call("POST", `/bookings/${id}/done`, w.token, { finalAmount: 300, receivedAmount: 0, note: "done", photoCount: 1 });
      await s.call("POST", `/bookings/${id}/confirm`, c.token, {});
    }
    const wallet = async () => (await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number; minWithdrawal: number; fee: number; gst: number; payouts: { status: string }[] };
    expect((await wallet()).balance).toBe(400);
    expect((await wallet()).minWithdrawal).toBe(300);
    const ask = (amount: number, id: string, upi = "worker@okbank") => s.call("POST", "/me/payouts", w.token, { id, amount, upi });
    expect((await ask(200, "po_below_min")).status).toBe(400); // under ₹300
    expect((await ask(500, "po_too_much")).status).toBe(400); // more than the wallet
    expect((await ask(300, "po_bad_upi", "not a upi")).status).toBe(400);
    const first = await ask(300, "po_first_1");
    expect(first.body).toMatchObject({ amount: 300, fee: 10, gst: 1.8, net: 288.2 });
    expect((await wallet()).balance).toBe(100);
    // the same request id again takes nothing more
    expect((await ask(300, "po_first_1")).status).toBe(200);
    expect((await wallet()).balance).toBe(100);
    // reject → money returns; paying twice is refused
    expect((await s.call("POST", "/admin/payouts/po_first_1/decide", adm, { decision: "reject", note: "" })).status).toBe(400);
    expect((await s.call("POST", "/admin/payouts/po_first_1/decide", adm, { decision: "reject", note: "UPI id was wrong" })).status).toBe(200);
    expect((await wallet()).balance).toBe(400);
    expect((await s.call("POST", "/admin/payouts/po_first_1/decide", adm, { decision: "paid", note: "UTR123456" })).status).toBe(400);
    // pay one for real
    await ask(300, "po_second_1");
    expect((await s.call("POST", "/admin/payouts/po_second_1/decide", adm, { decision: "paid", note: "UTR987654" })).status).toBe(200);
    const w2 = await wallet();
    expect(w2.balance).toBe(100);
    expect(w2.payouts.map((p) => p.status).sort()).toEqual(["Paid", "Rejected"]);
    // two at once cannot overdraw
    await Promise.all([ask(300, "po_race_a1"), ask(300, "po_race_b1")].map((p) => p.catch(() => null)));
    expect((await wallet()).balance).toBeGreaterThanOrEqual(0);
  });
});
