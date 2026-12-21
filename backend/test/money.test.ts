import { describe, expect, it, vi } from "vitest";
import { config, razorpayProductionKeyPolicy } from "../src/config.js";
import { DisabledGateway, RazorpayGateway, signPayment, signWebhook } from "../src/gateway.js";
import { slotsFor } from "../src/shared/schedule.js";
import { MIN_VISIT_FEE } from "../src/shared/workers.js";
import { setup } from "./helpers.js";
import type { BookingDoc, PaymentDoc, WorkerDoc } from "../src/domain/docs.js";

/** What a new worker earns per visit: the platform base. */
const VISIT = MIN_VISIT_FEE;
const KEY = "rzp_test_abc";
const SECRET = "secret_xyz";
const HOOK = "whsec_123";

/** A stand-in for api.razorpay.com that remembers what it was asked. */
function fakeRazorpay() {
  const calls: string[] = [];
  const payments = new Map<string, { order_id: string; amount: number; status: string }>();
  const refunds: { id: string; payment: string; ref: string; key: string; status: string }[] = [];
  const refundKeys = new Map<string, { id: string; status: string }>();
  let failRefunds = 0;
  let nextRefundStatus = "processed";
  let orders = 0;
  const orderBodies: { amount: number; receipt: string; notes: Record<string, string> }[] = [];
  const http = async (url: string, init: { method: string; body?: string; headers?: Record<string, string> }) => {
    const path = url.replace("https://api.razorpay.com/v1", "");
    calls.push(`${init.method} ${path}`);
    const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data });
    if (path === "/orders") {
      orders += 1;
      orderBodies.push(JSON.parse(init.body ?? "{}"));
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
        const key = init.headers?.["X-Refund-Idempotency"] ?? "";
        const prior = refundKeys.get(key);
        if (prior) return ok(prior);
        const notes = (JSON.parse(init.body ?? "{}") as { notes?: { ref?: string } }).notes ?? {};
        const response = { id: `rfnd_${refunds.length + 1}`, status: nextRefundStatus };
        nextRefundStatus = "processed";
        refunds.push({ id: response.id, payment: id, ref: notes.ref ?? "", key, status: response.status });
        if (key) refundKeys.set(key, response);
        return ok(response);
      }
      if (pm[2] === "/refunds") return ok({ items: refunds.filter((r) => r.payment === id).map((r) => ({ id: r.id, status: r.status, notes: { ref: r.ref } })) });
      const p = payments.get(id);
      return p ? ok({ id, ...p, method: "upi" }) : { ok: false, status: 404, json: async () => ({ error: { description: "not found" } }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { http, calls, payments, refunds, orderBodies, failNextRefunds: (n: number) => (failRefunds = n), setNextRefundStatus: (status: string) => (nextRefundStatus = status) };
}

describe("production Razorpay test-key policy", () => {
  it("blocks test keys by default when the production guard is on", () => {
    expect(razorpayProductionKeyPolicy(true, "rzp_test_", false)).toBe("blocked");
  });

  it("allows test keys only when the explicit temporary bypass is enabled", () => {
    expect(razorpayProductionKeyPolicy(true, "rzp_test_", true)).toBe("test");
  });

  it("does not block live keys", () => {
    expect(razorpayProductionKeyPolicy(true, "rzp_live_", false)).toBe("normal");
  });
});

describe("blocked production payment gateway", () => {
  it("fails closed instead of falling back to demo/free payment behaviour", async () => {
    const gateway = new DisabledGateway("Payments are disabled in production.");
    expect(gateway.mode).toBe("razorpay");
    expect(gateway.keyId).toBe("");
    expect(gateway.payouts).toBe(false);
    expect(gateway.verifySignature("order", "payment", "signature")).toBe(false);
    await expect(gateway.createOrder({ amountRupees: 100, receipt: "receipt", notes: {} })).rejects.toThrow("Payments are disabled");
    await expect(gateway.fetchPayment("payment")).rejects.toThrow("Payments are disabled");
  });
});

async function world() {
  const s = await setup("memory");
  const rz = fakeRazorpay();
  s.core.gateway = new RazorpayGateway(KEY, SECRET, HOOK, rz.http);
  await s.core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 0, freeLeads: 20 }, "test");
  const w = await s.login("9500000001");
  const wid = (await s.call("PUT", "/me/worker", w.token, {
    name: "Money Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
    experienceYears: 5, languages: ["Hindi"], skills: ["Leaks"], price: 300, dayRate: 0, visitFee: VISIT, responseMins: 10, accepting: true,
    availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
  })).body["worker"].id as string;
  const c = await s.login("9500000002");
  const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
  const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
  const time = slotsFor(wk, date, new Date(s.clock.t))[0];
  let n = 0;
  /** A request the worker has not answered yet. */
  const ask = async () => {
    n += 1;
    const r = await s.call("POST", "/bookings", c.token, { id: `bk_money-${n}`, workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "Some address here", lat: 21.1458, lng: 79.0882, date, time, estimate: 300, kind: "visit" });
    const b = r.body["bookings"][0];
    return b.id as string;
  };
  const book = async () => {
    const id = await ask();
    await s.call("POST", `/bookings/${id}/accept`, w.token, {});
    return id;
  };
  return { s, rz, w, c, book, ask, wid };
}

describe("a worker's own visit fee", () => {
  it("is what the customer pays the worker for the visit", async () => {
    const { s, c, book } = await world();
    const id = await book();
    const b = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
    expect(b.advance).toBe(VISIT);
    expect(b.total).toBe(b.fee + VISIT);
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
    const forged = await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_0001", razorpay_signature: "deadbeef" });
    expect(forged.status).toBe(400);
    // a valid signature but the gateway says the payment is not captured
    rz.payments.set("pay_0001", { order_id: "order_1", amount: total * 100, status: "authorized" });
    const sig = signPayment(SECRET, "order_1", "pay_0001");
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_0001", razorpay_signature: sig })).status).toBe(402);
    // captured but for the wrong amount
    rz.payments.set("pay_0001", { order_id: "order_1", amount: 100, status: "captured" });
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_0001", razorpay_signature: sig })).status).toBe(402);
    // an order id from somewhere else
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_9", razorpay_payment_id: "pay_0001", razorpay_signature: signPayment(SECRET, "order_9", "pay_0001") })).status).toBe(400);
    // no proof at all
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" })).status).toBe(400);

    rz.payments.set("pay_0001", { order_id: "order_1", amount: total * 100, status: "captured" });
    const ok = await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_0001", razorpay_signature: sig });
    expect(ok.body["booking"].status).toBe("Confirmed");
    // the same answer again changes nothing and records no second payment
    const again = await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_0001", razorpay_signature: sig });
    expect(again.status).toBe(200);
    const pays = (await s.call("GET", "/sync?since=0", c.token)).body["payments"].filter((p: { kind: string }) => p.kind === "booking");
    expect(pays).toHaveLength(1);
    expect(pays[0]).toMatchObject({ amount: total, baseAmount: total, gst: 0 });
  });

  it("never lets one captured Razorpay payment ID confirm two different bookings", async () => {
    const { s, rz, c, book } = await world();
    const firstId = await book();
    const firstOrder = await s.call("POST", `/bookings/${firstId}/order`, c.token, {});
    const paymentId = "pay_shared_global_claim";
    rz.payments.set(paymentId, {
      order_id: firstOrder.body["orderId"] as string,
      amount: (firstOrder.body["amount"] as number) * 100,
      status: "captured",
    });
    const first = await s.call("POST", `/bookings/${firstId}/pay`, c.token, {
      method: "UPI",
      razorpay_order_id: firstOrder.body["orderId"],
      razorpay_payment_id: paymentId,
      razorpay_signature: signPayment(SECRET, firstOrder.body["orderId"] as string, paymentId),
    });
    expect(first.status).toBe(200);

    const secondId = await book();
    const secondOrder = await s.call("POST", `/bookings/${secondId}/order`, c.token, {});
    rz.payments.set(paymentId, {
      order_id: secondOrder.body["orderId"] as string,
      amount: (secondOrder.body["amount"] as number) * 100,
      status: "captured",
    });
    const second = await s.call("POST", `/bookings/${secondId}/pay`, c.token, {
      method: "UPI",
      razorpay_order_id: secondOrder.body["orderId"],
      razorpay_payment_id: paymentId,
      razorpay_signature: signPayment(SECRET, secondOrder.body["orderId"] as string, paymentId),
    });
    expect(second.status).toBe(409);
    const bookings = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"] as { id: string; status: string }[];
    expect(bookings.find((b) => b.id === firstId)?.status).toBe("Confirmed");
    expect(bookings.find((b) => b.id === secondId)?.status).toBe("Awaiting payment");
    const ledger = (await s.store.query("payments", { where: [["paymentId", "==", paymentId]], limit: 10 })) as PaymentDoc[];
    expect(ledger.filter((p) => p.kind === "booking")).toHaveLength(1);
  });

  it("refunds through the gateway on cancel; a failed refund stays pending and the sweep retries it once", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const total = (await s.call("POST", `/bookings/${id}/order`, c.token, {})).body["amount"] as number;
    rz.payments.set("pay_0002", { order_id: "order_1", amount: total * 100, status: "captured" });
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_0002", razorpay_signature: signPayment(SECRET, "order_1", "pay_0002") });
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


  it("keeps a pending provider refund pending until refund.processed, and ignores duplicate webhook delivery", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const total = (await s.call("POST", "/bookings/" + id + "/order", c.token, {})).body["amount"] as number;
    rz.payments.set("pay_refund_pending", { order_id: "order_1", amount: total * 100, status: "captured" });
    await s.call("POST", "/bookings/" + id + "/pay", c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_refund_pending", razorpay_signature: signPayment(SECRET, "order_1", "pay_refund_pending") });
    rz.setNextRefundStatus("pending");
    await s.call("POST", "/bookings/" + id + "/cancel", c.token, {});
    const refundOf = async () => (await s.call("GET", "/sync?since=0", c.token)).body["payments"].find((p: { kind: string }) => p.kind === "refund");
    const pending = await refundOf();
    expect(pending.status).toBe("Refund pending");
    expect(pending.gatewayRefundId).toBe("rfnd_1");
    const refundPosts = () => rz.calls.filter((call) => call.startsWith("POST /payments/") && call.endsWith("/refund"));
    expect(refundPosts()).toHaveLength(1);
    await s.core.sweep();
    expect(refundPosts()).toHaveLength(1);
    const raw = JSON.stringify({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_1", payment_id: "pay_refund_pending", status: "processed", notes: { ref: pending.id } } } } });
    const send = (eventId: string) => s.app.inject({ method: "POST", url: "/webhooks/razorpay", payload: raw, headers: { "content-type": "application/json", "x-razorpay-signature": signWebhook(HOOK, raw), "x-razorpay-event-id": eventId } });
    expect((await send("evt_refund_pending_done")).statusCode).toBe(200);
    expect((await send("evt_refund_pending_done")).statusCode).toBe(200);
    expect((await send("evt_refund_pending_duplicate")).statusCode).toBe(200);
    expect((await refundOf()).status).toBe("Refunded");
    expect(refundPosts()).toHaveLength(1);
  });

  it("polls Razorpay refund status during sweep and finalizes without a webhook", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const total = (await s.call("POST", "/bookings/" + id + "/order", c.token, {})).body["amount"] as number;
    rz.payments.set("pay_refund_poll", { order_id: "order_1", amount: total * 100, status: "captured" });
    await s.call("POST", "/bookings/" + id + "/pay", c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_refund_poll", razorpay_signature: signPayment(SECRET, "order_1", "pay_refund_poll") });
    rz.setNextRefundStatus("pending");
    await s.call("POST", "/bookings/" + id + "/cancel", c.token, {});
    const refundOf = async () => (await s.call("GET", "/sync?since=0", c.token)).body["payments"].find((p: { kind: string }) => p.kind === "refund");
    expect((await refundOf()).status).toBe("Refund pending");
    expect(rz.refunds).toHaveLength(1);

    // Provider status changes after the original request; deliberately do not deliver refund.processed.
    rz.refunds[0]!.status = "processed";
    await s.core.sweep();

    expect((await refundOf()).status).toBe("Refunded");
    expect((await refundOf()).gatewayRefundId).toBe("rfnd_1");
    expect(rz.refunds).toHaveLength(1); // polling must not submit a second refund
  });
  it("retries a failed provider refund with a fresh idempotency key and marks only the successful retry refunded", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const total = (await s.call("POST", "/bookings/" + id + "/order", c.token, {})).body["amount"] as number;
    rz.payments.set("pay_refund_failed", { order_id: "order_1", amount: total * 100, status: "captured" });
    await s.call("POST", "/bookings/" + id + "/pay", c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_refund_failed", razorpay_signature: signPayment(SECRET, "order_1", "pay_refund_failed") });
    rz.setNextRefundStatus("failed");
    await s.call("POST", "/bookings/" + id + "/cancel", c.token, {});
    const refundOf = async () => (await s.call("GET", "/sync?since=0", c.token)).body["payments"].find((p: { kind: string }) => p.kind === "refund");
    const failed = await refundOf();
    expect(failed.status).toBe("Refund pending");
    expect(failed.gatewayRefundId).toBe("rfnd_1");
    const raw = JSON.stringify({ event: "refund.failed", payload: { refund: { entity: { id: "rfnd_1", payment_id: "pay_refund_failed", status: "failed", notes: { ref: failed.id } } } } });
    expect((await s.app.inject({ method: "POST", url: "/webhooks/razorpay", payload: raw, headers: { "content-type": "application/json", "x-razorpay-signature": signWebhook(HOOK, raw), "x-razorpay-event-id": "evt_refund_failed" } })).statusCode).toBe(200);
    await s.core.sweep();
    expect((await refundOf()).status).toBe("Refunded");
    expect(rz.refunds).toHaveLength(2);
    expect(rz.refunds[0]!.key).not.toBe(rz.refunds[1]!.key);
  });

  it("cancels a paid booking an hour after the booked time if the worker never came, refunds everything and penalises the worker", async () => {
    const { s, rz, c, book } = await world();
    const pay = async (id: string, n: number) => {
      const total = (await s.call("POST", `/bookings/${id}/order`, c.token, {})).body["amount"] as number;
      rz.payments.set(`pay_ns${n}`, { order_id: `order_${n}`, amount: total * 100, status: "captured" });
      const r = await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: `order_${n}`, razorpay_payment_id: `pay_ns${n}`, razorpay_signature: signPayment(SECRET, `order_${n}`, `pay_ns${n}`) });
      expect(r.status).toBe(200);
      return total;
    };
    const id = await book();
    const total = await pay(id, 1);
    // before the deadline nothing happens
    await s.core.sweep();
    expect(((await s.call("GET", "/sync?since=0", c.token)).body["bookings"] as { id: string; status: string }[]).find((b) => b.id === id)?.status).toBe("Confirmed");

    // two days later: well past the booked time plus one hour
    s.clock.t += 2 * 86_400_000;
    await s.core.sweep();
    await s.core.sweep();
    const mine = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"] as { id: string; status: string; closedReason?: string }[];
    const done = mine.find((b) => b.id === id)!;
    expect(done.status).toBe("Cancelled");
    expect(done.closedReason).toBe("no-show");
    // the customer gets back everything: visit charge and platform charge
    expect(rz.refunds).toHaveLength(1);
    // the worker lost a customer, has a failed job and one strike
    const wk = ((await s.store.query("workers", { limit: 100 })) as unknown as { source: string; failedJobs: number; noShows: number; leadCredits: number; status: string }[]).find((w) => w.source === "user")!;
    expect(wk.failedJobs).toBe(1);
    expect(wk.noShows).toBe(1);
    expect(wk.leadCredits).toBe(19);
    expect(wk.status).toBe("Live");
  });

  it("also cancels legacy in-progress bookings when no visit code was verified", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const total = (await s.call("POST", `/bookings/${id}/order`, c.token, {})).body["amount"] as number;
    rz.payments.set("pay_ns_legacy", { order_id: "order_1", amount: total * 100, status: "captured" });
    await s.call("POST", `/bookings/${id}/pay`, c.token, {
      method: "UPI",
      razorpay_order_id: "order_1",
      razorpay_payment_id: "pay_ns_legacy",
      razorpay_signature: signPayment(SECRET, "order_1", "pay_ns_legacy"),
    });

    // Simulate the reported bad legacy state: in progress, but no visit code was verified
    // and the old record has no watchAt deadline for the normal sweep query.
    await s.store.update("bookings", id, { status: "In progress", visitedAt: "", watchAt: "" });
    s.clock.t += 2 * 86_400_000;
    await s.core.sweep();
    const booking = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((b: { id: string }) => b.id === id);
    expect(booking.status).toBe("Cancelled");
    expect(booking.closedReason).toBe("no-show");
    expect(rz.refunds).toHaveLength(1);
    const worker = ((await s.store.query("workers", { limit: 100 })) as unknown as { source: string; noShows: number; leadCredits: number }[]).find((w) => w.source === "user")!;
    expect(worker.noShows).toBe(1);
    expect(worker.leadCredits).toBe(19);
  });

  it("pauses a worker on the third missed booking", async () => {
    const { s, rz, c, book } = await world();
    const find = async () =>
      ((await s.store.query("workers", { limit: 100 })) as unknown as { id: string; source: string; noShows: number; status: string; reason: string }[]).find((w) => w.source === "user")!;
    // two earlier strikes, then one more
    await s.store.update("workers", (await find()).id, { noShows: 2 });
    s.core.workers.upsert((await s.store.get("workers", (await find()).id)) as never);
    const id = await book();
    const total = (await s.call("POST", `/bookings/${id}/order`, c.token, {})).body["amount"] as number;
    rz.payments.set("pay_ns9", { order_id: "order_1", amount: total * 100, status: "captured" });
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: "order_1", razorpay_payment_id: "pay_ns9", razorpay_signature: signPayment(SECRET, "order_1", "pay_ns9") });
    s.clock.t += 2 * 86_400_000;
    await s.core.sweep();
    await s.core.sweep();
    const wk = await find();
    expect(wk.noShows).toBe(3);
    expect(wk.status).toBe("Suspended");
    expect(wk.reason).toContain("Three missed bookings");
    // the worker is told in the app, not left to find out when bookings stop
    const workerUser = (await s.store.query<{ id: string; ownerId?: string }>("workers", { limit: 100 })).find((w) => w.id === wk.id) as unknown as { ownerId: string };
    const told = await s.store.query<{ id: string; userId: string; title: string }>("notifications", { where: [["userId", "==", workerUser.ownerId]], limit: 50 });
    expect(told.some((n) => n.title === "Your profile is paused")).toBe(true);
  });

  it("webhook: bad signature refused, a payment confirms a waiting booking, a replay is ignored, a late payment is refunded", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const total = (await s.call("POST", `/bookings/${id}/order`, c.token, {})).body["amount"] as number;
    const body = (event: string, pay: string, order: string, amount: number) =>
      JSON.stringify({ event, payload: { payment: { entity: { id: pay, order_id: order, amount, method: "upi", status: "captured" } } } });
    const send = (raw: string, eventId: string, sig = signWebhook(HOOK, raw)) =>
      s.app.inject({ method: "POST", url: "/webhooks/razorpay", payload: raw, headers: { "content-type": "application/json", "x-razorpay-signature": sig, "x-razorpay-event-id": eventId } });

    const raw = body("payment.captured", "pay_0003", "order_1", total * 100);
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
    expect(await bal()).toBe(VISIT);
    await s.call("POST", `/bookings/${id}/confirm`, c.token, {});
    expect(await bal()).toBe(VISIT); // never twice
  });

  // The worker has met the customer and tapped done: the booking waits for the customer for 3 hours.
  async function doneBooking() {
    const { s, w, c, book, wid } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    const id = await book();
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
    const code = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id).visitCode as string;
    const bal = async () => ((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number }).balance;
    // done is refused before the worker has met the customer
    expect((await s.call("POST", `/bookings/${id}/done`, w.token, {})).status).toBe(400);
    await s.call("POST", `/bookings/${id}/verify`, w.token, { code });
    const done = await s.call("POST", `/bookings/${id}/done`, w.token, {});
    expect(done.status).toBe(200);
    expect(done.body["booking"].status).toBe("Awaiting confirmation");
    expect(await bal()).toBe(0); // held until the customer confirms, or 3 hours pass
    return { s, w, c, id, wid, bal };
  }

  it("simple flow: the customer confirms, the visit charge is paid at once, and rating comes after", async () => {
    const { s, c, id, wid, bal } = await doneBooking();
    // a rating does not confirm the work and does not release anything
    const early = await s.call("POST", `/bookings/${id}/rate`, c.token, { rating: 5, feedback: "" });
    expect(early.status).toBe(400);
    expect(await bal()).toBe(0);
    const confirmed = await s.call("POST", `/bookings/${id}/confirm`, c.token, {});
    expect(confirmed.body["booking"].status).toBe("Completed");
    expect(await bal()).toBe(VISIT);
    const rated = await s.call("POST", `/bookings/${id}/rate`, c.token, { rating: 5, feedback: "" });
    expect(rated.status).toBe(200);
    expect(rated.body["booking"].rating).toBe(5);
    expect(await bal()).toBe(VISIT);
    const profile = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    expect(profile.jobsDone).toBe(1);
    expect(profile.reviews).toBeGreaterThanOrEqual(1);
    // a second rating changes nothing and pays nothing again
    await s.call("POST", `/bookings/${id}/rate`, c.token, { rating: 1, feedback: "" });
    expect(await bal()).toBe(VISIT);
  });

  it("3 hours after the work is done with no report, the visit charge goes to the worker by itself, rated or not", async () => {
    const { s, c, id, bal } = await doneBooking();
    s.clock.t += 2 * 3_600_000 + 59 * 60_000; // 2 h 59 min: still waiting
    await s.core.sweep();
    expect(await bal()).toBe(0);
    expect((await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id).status).toBe("Awaiting confirmation");
    s.clock.t += 2 * 60_000; // past 3 hours
    await s.core.sweep();
    expect(await bal()).toBe(VISIT);
    const mine = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
    expect(mine.status).toBe("Completed");
    expect(mine.rating).toBeFalsy(); // never rated, still paid
    // the customer can still rate later
    expect((await s.call("POST", `/bookings/${id}/rate`, c.token, { rating: 4, feedback: "" })).status).toBe(200);
  });

  it("a problem reported inside the 3 hours stops the automatic release", async () => {
    const { s, c, id, bal } = await doneBooking();
    s.clock.t += 2 * 3_600_000;
    const raised = await s.call("POST", `/bookings/${id}/issue`, c.token, { reason: "The work was not finished properly" });
    expect(raised.status).toBe(200);
    s.clock.t += 5 * 3_600_000;
    await s.core.sweep();
    expect(await bal()).toBe(0);
    expect((await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id).status).toBe("Disputed");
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
    expect(bal).toBe(VISIT);
    expect((await s.call("POST", `/bookings/${id}/reject-visit`, c.token, {})).status).toBe(400); // only once
    expect(((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number }).balance).toBe(VISIT);
  });
});

describe("withdrawals", () => {
  it("min amount, single payout fee, balance check, one debit per request id, admin pays or rejects", async () => {
    const { s, w, c, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    (await import("../src/config.js")).config.adminPasscode = "correct-horse-battery";
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
    // earn ₹400 from enough visits at the base visit charge
    for (let i = 0; i < 400 / VISIT; i += 1) {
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
    const wallet = async () => (await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number; minWithdrawal: number; fee: number; payouts: { status: string }[] };
    expect((await wallet()).balance).toBe(400);
    expect((await wallet()).minWithdrawal).toBe(300);
    const ask = (amount: number, id: string, upi = "worker@okbank") => s.call("POST", "/me/payouts", w.token, { id, amount, upi });
    expect((await ask(200, "po_below_min")).status).toBe(400); // under ₹300
    expect((await ask(500, "po_too_much")).status).toBe(400); // more than the wallet
    expect((await ask(300, "po_bad_upi", "not a upi")).status).toBe(400);
    const first = await ask(300, "po_first_1");
    expect(first.body).toMatchObject({ amount: 300, fee: 11.8, net: 288.2 });
    expect(first.body).not.toHaveProperty("gst");
    expect((await wallet()).balance).toBe(100);
    // the same request id again takes nothing more
    expect((await ask(300, "po_first_1")).status).toBe(200);
    expect((await wallet()).balance).toBe(100);
    // reject → money returns; paying twice is refused
    expect((await s.call("POST", "/admin/payouts/po_first_1/decide", adm, { decision: "reject", note: "" })).status).toBe(400);
    expect((await s.call("POST", "/admin/payouts/po_first_1/decide", adm, { decision: "reject", note: "UPI id was wrong" })).status).toBe(200);
    expect((await wallet()).balance).toBe(400); // rejection restores the full ₹300 requested amount
    expect((await s.call("POST", "/admin/payouts/po_first_1/decide", adm, { decision: "paid", note: "UTR123456" })).status).toBe(400);
    // Setting the admin-editable fee to zero sends the full requested amount.
    await s.core.saveSettings({ payoutFee: 0 }, "test");
    const freeFee = await ask(300, "po_second_1");
    expect(freeFee.body).toMatchObject({ amount: 300, fee: 0, net: 300 });
    expect((await s.call("POST", "/admin/payouts/po_second_1/decide", adm, { decision: "paid", note: "UTR987654" })).status).toBe(200);
    const w2 = await wallet();
    expect(w2.balance).toBe(100);
    expect(w2.payouts.map((p) => p.status).sort()).toEqual(["Paid", "Rejected"]);
    // two at once cannot overdraw
    await Promise.all([ask(300, "po_race_a1"), ask(300, "po_race_b1")].map((p) => p.catch(() => null)));
    expect((await wallet()).balance).toBeGreaterThanOrEqual(0);
  });
});

describe("a complaint after the work", () => {
  const cfg = config as unknown as { adminEmails: string[] };
  async function disputed() {
    cfg.adminEmails = ["boss@sab.in"];
    const { s, w, c, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    // a staff member who also has a normal account gets the alert
    const staffUser = (await s.call("POST", "/auth/firebase", null, { idToken: "dev:boss@sab.in:Boss Person" })).body["token"] as string;
    const adminToken = (await s.call("POST", "/auth/admin-google", null, { idToken: "dev:boss@sab.in:Boss Person" })).body["token"] as string;
    const id = await book();
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
    const view = async () => (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
    const code = (await view()).visitCode as string;
    await s.call("POST", `/bookings/${id}/verify`, w.token, { code });
    await s.call("POST", `/bookings/${id}/quote`, w.token, { amount: 300, days: 1, note: "" });
    await s.call("POST", `/bookings/${id}/quote/accept`, c.token, {});
    await s.call("POST", `/bookings/${id}/start`, w.token, { photoCount: 1 });
    await s.call("POST", `/bookings/${id}/done`, w.token, { finalAmount: 300, receivedAmount: 0, note: "done", photoCount: 1 });
    const raised = await s.call("POST", `/bookings/${id}/issue`, c.token, { reason: "The work was not finished properly" });
    expect(raised.body["booking"].status).toBe("Disputed");
    const wallet = async () => ((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number }).balance;
    return { s, c, id, view, adminToken, staffUser, wallet };
  }

  it("alerts the staff the moment a customer reports a problem", async () => {
    try {
      const { s, staffUser } = await disputed();
      const mine = (await s.call("GET", "/sync?since=0", staffUser)).body["notifications"] as { title: string; to: string }[];
      expect(mine.some((n) => n.title === "Complaint to review" && n.to === "/admin/disputes")).toBe(true);
    } finally {
      cfg.adminEmails = [];
    }
  });

  it("lets the team refund the platform charge and still pay the worker the visit charge", async () => {
    try {
      const { s, c, id, view, adminToken, wallet } = await disputed();
      const b = await view();
      const resolve = (body: object) => s.call("POST", `/admin/bookings/${id}/resolve`, adminToken, body);
      // guard rails
      expect((await resolve({ outcome: "split", refund: 0, worker: 150, note: "too much for the worker" })).status).toBe(400);
      expect((await resolve({ outcome: "split", refund: b.total, worker: 100, note: "more than was paid" })).status).toBe(400);
      expect((await resolve({ outcome: "split", refund: 10, worker: 10, note: "" })).status).toBe(400);
      expect(await wallet()).toBe(0);
      const done = await resolve({ outcome: "split", refund: b.fee, worker: VISIT, note: "Work was late, visit still done" });
      expect(done.status).toBe(200);
      expect(done.body["booking"].status).toBe("Completed");
      expect(await wallet()).toBe(VISIT);
      const refunds = ((await s.call("GET", "/sync?since=0", c.token)).body["payments"] as { kind: string; amount: number }[]).filter((p) => p.kind === "refund");
      expect(refunds.map((p) => p.amount)).toEqual([b.fee]);
      // deciding twice is refused
      expect((await resolve({ outcome: "split", refund: 0, worker: 10, note: "again please" })).status).toBe(400);
    } finally {
      cfg.adminEmails = [];
    }
  });

  it("a full refund gives the customer everything and the worker nothing", async () => {
    try {
      const { s, c, id, view, adminToken, wallet } = await disputed();
      const total = (await view()).total as number;
      const r = await s.call("POST", `/admin/bookings/${id}/resolve`, adminToken, { outcome: "refund", note: "Not done" });
      expect(r.body["booking"].status).toBe("Cancelled");
      expect(await wallet()).toBe(0);
      const refunds = ((await s.call("GET", "/sync?since=0", c.token)).body["payments"] as { kind: string; amount: number }[]).filter((p) => p.kind === "refund");
      expect(refunds.map((p) => p.amount)).toEqual([total]);
    } finally {
      cfg.adminEmails = [];
    }
  });
});

describe("paying for a recharge, Pro and a job post with Razorpay", () => {
  const jobBody = (id: string, planId: string) => ({
    id, title: "Counter staff", category: "Food & restaurants", description: "Help at the counter.", skills: ["Billing"],
    city: "Nagpur", area: "Dharampeth", planId,
    job: { address: "Shop 4, Laxmi Nagar, Nagpur", mapsUrl: "", hrName: "Meera", hrPhone: "9876501234", shift: "Evening", vacancies: 2, perks: [], experience: "Any", interviewDays: "Mon-Sat", interviewTime: "11 AM", bring: ["Aadhaar"], jobType: "Part-time", salary: "₹8,000 / month" },
  });
  const proofOf = (rz: ReturnType<typeof fakeRazorpay>, orderId: string, amount: number, paymentId: string, status = "captured") => {
    rz.payments.set(paymentId, { order_id: orderId, amount: amount * 100, status });
    return { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signPayment(SECRET, orderId, paymentId) };
  };

  it("never gives a recharge or Pro for free once Razorpay is on", async () => {
    const { s, w } = await world();
    expect((await s.call("POST", "/me/worker/lead-pack", w.token, {})).status).toBe(402);
    expect((await s.call("POST", "/me/worker/pro", w.token, { days: 7 })).status).toBe(402);
    const me = (await s.call("GET", "/sync?since=0", w.token)).body["worker"];
    expect(me.leadCredits).toBe(20);
    expect(me.proUntil).toBeFalsy();
  });

  it("adds customers only after the payment is real, once, for exactly the amount, and only for the buyer", async () => {
    const { s, rz, w } = await world();
    const order = await s.call("POST", "/payments/order", w.token, { kind: "lead-pack" });
    expect(order.body["mode"]).toBe("razorpay");
    const amount = order.body["amount"] as number;
    const orderId = order.body["orderId"] as string;
    const credits = async () => (await s.call("GET", "/sync?since=0", w.token)).body["worker"].leadCredits as number;
    const before = await credits();

    const forged = { razorpay_order_id: orderId, razorpay_payment_id: "pay_f", razorpay_signature: "deadbeef" };
    expect((await s.call("POST", "/me/worker/lead-pack", w.token, forged)).status).toBe(400);
    expect((await s.call("POST", "/me/worker/lead-pack", w.token, proofOf(rz, orderId, amount, "pay_auth", "authorized"))).status).toBe(402);
    expect((await s.call("POST", "/me/worker/lead-pack", w.token, proofOf(rz, orderId, amount - 10, "pay_low"))).status).toBe(402);
    const stranger = await s.login("9500000099");
    // someone who is not a worker is refused, and so would a worker who did not make this order
    expect([400, 404]).toContain((await s.call("POST", "/me/worker/lead-pack", stranger.token, proofOf(rz, orderId, amount, "pay_steal"))).status);
    expect(await credits()).toBe(before);

    const good = proofOf(rz, orderId, amount, "pay_good");
    expect((await s.call("POST", "/me/worker/lead-pack", w.token, good)).status).toBe(200);
    const after = await credits();
    expect(after).toBeGreaterThan(before);
    // the same answer again changes nothing, and the order cannot pay for a second pack
    expect((await s.call("POST", "/me/worker/lead-pack", w.token, good)).status).toBe(200);
    expect(await credits()).toBe(after);
    expect((await s.call("POST", "/me/worker/lead-pack", w.token, proofOf(rz, orderId, amount, "pay_second"))).status).toBe(400);
    expect(await credits()).toBe(after);
    const pays = (await s.call("GET", "/sync?since=0", w.token)).body["payments"] as { kind: string; paymentId: string; amount: number }[];
    expect(pays.filter((p) => p.kind === "lead-pack")).toEqual([expect.objectContaining({ paymentId: "pay_good", amount })]);
  });

  it("the Razorpay order carries the payer's name, number, email and a plain description", async () => {
    const { s, rz, w } = await world();
    const order = await s.call("POST", "/payments/order", w.token, { kind: "worker-plan", planId: "karigar" });
    expect(order.status).toBe(200);
    expect(order.body["description"]).toMatch(/Pro plan/i);
    const sent = rz.orderBodies[rz.orderBodies.length - 1]!;
    expect(sent.receipt.length).toBeLessThanOrEqual(40);
    expect(sent.notes["description"]).toMatch(/Pro plan/i);
    expect(sent.notes["customer_email"]).toMatch(/@/);
    expect(sent.notes["user_id"]).toBeTruthy();
    expect(Object.keys(sent.notes).length).toBeLessThanOrEqual(15);
    for (const v of Object.values(sent.notes)) expect(v.length).toBeLessThanOrEqual(256);
  });

  it("a paid worker plan is switched on from the browser callback, once", async () => {
    const { s, rz, w } = await world();
    const me = async () => (await s.call("GET", "/sync?since=0", w.token)).body["worker"] as { plan?: string; planLeft?: number; leadCredits: number };
    const before = await me();
    const order = await s.call("POST", "/payments/order", w.token, { kind: "worker-plan", planId: "karigar" });
    expect(order.status).toBe(200);
    expect(order.body["mode"]).toBe("razorpay");
    const proof = proofOf(rz, order.body["orderId"], order.body["amount"], "pay_plan_k");
    const bought = await s.call("POST", "/me/worker/plan", w.token, { planId: "karigar", method: "UPI", ...proof });
    expect(bought.status).toBe(200);
    const after = await me();
    expect(after.plan).toBe("karigar");
    expect(after.planLeft).toBeGreaterThan(0);
    expect(after.leadCredits).toBeGreaterThan(before.leadCredits);
    // the same proof again changes nothing
    expect((await s.call("POST", "/me/worker/plan", w.token, { planId: "karigar", method: "UPI", ...proof })).status).toBe(200);
    expect((await me()).planLeft).toBe(after.planLeft);
  });

  it("an order made for Pro 7 days cannot pay for Pro 30 days", async () => {
    const { s, rz, w } = await world();
    const week = await s.call("POST", "/payments/order", w.token, { kind: "worker-pro", days: 7 });
    expect(week.status).toBe(200);
    const proof = proofOf(rz, week.body["orderId"], week.body["amount"], "pay_week");
    expect((await s.call("POST", "/me/worker/pro", w.token, { days: 30, ...proof })).status).toBe(400);
  });

  it("publishes a paid job post only after the payment is verified", async () => {
    const { s, rz, c } = await world();
    const plan = (await s.call("GET", "/settings", null)).body["settings"].jobPlans.find((p: { id: string }) => p.id === "basic");
    expect(plan).toBeTruthy();
    // the very first listing has a launch discount; take the order the server prices for this person
    const order = await s.call("POST", "/payments/order", c.token, { kind: "job-listing", planId: "basic" });
    expect(order.status).toBe(200);
    if (order.body["free"]) return; // a free first post needs no payment at all
    expect((await s.call("POST", "/listings/job", c.token, jobBody("job_pay_a", "basic"))).status).toBe(402);
    expect((await s.call("GET", "/jobs", null)).body["listings"]).toHaveLength(0);
    const proof = proofOf(rz, order.body["orderId"], order.body["amount"], "pay_job");
    const made = await s.call("POST", "/listings/job", c.token, { ...jobBody("job_pay_a", "basic"), ...proof });
    expect(made.status).toBe(200);
    expect(made.body["listing"].status).toBe("Live");
    const pays = (await s.call("GET", "/sync?since=0", c.token)).body["payments"] as { kind: string; paymentId: string }[];
    expect(pays.filter((p) => p.kind === "job-listing").map((p) => p.paymentId)).toEqual(["pay_job"]);
  });
});

describe("the exact pin and booking for someone else", () => {
  async function ready() {
    const { s, w, c, wid } = await world();
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const time = slotsFor(wk, date, new Date(s.clock.t))[0];
    const body = (over: object = {}) => ({
      workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "Flat 4, Sai Apartments, Dharampeth", lat: 21.1458, lng: 79.0882,
      date, time, estimate: 300, kind: "visit", ...over,
    });
    return { s, w, c, body };
  }
  const mine = async (s: Awaited<ReturnType<typeof ready>>["s"], token: string, id: string) =>
    (await s.call("GET", "/sync?since=0", token)).body["bookings"].find((x: { id: string }) => x.id === id);

  it("cannot be booked without a pin, or with a pin outside India", async () => {
    const { s, c, body } = await ready();
    const { lat: _a, lng: _b, ...noPin } = body();
    expect((await s.call("POST", "/bookings", c.token, noPin)).status).toBe(400);
    expect((await s.call("POST", "/bookings", c.token, body({ lat: 0, lng: 0 }))).status).toBe(400);
    expect((await s.call("POST", "/bookings", c.token, body({ lat: 51.5, lng: -0.12 }))).status).toBe(400);
    expect((await s.call("POST", "/bookings", c.token, body())).status).toBe(200);
  });

  it("keeps the pin, makes the map link itself, and shows the worker the spot only after payment", async () => {
    const { s, w, c, body } = await ready();
    const made = await s.call("POST", "/bookings", c.token, body({ id: "bk_pin_1", mapsUrl: "https://evil.example/phish" }));
    const id = made.body["bookings"][0].id as string;
    const cust = await mine(s, c.token, id);
    expect(cust.lat).toBeCloseTo(21.1458, 4);
    expect(cust.mapsUrl).toBe("https://www.google.com/maps/search/?api=1&query=21.1458,79.0882");
    // the worker has not been paid yet: no address, no pin, no phone
    const before = await mine(s, w.token, id);
    expect(before.address).toBe("");
    expect(before.lat).toBeUndefined();
    expect(before.customerPhone).toBe("");
    await s.call("POST", `/bookings/${id}/accept`, w.token, {});
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" })).status).toBe(200);
    const after = await mine(s, w.token, id);
    expect(after.address).toBe("Flat 4, Sai Apartments, Dharampeth");
    expect(after.lat).toBeCloseTo(21.1458, 4);
    expect(after.lng).toBeCloseTo(79.0882, 4);
    expect(after.mapsUrl).toContain("query=21.1458,79.0882");
    expect(after.contactName).toBeUndefined(); // booked for themselves
  });

  it("sends the worker to the other person: their name, number and the pinned address, after payment", async () => {
    const { s, w, c, body } = await ready();
    expect((await s.call("POST", "/bookings", c.token, body({ forName: "Mother", forPhone: "12345" }))).status).toBe(400);
    expect((await s.call("POST", "/bookings", c.token, body({ forPhone: "9811122233" }))).status).toBe(400);
    const made = await s.call("POST", "/bookings", c.token, body({ id: "bk_other_1", address: "Plot 9, Ramdaspeth", lat: 21.139, lng: 79.077, forName: "Sunita Devi", forPhone: "98111 22233" }));
    expect(made.status).toBe(200);
    const id = made.body["bookings"][0].id as string;
    const cust = await mine(s, c.token, id);
    expect(cust).toMatchObject({ contactName: "Sunita Devi", contactPhone: "9811122233", address: "Plot 9, Ramdaspeth" });
    const early = await mine(s, w.token, id);
    expect(early.contactPhone).toBeUndefined();
    expect(early.contactName).toBeUndefined();
    expect(early.address).toBe("");
    await s.call("POST", `/bookings/${id}/accept`, w.token, {});
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" })).status).toBe(200);
    const after = await mine(s, w.token, id);
    expect(after).toMatchObject({ contactName: "Sunita Devi", contactPhone: "9811122233", address: "Plot 9, Ramdaspeth" });
    expect(after.lat).toBeCloseTo(21.139, 3);
    expect(after.customerPhone).toBe(""); // the customer's own number is not given to the worker
  });
});

describe("sending a withdrawal to the worker's UPI through RazorpayX", () => {
  /** A stand-in for RazorpayX: remembers what it was asked and answers with the status we choose. */
  function fakeX() {
    const calls: { path: string; body: Record<string, unknown>; idem: string }[] = [];
    const state = { payoutStatus: "processing", failNext: false, failReason: null as string | null };
    const http = async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
      const path = url.replace("https://api.razorpay.com/v1", "");
      const body = init.body ? (JSON.parse(init.body) as Record<string, unknown>) : {};
      calls.push({ path, body, idem: init.headers["X-Payout-Idempotency"] ?? "" });
      const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data });
      if (state.failNext) {
        state.failNext = false;
        return { ok: false, status: 400, json: async () => ({ error: { description: "Insufficient balance in the RazorpayX account" } }) };
      }
      if (path === "/contacts") return ok({ id: "cont_1" });
      if (path === "/fund_accounts") return ok({ id: "fa_1" });
      if (init.method === "GET" && path.startsWith("/payouts/"))
        return ok({ id: "pout_1", status: state.payoutStatus, utr: state.payoutStatus === "processed" ? "UTR555" : null, failure_reason: state.failReason });
      if (path === "/payouts") return ok({ id: "pout_1", status: state.payoutStatus, utr: state.payoutStatus === "processed" ? "UTR555" : null });
      return { ok: false, status: 404, json: async () => ({}) };
    };
    return { http, calls, state };
  }

  async function ready() {
    const { s, w } = await world();
    const x = fakeX();
    const { RazorpayGateway: Rzp } = await import("../src/gateway.js");
    s.core.gateway = new Rzp(KEY, SECRET, HOOK, x.http, "2323230000000000");
    (await import("../src/config.js")).config.adminPasscode = "correct-horse-battery";
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
    await s.core.store.update("users", w.id, { wallet: 900 });
    s.core.dropUser(w.id);
    const ask = (id: string) => s.call("POST", "/me/payouts", w.token, { id, amount: 300, upi: "worker@okbank" });
    const mine = async () => ((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number; payouts: { id: string; status: string; note: string }[] });
    const hook = (event: string, ref: string, status: string, eventId: string, extra: object = {}) => {
      const raw = JSON.stringify({ event, payload: { payout: { entity: { id: "pout_1", reference_id: ref, status, ...extra } } } });
      return s.app.inject({ method: "POST", url: "/webhooks/razorpay", payload: raw, headers: { "content-type": "application/json", "x-razorpay-signature": signWebhook(HOOK, raw), "x-razorpay-event-id": eventId } });
    };
    return { s, w, x, adm, ask, mine, hook };
  }

  it("sends the net amount once, waits for the bank, and marks it paid only when RazorpayX says so", async () => {
    const { s, x, adm, ask, mine, hook } = await ready();
    await ask("po_x_000001");
    const sent = await s.call("POST", "/admin/payouts/po_x_000001/send", adm, {});
    expect(sent.status).toBe(200);
    expect(x.calls.map((c) => c.path)).toEqual(["/contacts", "/fund_accounts", "/payouts"]);
    const pay = x.calls.find((c) => c.path === "/payouts")!;
    expect(pay.body).toMatchObject({ amount: 28820, currency: "INR", mode: "UPI", account_number: "2323230000000000", reference_id: "po_x_000001" });
    expect(pay.idem).toBe("po_x_000001");
    expect(x.calls.find((c) => c.path === "/fund_accounts")!.body).toMatchObject({ account_type: "vpa", vpa: { address: "worker@okbank" } });
    expect((await mine()).payouts[0]!.status).toBe("Processing");
    // pressing send again must not pay twice
    expect((await s.call("POST", "/admin/payouts/po_x_000001/send", adm, {})).status).toBe(400);
    expect(x.calls.filter((c) => c.path === "/payouts")).toHaveLength(1);
    // the bank confirms
    expect((await hook("payout.processed", "po_x_000001", "processed", "evt_p1", { utr: "UTR777" })).statusCode).toBe(200);
    const after = await mine();
    expect(after.payouts[0]).toMatchObject({ status: "Paid" });
    expect(after.payouts[0]!.note).toContain("UTR777");
    // a repeated or late webhook changes nothing
    await hook("payout.reversed", "po_x_000001", "reversed", "evt_p2");
    expect((await mine()).payouts[0]!.status).toBe("Paid");
    const notes = (await s.call("GET", "/sync?since=0", (await s.login("9500000001")).token)).body["notifications"] as { title: string }[];
    expect(notes.some((n) => n.title.includes("sent to your UPI"))).toBe(true);
  });

  it("pays legacy pending withdrawals using their stored net even when the current fee changes", async () => {
    const { s, w, x, adm } = await ready();
    await s.core.saveSettings({ payoutFee: 0 }, "test");
    const legacy = {
      id: "po_legacy_0001", userId: w.id, workerName: "Legacy Worker", amount: 300,
      fee: 10, gst: 1.8, net: 288.2, upi: "worker@okbank", status: "Requested" as const,
      requestedAt: "2026-01-01T00:00:00.000Z", decidedAt: "", decidedBy: "", note: "",
    };
    await s.core.store.set("payouts", legacy);
    const mine = (await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as {
      payouts: { id: string; fee: number; net: number }[];
    };
    expect(mine.payouts[0]).toMatchObject({ id: legacy.id, fee: 11.8, net: 288.2 });
    const sent = await s.call("POST", "/admin/payouts/po_legacy_0001/send", adm, {});
    expect(sent.status).toBe(200);
    const payout = x.calls.find((c) => c.path === "/payouts")!;
    expect(payout.body).toMatchObject({ amount: 28820, reference_id: legacy.id });
    const stored = await s.core.store.get<typeof legacy>("payouts", legacy.id);
    expect(stored).toMatchObject({ fee: 10, gst: 1.8, net: 288.2 });
  });

  it("puts a failed send back for another try, and the wallet stays deducted until staff decide", async () => {
    const { s, w, x, adm, ask, mine, hook } = await ready();
    await ask("po_x_000002");
    const before = (await mine()).balance;
    x.state.failNext = true;
    const failed = await s.call("POST", "/admin/payouts/po_x_000002/send", adm, {});
    expect(failed.status).toBe(502);
    const row = (await mine()).payouts[0]!;
    expect(row.status).toBe("Requested");
    expect(row.note).toContain("Insufficient balance");
    expect((await mine()).balance).toBe(before);
    // try again: RazorpayX accepts, the bank later bounces it
    expect((await s.call("POST", "/admin/payouts/po_x_000002/send", adm, {})).status).toBe(200);
    const adminPerson = await s.login("9500000003");
    const adminEmail = "u9500000003@test.in";
    config.adminEmails.push(adminEmail);
    await hook("payout.reversed", "po_x_000002", "reversed", "evt_p3", { failure_reason: "Beneficiary bank down" });
    expect((await mine()).payouts[0]!.status).toBe("Requested");
    expect((await mine()).balance).toBe(before);
    const workerNotices = await s.store.query<{ id: string; title: string; text: string }>("notifications", { where: [["userId", "==", w.id]], limit: 50 });
    expect(workerNotices.some((n) => n.text === "Your payout failed, the team is checking it. Your money is safe.")).toBe(true);
    const adminNotices = await s.store.query<{ id: string; title: string; text: string }>("notifications", { where: [["userId", "==", adminPerson.id]], limit: 50 });
    expect(adminNotices.some((n) => n.title === "RazorpayX payout failed" && n.text.includes("Beneficiary bank down"))).toBe(true);
    config.adminEmails.splice(config.adminEmails.indexOf(adminEmail), 1);
    // staff can still pay it by hand
    expect((await s.call("POST", "/admin/payouts/po_x_000002/decide", adm, { decision: "paid", note: "UTR999111" })).status).toBe(200);
    expect((await mine()).payouts[0]!.status).toBe("Paid");
  });

  it("sends a small withdrawal by itself when the UPI ID has been paid before, and leaves a new UPI ID for staff", async () => {
    const { s, w, x, adm, mine, hook } = await ready();
    const ask = (id: string, upi: string, amount = 300) => s.call("POST", "/me/payouts", w.token, { id, amount, upi });
    // a first withdrawal to a UPI ID nobody has been paid on is never automatic
    const first = await ask("po_auto_0001", "worker@okbank");
    expect(first.body["auto"]).toBe(false);
    expect(x.calls.filter((c) => c.path === "/payouts")).toHaveLength(0);
    expect((await mine()).payouts[0]!.status).toBe("Requested");
    // staff send it, the bank confirms: now this UPI ID has been paid before
    await s.call("POST", "/admin/payouts/po_auto_0001/send", adm, {});
    await hook("payout.processed", "po_auto_0001", "processed", "evt_a1", { utr: "UTR1" });
    expect((await mine()).payouts[0]!.status).toBe("Paid");
    // the next small withdrawal to the same UPI ID goes out without anyone pressing anything
    x.calls.length = 0;
    const second = await ask("po_auto_0002", "worker@okbank");
    expect(second.status).toBe(200);
    expect(second.body["auto"]).toBe(true);
    expect(x.calls.map((c) => c.path)).toEqual(["/contacts", "/fund_accounts", "/payouts"]);
    expect(x.calls.find((c) => c.path === "/payouts")!.idem).toBe("po_auto_0002");
    expect((await mine()).payouts.find((p) => p.id === "po_auto_0002")!.status).toBe("Processing");
    // a different UPI ID, even for a small amount, waits for staff
    const other = await ask("po_auto_0003", "someone.else@okbank");
    expect(other.body["auto"]).toBe(false);
    expect(x.calls.filter((c) => c.path === "/payouts")).toHaveLength(1);
    // so does an amount above the limit, even to the trusted UPI ID
    await s.core.store.update("users", w.id, { wallet: 9000 });
    s.core.dropUser(w.id);
    const big = await ask("po_auto_0004", "worker@okbank", 2500);
    expect(big.body["auto"]).toBe(false);
    expect(x.calls.filter((c) => c.path === "/payouts")).toHaveLength(1);
    // and with the limit set to 0 nothing is automatic
    await s.core.saveSettings({ autoPayoutMax: 0 }, "test");
    expect((await ask("po_auto_0005", "worker@okbank")).body["auto"]).toBe(false);
  });

  it("if the automatic send fails, the withdrawal waits for staff and the worker is told", async () => {
    const { s, w, x, adm, mine, hook } = await ready();
    await s.call("POST", "/me/payouts", w.token, { id: "po_auto_0011", amount: 300, upi: "worker@okbank" });
    await s.call("POST", "/admin/payouts/po_auto_0011/send", adm, {});
    await hook("payout.processed", "po_auto_0011", "processed", "evt_a11", { utr: "UTR2" });
    x.state.failNext = true;
    const r = await s.call("POST", "/me/payouts", w.token, { id: "po_auto_0012", amount: 300, upi: "worker@okbank" });
    expect(r.status).toBe(200);
    expect(r.body["auto"]).toBe(false);
    const row = (await mine()).payouts.find((p) => p.id === "po_auto_0012")!;
    expect(row.status).toBe("Requested");
    expect(row.note).toContain("Insufficient balance");
    const notes = (await s.call("GET", "/sync?since=0", w.token)).body["notifications"] as { title: string }[];
    expect(notes.some((n) => n.title.includes("being checked"))).toBe(true);
    // staff can still send it afterwards
    expect((await s.call("POST", "/admin/payouts/po_auto_0012/send", adm, {})).status).toBe(200);
  });

  it("if the webhook never comes, the server asks RazorpayX after 5 minutes and finishes the withdrawal itself", async () => {
    const { s, x, adm, ask, mine } = await ready();
    await ask("po_rec_000001");
    await s.call("POST", "/admin/payouts/po_rec_000001/send", adm, {});
    const sweeps = async () => { for (let i = 0; i < 6; i += 1) await s.core.sweep(); };
    // too early: still waiting, and RazorpayX is not asked yet
    await sweeps();
    expect((await mine()).payouts[0]!.status).toBe("Processing");
    expect(x.calls.filter((c) => c.path.startsWith("/payouts/"))).toHaveLength(0);
    // 6 minutes later RazorpayX still says "processing": nothing changes
    s.clock.t += 6 * 60_000;
    await sweeps();
    expect((await mine()).payouts[0]!.status).toBe("Processing");
    // the bank has paid, but we never got the webhook: the check finds out
    x.state.payoutStatus = "processed";
    await sweeps();
    const row = (await mine()).payouts[0]!;
    expect(row.status).toBe("Paid");
    expect(row.note).toContain("UTR555");
  });

  it("the same check puts a bounced withdrawal back for staff when the webhook is missing", async () => {
    const { s, x, adm, ask, mine } = await ready();
    await ask("po_rec_000002");
    await s.call("POST", "/admin/payouts/po_rec_000002/send", adm, {});
    s.clock.t += 6 * 60_000;
    x.state.payoutStatus = "reversed";
    x.state.failReason = "Beneficiary bank down";
    for (let i = 0; i < 6; i += 1) await s.core.sweep();
    const row = (await mine()).payouts[0]!;
    expect(row.status).toBe("Requested");
    expect(row.note).toContain("Beneficiary bank down");
  });

  it("refuses to send when RazorpayX is not connected", async () => {
    const { s, w } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    (await import("../src/config.js")).config.adminPasscode = "correct-horse-battery";
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
    await s.core.store.update("users", w.id, { wallet: 900 });
    s.core.dropUser(w.id);
    await s.call("POST", "/me/payouts", w.token, { id: "po_x_000003", amount: 300, upi: "worker@okbank" });
    expect((await s.call("POST", "/admin/payouts/po_x_000003/send", adm, {})).status).toBe(400);
  });
});

describe("a payment and a refund must never both happen for the same money", () => {
  async function setupPay() {
    const { s, rz, w, c, book } = await world();
    const id = await book();
    const order = await s.call("POST", `/bookings/${id}/order`, c.token, {});
    const total = order.body["amount"] as number;
    const orderId = order.body["orderId"] as string;
    const capture = (pay: string, amount = total) => rz.payments.set(pay, { order_id: orderId, amount: amount * 100, status: "captured" });
    const clientPay = (pay: string) =>
      s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI", razorpay_order_id: orderId, razorpay_payment_id: pay, razorpay_signature: signPayment(SECRET, orderId, pay) });
    const hook = (event: string, pay: string, eventId: string, amount = total) => {
      const raw = JSON.stringify({ event, payload: { payment: { entity: { id: pay, order_id: orderId, amount: amount * 100, method: "upi", status: "captured" } } } });
      return s.app.inject({ method: "POST", url: "/webhooks/razorpay", payload: raw, headers: { "content-type": "application/json", "x-razorpay-signature": signWebhook(HOOK, raw), "x-razorpay-event-id": eventId } });
    };
    const view = async () => (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
    const docs = async (kind: string) => ((await s.call("GET", "/sync?since=0", c.token)).body["payments"] as { kind: string }[]).filter((p) => p.kind === kind);
    return { s, rz, w, c, id, total, orderId, capture, clientPay, hook, view, docs };
  }

  it("the browser and Razorpay's webhook arriving at the same moment confirm once and refund nothing", async () => {
    for (const first of ["client", "hook"] as const) {
      const t = await setupPay();
      t.capture("pay_race");
      const run = first === "client" ? [t.clientPay("pay_race"), t.hook("payment.captured", "pay_race", `evt_a_${first}`)] : [t.hook("payment.captured", "pay_race", `evt_a_${first}`), t.clientPay("pay_race")];
      const [r1, r2] = await Promise.all(run);
      const code = (r: unknown) => (r as { status?: number; statusCode?: number }).status ?? (r as { statusCode: number }).statusCode;
      expect([code(r1), code(r2)]).toEqual([200, 200]);
      expect((await t.view()).status).toBe("Confirmed");
      expect(t.rz.refunds).toHaveLength(0);
      expect(await t.docs("refund")).toHaveLength(0);
      expect(await t.docs("booking")).toHaveLength(1);
    }
  });

  it("a late webhook for a booking that has already moved on is not a stray payment", async () => {
    const t = await setupPay();
    t.capture("pay_late");
    expect((await t.clientPay("pay_late")).status).toBe(200);
    const code = (await t.view()).visitCode as string;
    await t.s.call("POST", `/bookings/${t.id}/verify`, t.w.token, { code });
    await t.s.call("POST", `/bookings/${t.id}/quote`, t.w.token, { amount: 300, days: 1, note: "" });
    await t.s.call("POST", `/bookings/${t.id}/quote/accept`, t.c.token, {});
    await t.s.call("POST", `/bookings/${t.id}/start`, t.w.token, { photoCount: 1 });
    expect((await t.view()).status).not.toBe("Confirmed");
    const r = await t.hook("payment.captured", "pay_late", "evt_late_1");
    expect(JSON.parse(r.body).note).toBe("already confirmed");
    const r2 = await t.hook("order.paid", "pay_late", "evt_late_2");
    expect(JSON.parse(r2.body).note).toBe("already confirmed");
    expect(t.rz.refunds).toHaveLength(0);
    expect(await t.docs("refund")).toHaveLength(0);
  });

  it("the customer never sees an error for a payment the webhook already confirmed", async () => {
    const t = await setupPay();
    t.capture("pay_hook_first");
    expect((await t.hook("payment.captured", "pay_hook_first", "evt_h1")).statusCode).toBe(200);
    const code = (await t.view()).visitCode as string;
    await t.s.call("POST", `/bookings/${t.id}/verify`, t.w.token, { code });
    await t.s.call("POST", `/bookings/${t.id}/quote`, t.w.token, { amount: 300, days: 1, note: "" });
    await t.s.call("POST", `/bookings/${t.id}/quote/accept`, t.c.token, {});
    await t.s.call("POST", `/bookings/${t.id}/start`, t.w.token, { photoCount: 1 });
    const again = await t.clientPay("pay_hook_first");
    expect(again.status).toBe(200);
    expect(again.body["booking"].txn).toBe("pay_hook_first");
  });

  it("two webhook events for the same stray payment refund it once", async () => {
    const t = await setupPay();
    t.capture("pay_stray");
    t.s.clock.t += 3 * 86_400_000;
    await t.s.core.sweep(); // the payment window passed before the money arrived
    await t.hook("payment.captured", "pay_stray", "evt_s1");
    await t.hook("order.paid", "pay_stray", "evt_s2");
    expect(t.rz.refunds.filter((r) => r.payment === "pay_stray")).toHaveLength(1);
    expect(await t.docs("refund")).toHaveLength(1);
  });

  it("money that arrives a minute after the payment window, while the payment window was open, still confirms the booking", async () => {
    const t = await setupPay();
    const mins = (await t.s.core.settings()).payWindowMins;
    t.capture("pay_grace");
    t.s.clock.t += (mins + 1) * 60_000; // the customer was still inside the bank's page
    const r = await t.clientPay("pay_grace");
    expect(r.status).toBe(200);
    expect((await t.view()).status).toBe("Confirmed");
    expect(t.rz.refunds).toHaveLength(0);
  });

  it("money that arrives long after is refunded at once and the customer is told plainly", async () => {
    const t = await setupPay();
    const mins = (await t.s.core.settings()).payWindowMins;
    t.capture("pay_toolate");
    t.s.clock.t += (mins + 30) * 60_000;
    const r = await t.clientPay("pay_toolate");
    expect(r.status).toBe(409);
    expect(String(r.body["error"] ?? r.body["message"])).toMatch(/refund/i);
    expect(t.rz.refunds.filter((x) => x.payment === "pay_toolate")).toHaveLength(1);
    expect((await t.view()).status).not.toBe("Confirmed");
  });
});

describe("work that goes wrong is counted against the worker's record", () => {
  it("neither an unanswered request nor a customer who never pays counts against the worker", async () => {
    const { s, wid, c, book } = await world();
    const failed = async () => (await s.core.store.get<{ id: string; failedJobs?: number }>("workers", wid))?.failedJobs ?? 0;
    // the customer never pays: not the worker's fault
    await book();
    s.clock.t += 3 * 86_400_000;
    await s.core.sweep();
    expect(await failed()).toBe(0);
    // a request the worker never answers
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const time = slotsFor(wk, date, new Date(s.clock.t))[0];
    const made = await s.call("POST", "/bookings", c.token, {
      workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882, date, time, estimate: 300, kind: "visit",
    });
    expect(made.status).toBe(200);
    s.clock.t += 3 * 86_400_000;
    await s.core.sweep();
    // the request expired and the customer is refunded, but the worker may simply not have wanted it
    expect(await failed()).toBe(0);
  });

  it("a complaint decided for the customer counts, a complaint decided for the worker does not", async () => {
    cfgAdmin();
    const { s, wid, w, c, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
    const complain = async () => {
      const id = await book();
      await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
      const code = ((await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id) as { visitCode: string }).visitCode;
      await s.call("POST", `/bookings/${id}/verify`, w.token, { code });
      await s.call("POST", `/bookings/${id}/quote`, w.token, { amount: 300, days: 1, note: "" });
      await s.call("POST", `/bookings/${id}/quote/accept`, c.token, {});
      await s.call("POST", `/bookings/${id}/start`, w.token, { photoCount: 1 });
      await s.call("POST", `/bookings/${id}/done`, w.token, { finalAmount: 300, receivedAmount: 0, note: "done", photoCount: 1 });
      await s.call("POST", `/bookings/${id}/issue`, c.token, { reason: "The work was not finished properly" });
      return id;
    };
    const failed = async () => (await s.core.store.get<{ id: string; failedJobs?: number }>("workers", wid))?.failedJobs ?? 0;
    const first = await complain();
    await s.call("POST", `/admin/bookings/${first}/resolve`, adm, { outcome: "release", note: "Work accepted" });
    expect(await failed()).toBe(0);
    const second = await complain();
    await s.call("POST", `/admin/bookings/${second}/resolve`, adm, { outcome: "refund", note: "Not done" });
    expect(await failed()).toBe(1);
  });
});

function cfgAdmin() {
  (config as { adminPasscode: string }).adminPasscode = "correct-horse-battery";
}

describe("cancelling, and a worker who reaches an empty house", () => {
  async function confirmed(over: { urgent?: boolean } = {}) {
    cfgAdmin();
    const { s, w, c, wid, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
    void over;
    const id = await book();
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
    const view = async () => (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
    return { s, w, c, wid, id, adm, view };
  }

  it("a customer can cancel early but not in the last hour before the visit", async () => {
    const { s, c, id, view } = await confirmed();
    const b = await view();
    const start = (await import("../src/shared/schedule.js")).appointmentDate(b.date, b.time)!.getTime();
    s.clock.t = start - 30 * 60_000; // 30 minutes before the visit
    const late = await s.call("POST", `/bookings/${id}/cancel`, c.token, {});
    expect(late.status).toBe(400);
    expect(String(late.body["error"] ?? late.body["message"])).toMatch(/1 hour/);
    s.clock.t = start - 3 * 3_600_000;
    expect((await s.call("POST", `/bookings/${id}/cancel`, c.token, {})).status).toBe(200);
  });

  it("cancelling is closed once the worker has left for the address", async () => {
    const { s, w, c, id } = await confirmed();
    expect((await s.call("POST", `/bookings/${id}/left`, w.token, {})).status).toBe(200);
    const r = await s.call("POST", `/bookings/${id}/cancel`, c.token, {});
    expect(r.status).toBe(400);
    expect(String(r.body["error"] ?? r.body["message"])).toMatch(/already left/);
  });

  it("the worker can report 'not at home' only after leaving, and it goes to the support team, not to the customer's money", async () => {
    const { s, w, c, id, adm, view } = await confirmed();
    const b = await view();
    const start = (await import("../src/shared/schedule.js")).appointmentDate(b.date, b.time)!.getTime();
    s.clock.t = start;
    // not allowed before the worker has told the customer they left
    expect((await s.call("POST", `/bookings/${id}/not-home`, w.token, {})).status).toBe(400);
    await s.call("POST", `/bookings/${id}/left`, w.token, {});
    // only the worker of this booking can report it
    expect((await s.call("POST", `/bookings/${id}/not-home`, c.token, {})).status).toBe(403);
    const reported = await s.call("POST", `/bookings/${id}/not-home`, w.token, {});
    expect(reported.status).toBe(200);
    expect(reported.body["booking"]).toMatchObject({ status: "Disputed", issueStatus: "Open", issueBy: "worker" });
    // the customer is told, and nothing moved yet
    const mine = (await s.call("GET", "/sync?since=0", c.token)).body["notifications"] as { title: string }[];
    expect(mine.some((n) => n.title.includes("nobody was at home"))).toBe(true);
    const wallet = async () => ((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number }).balance;
    expect(await wallet()).toBe(0);
    // the customer confirms they were out: the team pays the worker. (Free first visit has no visit charge, so we check the status.)
    const done = await s.call("POST", `/admin/bookings/${id}/resolve`, adm, { outcome: "release", note: "Customer confirmed" });
    expect(done.status).toBe(200);
    expect(done.body["booking"].status).toBe("Completed");
  });

  it("if the customer says they were home, the team refunds them instead", async () => {
    const { s, w, id, adm, view } = await confirmed();
    const b = await view();
    s.clock.t = (await import("../src/shared/schedule.js")).appointmentDate(b.date, b.time)!.getTime();
    await s.call("POST", `/bookings/${id}/left`, w.token, {});
    await s.call("POST", `/bookings/${id}/not-home`, w.token, {});
    const done = await s.call("POST", `/admin/bookings/${id}/resolve`, adm, { outcome: "refund", note: "Customer was home" });
    expect(done.body["booking"].status).toBe("Cancelled");
  });
});

describe("the customer answers 'the worker says nobody was home'", () => {
  async function reported() {
    cfgAdmin();
    const { s, w, c, wid, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
    const id = await book();
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
    const view = async () => (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
    const start = (await import("../src/shared/schedule.js")).appointmentDate((await view()).date, (await view()).time)!.getTime();
    s.clock.t = start;
    await s.call("POST", `/bookings/${id}/left`, w.token, {});
    await s.call("POST", `/bookings/${id}/not-home`, w.token, {});
    const wallet = async () => ((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number }).balance;
    return { s, w, c, wid, id, adm, view, wallet };
  }

  it("'I was not available' closes it at once: the worker gets the visit charge, no refund, no rating asked", async () => {
    const { s, w, c, wid, id, view, wallet } = await reported();
    expect(await wallet()).toBe(0);
    const only = await s.call("POST", `/bookings/${id}/home-reply`, w.token, { home: false });
    expect(only.status).toBe(403); // only the customer answers
    const before = await s.store.get<{ id: string; leadCredits: number; noShows?: number; failedJobs?: number }>("workers", wid);
    const r = await s.call("POST", `/bookings/${id}/home-reply`, c.token, { home: false });
    expect(r.status).toBe(200);
    // a true "not home": the trip used one of the worker's customers, and it is no strike against him
    const after = await s.store.get<{ id: string; leadCredits: number; noShows?: number; failedJobs?: number }>("workers", wid);
    expect(after!.leadCredits).toBe(Math.max(0, before!.leadCredits - 1));
    expect(after!.noShows ?? 0).toBe(before!.noShows ?? 0);
    expect(after!.failedJobs ?? 0).toBe(before!.failedJobs ?? 0);
    expect(r.body["booking"].status).toBe("Completed");
    expect(r.body["booking"].metOnly).toBe(true);
    expect(await wallet()).toBe(r.body["booking"].advance);
    const noRefund = (await s.store.query<{ id: string; ref: string; kind?: string; status: string }>("payments", { limit: 50 })).filter((p) => p.status.startsWith("Refund"));
    expect(noRefund).toHaveLength(0);
    const notes = (await s.call("GET", "/sync?since=0", c.token)).body["notifications"] as { title: string }[];
    expect(notes.some((n) => n.title === "Job completed")).toBe(false);
    expect((await s.store.get<{ id: string; jobsDone: number }>("workers", wid))!.jobsDone).toBe(0); // the visit is not a finished job
    expect((await view()).status).toBe("Completed");
  });

  it("'I was home' keeps it open; the team's refund then returns everything and the worker loses a customer and gets a strike", async () => {
    const { s, w, c, wid, id, adm, view, wallet } = await reported();
    const before = await s.store.get<{ id: string; leadCredits: number; noShows?: number }>("workers", wid);
    const r = await s.call("POST", `/bookings/${id}/home-reply`, c.token, { home: true });
    expect(r.status).toBe(200);
    expect(r.body["booking"].status).toBe("Disputed");
    expect(await wallet()).toBe(0); // nobody is paid until the team decides
    // a second, different answer after it was decided is refused
    const done = await s.call("POST", `/admin/bookings/${id}/resolve`, adm, { outcome: "refund", note: "Customer was home" });
    expect(done.status).toBe(200);
    expect((await view()).status).toBe("Cancelled");
    expect(await wallet()).toBe(0);
    const after = await s.store.get<{ id: string; leadCredits: number; noShows?: number }>("workers", wid);
    expect(after!.noShows).toBe((before!.noShows ?? 0) + 1);
    expect(after!.leadCredits).toBe(Math.max(0, before!.leadCredits - 1));
    const late = await s.call("POST", `/bookings/${id}/home-reply`, c.token, { home: false });
    expect(late.status).toBe(400);
    void w;
  });
});

describe("a worker who says 'nobody was home' when the customer was", () => {
  it("each false report is a strike and costs a customer; the third pauses the profile", async () => {
    cfgAdmin();
    const { s, w, c, wid, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
    const worker = async () => (await s.store.get<{ id: string; status: string; noShows?: number; leadCredits: number }>("workers", wid))!;
    const start = (await worker()).leadCredits;
    for (let i = 1; i <= 3; i++) {
      const id = await book();
      await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
      const row = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
      s.clock.t = (await import("../src/shared/schedule.js")).appointmentDate(row.date, row.time)!.getTime();
      await s.call("POST", `/bookings/${id}/left`, w.token, {});
      expect((await s.call("POST", `/bookings/${id}/not-home`, w.token, {})).status).toBe(200);
      expect((await s.call("POST", `/bookings/${id}/home-reply`, c.token, { home: true })).status).toBe(200);
      expect((await s.call("POST", `/admin/bookings/${id}/resolve`, adm, { outcome: "refund", note: "Customer was home" })).status).toBe(200);
      const now = await worker();
      expect(now.noShows).toBe(i);
      expect(now.leadCredits).toBe(Math.max(0, start - i));
      expect(now.status).toBe(i < 3 ? "Live" : "Suspended");
    }
  });
});

describe("three workers asked at once: the first to accept wins, like a train seat", () => {
  async function three() {
    const { s, c, w: w1, wid: wid1 } = await world();
    const mk = async (phone: string, name: string) => {
      const w = await s.login(phone);
      const wid = (await s.call("PUT", "/me/worker", w.token, {
        name, trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
        experienceYears: 5, languages: ["Hindi"], skills: ["Leaks"], price: 300, dayRate: 0, visitFee: VISIT, responseMins: 10, accepting: true,
        availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
      })).body["worker"].id as string;
      return { w, wid };
    };
    const b = await mk("9500000011", "Second Plumber");
    const d = await mk("9500000012", "Third Plumber");
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid1}`, null)).body["worker"];
    const time = slotsFor(wk, date, new Date(s.clock.t))[0];
    const made = await s.call("POST", "/bookings", c.token, {
      id: "urgent_base_1", workerIds: [wid1, b.wid, d.wid], city: "Nagpur", area: "Dharampeth", address: "Some address here", lat: 21.1458, lng: 79.0882, date, time, estimate: 300, kind: "visit",
    });
    expect(made.status).toBe(200);
    // The customer gets ONE booking back; each worker has their own request behind it.
    const shown = made.body["bookings"] as { id: string; workerId: string; groupId: string }[];
    expect(shown).toHaveLength(1);
    expect(shown[0]!.workerId).toBe("");
    // The screen opens /bookings/<the id it sent>, so the one booking the customer sees keeps that id.
    expect(shown[0]!.id).toBe("urgent_base_1");
    const group = await s.store.query<{ id: string; workerId: string }>("bookings", { where: [["groupId", "==", shown[0]!.groupId]] });
    expect(group).toHaveLength(3);
    const rows = group;
    const idOf = (wid: string) => rows.find((r) => r.workerId === wid)!.id;
    const workers = [
      { who: w1, id: idOf(wid1) },
      { who: b.w, id: idOf(b.wid) },
      { who: d.w, id: idOf(d.wid) },
    ];
    const customerView = async () => ((await s.call("GET", "/sync?since=0", c.token)).body["bookings"] as { id: string; status: string; groupId: string; provider: string; workerId: string }[]).filter((x) => x.groupId === shown[0]!.groupId);
    return { s, c, workers, customerView };
  }

  it("when all three press Accept together, exactly one gets it and the others are told at once", async () => {
    const { s, workers, customerView } = await three();
    const results = await Promise.all(workers.map((x) => s.call("POST", `/bookings/${x.id}/accept`, x.who.token, {})));
    const won = results.filter((r) => r.status === 200);
    const lost = results.filter((r) => r.status === 409);
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(2);
    for (const r of lost) expect(String(r.body["error"] ?? r.body["message"])).toMatch(/faster/i);
    const mine = await customerView();
    // The customer sees only the worker who accepted. Nobody who was too late appears.
    expect(mine).toHaveLength(1);
    expect(mine[0]!.status).toBe("Awaiting payment");
  });

  it("the workers who were too late get a clear 'taken' state and no extra notification", async () => {
    const { s, workers } = await three();
    await s.call("POST", `/bookings/${workers[1]!.id}/accept`, workers[1]!.who.token, {});
    for (const loser of [workers[0]!, workers[2]!]) {
      const sync = (await s.call("GET", "/sync?since=0", loser.who.token)).body as { notifications: { title: string }[]; requests?: { id: string; closedReason?: string }[]; bookings?: { id: string; closedReason?: string }[] };
      expect(sync.notifications.some((n) => n.title === "Another worker was faster")).toBe(false);
      const mine = [...(sync.requests ?? []), ...(sync.bookings ?? [])].find((x) => x.id === loser.id);
      expect(mine?.closedReason).toBe("taken");
    }
    // trying to accept after losing is refused plainly
    const late = await s.call("POST", `/bookings/${workers[0]!.id}/accept`, workers[0]!.who.token, {});
    expect(late.status).toBe(409);
  });

  it("a worker saying no is invisible to the customer: no notification, still one booking", async () => {
    const { s, c, workers, customerView } = await three();
    const before = ((await s.call("GET", "/sync?since=0", c.token)).body["notifications"] as { title: string }[]).length;
    const no = await s.call("POST", `/bookings/${workers[0]!.id}/decline`, workers[0]!.who.token, {});
    expect(no.status).toBe(200);
    const after = (await s.call("GET", "/sync?since=0", c.token)).body["notifications"] as { title: string }[];
    expect(after.length).toBe(before);
    expect(after.some((n) => /could not take/i.test(n.title))).toBe(false);
    const mine = await customerView();
    expect(mine).toHaveLength(1);
    expect(mine[0]!.status).toBe("Requested");
  });

  it("the customer sees the accepting worker by name, and only that worker", async () => {
    const { s, workers, customerView } = await three();
    await s.call("POST", `/bookings/${workers[2]!.id}/decline`, workers[2]!.who.token, {});
    const won = await s.call("POST", `/bookings/${workers[1]!.id}/accept`, workers[1]!.who.token, {});
    expect(won.status).toBe(200);
    const mine = await customerView();
    expect(mine).toHaveLength(1);
    expect(mine[0]!.id).toBe(workers[1]!.id);
    const stored = await s.store.get<{ id: string; provider: string; workerId: string }>("bookings", workers[1]!.id);
    expect(mine[0]!.provider).toBe(stored!.provider);
    expect(mine[0]!.workerId).toBe(stored!.workerId);
    expect(mine[0]!.provider).not.toMatch(/Finding/);
  });

  it("cancelling while nobody has accepted closes every request in the group", async () => {
    const { s, c, workers, customerView } = await three();
    const shownId = (await customerView())[0]!.id;
    const gone = await s.call("POST", `/bookings/${shownId}/cancel`, c.token, {});
    expect(gone.status).toBe(200);
    for (const w of workers) {
      const late = await s.call("POST", `/bookings/${w.id}/accept`, w.who.token, {});
      expect(late.status).not.toBe(200);
    }
    const rows = await s.store.query<{ id: string; status: string; closedReason?: string }>("bookings", { where: [["groupId", "==", (await customerView())[0]!.groupId]] });
    expect(rows.every((r) => r.status === "Cancelled" || r.status === "Expired")).toBe(true);
  });
});

describe("the fraud check inside a real booking", () => {
  const cfg = config as unknown as { adminEmails: string[] };
  async function risky(estimate: number) {
    cfg.adminEmails = ["boss@sab.in"];
    const { s, w, c, wid } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    const staff = (await s.call("POST", "/auth/firebase", null, { idToken: "dev:boss@sab.in:Boss Person" })).body["token"] as string;
    const adm = (await s.call("POST", "/auth/admin-google", null, { idToken: "dev:boss@sab.in:Boss Person" })).body["token"] as string;
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const time = slotsFor(wk, date, new Date(s.clock.t))[0];
    const made = await s.call("POST", "/bookings", c.token, {
      workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882, date, time, estimate, kind: "fixed", problem: "Big job",
    });
    return { s, w, c, wid, staff, adm, made };
  }

  it("flags a very expensive booking from a brand-new account, tells the team, and never shows it to the customer or the worker", async () => {
    try {
      const { s, w, c, staff, adm, made } = await risky(150_000);
      expect(made.status).toBe(200);
      const id = made.body["bookings"][0].id as string;
      expect(made.body["bookings"][0].risk).toBeUndefined();
      expect(((await s.call("GET", "/sync?since=0", c.token)).body["bookings"] as { risk?: unknown }[]).every((b) => b.risk === undefined)).toBe(true);
      expect(((await s.call("GET", "/sync?since=0", w.token)).body["bookings"] as { risk?: unknown }[]).every((b) => b.risk === undefined)).toBe(true);
      const alerts = (await s.call("GET", "/sync?since=0", staff)).body["notifications"] as { title: string }[];
      expect(alerts.some((n) => /fraud check|look at/i.test(n.title))).toBe(true);
      // the team sees the score and the reasons
      const all = (await s.call("GET", "/admin/bookings", adm)).body as { bookings: { id: string; risk?: { level: string; reasons: string[] } }[] };
      const row = all.bookings.find((b) => b.id === id)!;
      expect(["medium", "high"]).toContain(row.risk?.level);
      expect(row.risk?.reasons.join(" ")).toMatch(/expensive|large|new account/i);
    } finally {
      cfg.adminEmails = [];
    }
  });

  it("an ordinary booking is not flagged at all", async () => {
    try {
      const { s, adm, made } = await risky(300);
      expect(made.status).toBe(200);
      const all = (await s.call("GET", "/admin/bookings", adm)).body as { bookings: { id: string; risk?: unknown }[] };
      expect(all.bookings.find((b) => b.id === made.body["bookings"][0].id)?.risk).toBeUndefined();
    } finally {
      cfg.adminEmails = [];
    }
  });

  it("cannot book your own profile", async () => {
    const { s, w, wid } = await world();
    const mine = (await s.call("GET", "/sync?since=0", w.token)).body["worker"];
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const time = slotsFor(mine, date, new Date(s.clock.t))[0];
    const own = await s.call("POST", "/bookings", w.token, {
      workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882, date, time, estimate: 300, kind: "visit",
    });
    expect(own.status).toBe(400);
  });

  it("clearing a flag on a finished booking releases the held visit charge exactly once", async () => {
    try {
      const { s, w, c, adm } = await risky(300);
      // make this booking high risk with a visit charge to hold, directly (the unit tests cover how the score is built)
      const rows = await s.core.store.query<{ id: string; workerId: string }>("bookings", { limit: 5 });
      const id = rows[0]!.id;
      await s.core.store.update("bookings", id, { risk: { score: 90, level: "high", reasons: ["test"] }, advance: 150, total: 209, fee: 59 });
      // drive the booking to done: the visit charge must NOT reach the wallet while it is held
      await s.call("POST", `/bookings/${id}/accept`, w.token, {});
      await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
      const code = ((await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id) as { visitCode: string }).visitCode;
      await s.call("POST", `/bookings/${id}/verify`, w.token, { code });
      await s.call("POST", `/bookings/${id}/quote`, w.token, { amount: 300, days: 1, note: "" });
      await s.call("POST", `/bookings/${id}/quote/accept`, c.token, {});
      await s.call("POST", `/bookings/${id}/start`, w.token, { photoCount: 1 });
      await s.call("POST", `/bookings/${id}/done`, w.token, { finalAmount: 300, receivedAmount: 0, note: "done", photoCount: 1 });
      await s.call("POST", `/bookings/${id}/confirm`, c.token, {});
      const wallet = async () => ((await s.call("GET", "/sync?since=0", w.token)).body["x"]["wallet"] as { balance: number }).balance;
      expect(await wallet()).toBe(0);
      const cleared = await s.call("POST", `/admin/bookings/${id}/risk-clear`, adm, {});
      expect(cleared.status).toBe(200);
      expect(await wallet()).toBe(150);
      // clearing twice is refused and pays nothing more
      expect((await s.call("POST", `/admin/bookings/${id}/risk-clear`, adm, {})).status).toBe(400);
      expect(await wallet()).toBe(150);
    } finally {
      cfg.adminEmails = [];
    }
  });
});



describe("Razorpay webhook retries", () => {
  it("does not permanently consume an event when its handler fails before processing", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const total = (await s.call("POST", `/bookings/${id}/order`, c.token, {})).body["amount"] as number;
    const raw = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_retry_1", order_id: "order_1", amount: total * 100, method: "upi", status: "captured" } } },
    });
    rz.payments.set("pay_retry_1", { order_id: "order_1", amount: total * 100, status: "captured" });
    const originalQuery = s.store.query.bind(s.store);
    let failOnce = true;
    s.store.query = (async (coll: any, query: any) => {
      if (failOnce && coll === "bookings") {
        failOnce = false;
        throw new Error("temporary database read failure");
      }
      return originalQuery(coll, query);
    }) as typeof s.store.query;
    const send = () => s.app.inject({
      method: "POST",
      url: "/webhooks/razorpay",
      payload: raw,
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": signWebhook(HOOK, raw),
        "x-razorpay-event-id": "evt_retry_1",
      },
    });
    expect((await send()).statusCode).toBeGreaterThanOrEqual(500);
    expect((await send()).statusCode).toBe(200);
    const booking = (await s.store.get("bookings", id)) as unknown as BookingDoc;
    expect(booking.status).toBe("Confirmed");
    expect(booking.txn).toBe("pay_retry_1");
    expect((await send()).statusCode).toBe(200);
  });
});


describe("booking payment ledger recovery", () => {
  it("recreates the ledger entry when booking confirmation succeeded but the first ledger write failed", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const order = await s.call("POST", `/bookings/${id}/order`, c.token, {});
    const orderId = order.body["orderId"] as string;
    const total = order.body["amount"] as number;
    const paymentId = "pay_ledger_recovery";
    rz.payments.set(paymentId, { order_id: orderId, amount: total * 100, status: "captured" });
    const signature = signPayment(SECRET, orderId, paymentId);
    const originalSet = s.store.set.bind(s.store);
    let failOnce = true;
    s.store.set = (async (coll: any, doc: any) => {
      if (failOnce && coll === "payments" && doc.kind === "booking") {
        failOnce = false;
        throw new Error("temporary ledger write failure");
      }
      return originalSet(coll, doc);
    }) as typeof s.store.set;
    const payload = { method: "UPI", razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature };
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, payload)).status).toBeGreaterThanOrEqual(500);
    const confirmed = (await s.store.get("bookings", id)) as unknown as BookingDoc;
    expect(confirmed.status).toBe("Confirmed");
    expect(confirmed.txn).toBe(paymentId);
    expect((await s.call("POST", `/bookings/${id}/pay`, c.token, payload)).status).toBe(200);
    const ledger = await s.store.query("payments", { where: [["paymentId", "==", paymentId]], limit: 10 });
    expect(ledger.filter((row: any) => row.kind === "booking")).toHaveLength(1);
  });
});


describe("worker purchase webhook fulfilment", () => {
  it("activates a worker plan and records payment when the browser callback never arrives", async () => {
    const { s, w, wid } = await world();
    const before = (await s.store.get("workers", wid)) as unknown as WorkerDoc;
    const order = await s.core.createPurchaseOrder(w.id, "worker-plan", { planId: "mistri" });
    const orderId = order.orderId as string;
    const amount = order.amount as number;
    const paymentId = "pay_worker_plan_webhook";
    const raw = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: paymentId, order_id: orderId, amount: amount * 100, method: "upi", status: "captured" } } },
    });
    const first = await s.core.handleWebhook(raw, signWebhook(HOOK, raw), "evt_worker_plan_webhook");
    expect(first.note).toBe("worker purchase fulfilled");
    const after = (await s.store.get("workers", wid)) as unknown as WorkerDoc;
    expect(after.leadCredits).toBe(before.leadCredits + 3);
    expect(after.plan).toBe("mistri");
    expect(after.planLeft).toBe(3);
    const ledger = await s.store.query("payments", { where: [["orderId", "==", orderId]], limit: 10 });
    expect(ledger).toHaveLength(1);
    await s.core.handleWebhook(raw, signWebhook(HOOK, raw), "evt_worker_plan_webhook_duplicate");
    const afterDuplicate = (await s.store.get("workers", wid)) as unknown as WorkerDoc;
    expect(afterDuplicate.leadCredits).toBe(after.leadCredits);
    expect(afterDuplicate.planLeft).toBe(after.planLeft);
    expect(await s.store.query("payments", { where: [["orderId", "==", orderId]], limit: 10 })).toHaveLength(1);
  });

  it("recovers a lead pack whose order was claimed by the browser before its entitlement was applied", async () => {
    const { s, w, wid } = await world();
    const order = await s.core.createPurchaseOrder(w.id, "lead-pack", {});
    const orderId = order.orderId as string;
    const amount = order.amount as number;
    const paymentId = "pay_lead_pack_recovery";
    await s.store.update("meta", `order_${orderId}`, { value: {
      ...(await s.store.get<{ id: string; value: Record<string, unknown> }>("meta", `order_${orderId}`))!.value,
      used: true, paymentId,
    } });
    const before = (await s.store.get("workers", wid)) as unknown as WorkerDoc;
    const raw = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: paymentId, order_id: orderId, amount: amount * 100, method: "upi", status: "captured" } } },
    });
    await s.core.handleWebhook(raw, signWebhook(HOOK, raw), "evt_lead_pack_recovery");
    const after = (await s.store.get("workers", wid)) as unknown as WorkerDoc;
    expect(after.leadCredits).toBeGreaterThan(before.leadCredits);
    expect(await s.store.query("payments", { where: [["orderId", "==", orderId]], limit: 10 })).toHaveLength(1);
  });
});


describe("business job-package webhook recovery", () => {
  it("lets an employer finish a paid package post after the Razorpay browser callback is lost", async () => {
    const { s, rz, w } = await world();
    await s.core.saveSettings({ requireBusinessVerification: false, requireListingReview: false }, "test");
    const job = (id: string) => ({
      id, title: "Counter staff", category: "Food & restaurants", description: "Help at the counter.",
      skills: ["Billing"], city: "Nagpur", area: "Dharampeth", planId: "basic",
      job: {
        address: "Shop 4, Laxmi Nagar, Nagpur", mapsUrl: "", hrName: "Meera", hrPhone: "9876501234",
        shift: "Evening", vacancies: 2, perks: [], experience: "Any", interviewDays: "Mon-Sat",
        interviewTime: "11 AM", bring: ["Aadhaar"], jobType: "Part-time", salary: "₹8,000 / month",
      },
    });
    // Consume the one-time free post so the next package is chargeable.
    const free = await s.call("POST", "/listings/job", w.token, job("job_free1"));
    expect(free.status).toBe(200);
    expect(free.body["charged"]).toBe(0);

    const order = await s.core.createPurchaseOrder(w.id, "job-listing", { planId: "basic" });
    const orderId = order.orderId as string;
    const amount = order.amount as number;
    const paymentId = "pay_job_package_recovery";
    rz.payments.set(paymentId, { order_id: orderId, amount: amount * 100, status: "captured" });
    const raw = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: paymentId, order_id: orderId, amount: amount * 100, method: "upi", status: "captured" } } },
    });
    const hook = await s.core.handleWebhook(raw, signWebhook(HOOK, raw), "evt_job_package_recovery");
    expect(hook.note).toBe("job listing payment captured; employer can resume submission");

    // No razorpay_payment_id or signature arrives from the browser. Server resumes from its webhook record.
    const posted = await s.call("POST", "/listings/job", w.token, job("job_paid1"));
    expect(posted.status).toBe(200);
    expect(posted.body["charged"]).toBe(amount);
    expect(posted.body["creditsRemaining"]).toBe(1);
    expect(posted.body["listing"].job.paymentId).toBe(paymentId);
    const ledger = await s.store.query("payments", { where: [["orderId", "==", orderId]], limit: 10 });
    expect(ledger).toHaveLength(1);
    expect((ledger[0] as unknown as PaymentDoc).status).toBe("Paid");
  });
});


describe("concurrent stray payment refunds", () => {
  it("creates one refund ledger row and sends one idempotent gateway refund for concurrent webhook events", async () => {
    const { s, rz, c, book } = await world();
    const id = await book();
    const order = await s.call("POST", `/bookings/${id}/order`, c.token, {});
    const amount = order.body["amount"] as number;
    const orderId = order.body["orderId"] as string;
    const paymentId = "pay_concurrent_refund";
    rz.payments.set(paymentId, { order_id: orderId, amount: amount * 100, status: "captured" });

    // Close the booking before the captured payment arrives, so both events enter refundStray.
    s.clock.t += 3 * 86_400_000;
    await s.core.sweep();
    const raw = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: paymentId, order_id: orderId, amount: amount * 100, method: "upi", status: "captured" } } },
    });
    const signature = signWebhook(HOOK, raw);
    await Promise.all([
      s.core.handleWebhook(raw, signature, "evt_refund_race_a"),
      s.core.handleWebhook(raw, signature, "evt_refund_race_b"),
    ]);

    const refundRows = await s.store.query("payments", { where: [["paymentId", "==", paymentId]], limit: 10 });
    expect(refundRows.filter((p: any) => p.kind === "refund")).toHaveLength(1);
    expect(rz.refunds).toHaveLength(1);
    expect(rz.refunds[0]!.key).toMatch(/^saara_refund_/);
    expect(rz.refunds[0]!.key.length).toBeGreaterThanOrEqual(10);
  });
});

describe("customer not at home", () => {
  it("opens 15 minutes before the booked time, and only after the worker has left", async () => {
    const { s, w, c, book } = await world();
    s.core.gateway = (await import("../src/gateway.js")).makeGateway({ keyId: "", keySecret: "", webhookSecret: "" });
    const id = await book();
    await s.call("POST", `/bookings/${id}/pay`, c.token, { method: "UPI" });
    const b = (await s.call("GET", "/sync?since=0", c.token)).body["bookings"].find((x: { id: string }) => x.id === id);
    const { appointmentDate, NOT_HOME_FROM_MIN } = await import("../src/shared/schedule.js");
    expect(NOT_HOME_FROM_MIN).toBe(15);
    const start = appointmentDate(b.date, b.time)!.getTime();
    // not before the worker has left
    s.clock.t = start - 10 * 60_000;
    expect((await s.call("POST", `/bookings/${id}/not-home`, w.token, {})).status).toBe(400);
    await s.call("POST", `/bookings/${id}/left`, w.token, {});
    // too early: 16 minutes before
    s.clock.t = start - 16 * 60_000;
    const early = await s.call("POST", `/bookings/${id}/not-home`, w.token, {});
    expect(early.status).toBe(400);
    expect(JSON.stringify(early.body)).toMatch(/15 minutes/);
    // from 15 minutes before it works
    s.clock.t = start - 15 * 60_000;
    const ok = await s.call("POST", `/bookings/${id}/not-home`, w.token, {});
    expect(ok.status).toBe(200);
    expect(ok.body["booking"].status).toBe("Disputed");
  });
});


describe("worker-initiated booking cancellation", () => {
  async function payBooking(t: Awaited<ReturnType<typeof world>>, id: string, suffix: string) {
    const order = await t.s.call("POST", `/bookings/${id}/order`, t.c.token, {});
    const amount = order.body["amount"] as number;
    const orderId = order.body["orderId"] as string;
    const paymentId = `pay_worker_cancel_${suffix}`;
    t.rz.payments.set(paymentId, { order_id: orderId, amount: amount * 100, status: "captured" });
    const paid = await t.s.call("POST", `/bookings/${id}/pay`, t.c.token, {
      method: "UPI", razorpay_order_id: orderId, razorpay_payment_id: paymentId,
      razorpay_signature: signPayment(SECRET, orderId, paymentId),
    });
    expect(paid.status).toBe(200);
    return amount;
  }

  it("cancels Awaiting payment without a refund or failed job", async () => {
    const t = await world();
    const id = await t.book();
    const r = await t.s.call("POST", `/bookings/${id}/cancel-worker`, t.w.token, { reason: "sick" });
    expect(r.status).toBe(200);
    expect(r.body["booking"].status).toBe("Cancelled");
    expect(t.rz.refunds).toHaveLength(0);
    const worker = await t.s.store.get<{ id: string; failedJobs?: number }>("workers", t.wid);
    expect(worker?.failedJobs ?? 0).toBe(0);
  });

  it("fully refunds a Confirmed booking, records one failed job and keeps lead credits when early", async () => {
    const t = await world();
    const id = await t.book();
    const total = await payBooking(t, id, "early");
    const before = await t.s.store.get<{ id: string; leadCredits: number }>("workers", t.wid);
    const r = await t.s.call("POST", `/bookings/${id}/cancel-worker`, t.w.token, { reason: "vehicle" });
    expect(r.status).toBe(200);
    expect(t.rz.refunds).toHaveLength(1);
    const refund = (await t.s.call("GET", "/sync?since=0", t.c.token)).body["payments"].find((p: { kind: string }) => p.kind === "refund");
    expect(refund.amount).toBe(total);
    const after = await t.s.store.get<{ id: string; failedJobs: number; leadCredits: number }>("workers", t.wid);
    expect(after?.failedJobs).toBe(1);
    expect(after?.leadCredits).toBe(before?.leadCredits);
  });

  it("fully refunds and removes one lead when cancelled within three hours", async () => {
    const t = await world();
    const id = await t.book();
    const total = await payBooking(t, id, "late");
    const booking = (await t.s.store.get<{ id: string; date: string; time: string }>("bookings", id))!;
    const { appointmentDate } = await import("../src/shared/schedule.js");
    const appointment = appointmentDate(booking.date, booking.time)!.getTime();
    t.s.clock.t = appointment - 2 * 60 * 60 * 1000;
    const before = await t.s.store.get<{ id: string; leadCredits: number }>("workers", t.wid);
    const r = await t.s.call("POST", `/bookings/${id}/cancel-worker`, t.w.token, {});
    expect(r.status).toBe(200);
    expect(t.rz.refunds).toHaveLength(1);
    const refund = (await t.s.call("GET", "/sync?since=0", t.c.token)).body["payments"].find((p: { kind: string }) => p.kind === "refund");
    expect(refund.amount).toBe(total);
    const after = await t.s.store.get<{ id: string; failedJobs: number; leadCredits: number }>("workers", t.wid);
    expect(after?.failedJobs).toBe(1);
    expect(after?.leadCredits).toBe((before?.leadCredits ?? 0) - 1);
  });

  it("rejects cancellation after the visit code and for an unanswered Requested booking", async () => {
    const t = await world();
    const id = await t.book();
    await payBooking(t, id, "visited");
    const synced = (await t.s.call("GET", "/sync?since=0", t.c.token)).body["bookings"].find((b: { id: string }) => b.id === id);
    expect((await t.s.call("POST", `/bookings/${id}/verify`, t.w.token, { code: synced.visitCode })).status).toBe(200);
    expect((await t.s.call("POST", `/bookings/${id}/cancel-worker`, t.w.token, {})).status).toBe(400);

    const requested = await t.s.call("POST", "/bookings", t.c.token, {
      id: "bk_worker_cancel_requested", workerIds: [t.wid], city: "Nagpur", area: "Dharampeth",
      address: "Some address here", lat: 21.1458, lng: 79.0882, date: new Date(t.s.clock.t + 86_400_000).toISOString().slice(0, 10),
      time: "10:00 AM", estimate: 300, kind: "visit",
    });
    const requestedId = requested.body["bookings"][0].id as string;
    expect((await t.s.call("POST", `/bookings/${requestedId}/cancel-worker`, t.w.token, {})).status).toBe(400);
  });

  it("blocks customer and unrelated accounts, writes the reason only to admin audit, and never exposes it in customer booking data", async () => {
    const t = await world();
    const id = await t.book();
    expect((await t.s.call("POST", `/bookings/${id}/cancel-worker`, t.c.token, { reason: "wrong-booking" })).status).toBe(403);
    const other = await t.s.login("9500000003");
    expect((await t.s.call("POST", `/bookings/${id}/cancel-worker`, other.token, { reason: "wrong-booking" })).status).toBe(403);
    const cancelled = await t.s.call("POST", `/bookings/${id}/cancel-worker`, t.w.token, { reason: "wrong-booking" });
    expect(cancelled.status).toBe(200);
    const sync = (await t.s.call("GET", "/sync?since=0", t.c.token)).body;
    const visibleBooking = (sync["bookings"] as { id: string; events: { label: string }[] }[]).find((b) => b.id === id)!;
    const syncedBooking = sync["bookings"].find((b: { id: string }) => b.id === id);
    const visible = JSON.stringify({ booking: visibleBooking, syncedBooking });
    for (const word of ["sick", "vehicle", "wrong-booking", "other"]) expect(visible).not.toContain(word);
    expect(visibleBooking.events.at(-1)?.label).toBe("Cancelled by the worker");
    const audit = await t.s.store.query<{ id: string; action: string }>("audit", { limit: 100 });
    expect(audit.some((entry) => entry.action === `Cancelled booking ${id} (wrong-booking)`)).toBe(true);
  });

  it("does not create a second refund when a worker repeats cancellation", async () => {
    const t = await world();
    const id = await t.book();
    await payBooking(t, id, "repeat");
    expect((await t.s.call("POST", `/bookings/${id}/cancel-worker`, t.w.token, {})).status).toBe(200);
    expect((await t.s.call("POST", `/bookings/${id}/cancel-worker`, t.w.token, {})).status).toBe(400);
    expect(t.rz.refunds).toHaveLength(1);
  });
});


describe("admin insights", () => {
  const adminToken = async (s: Awaited<ReturnType<typeof world>>["s"]) => {
    config.adminPasscode = "correct-horse-battery";
    return (await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" })).body["token"] as string;
  };

  it("tells the team when a worker cancels three accepted bookings in a week, and not before", async () => {
    const t = await world();
    const alert = vi.spyOn(t.s.core, "tellStaff").mockResolvedValue(undefined);
    const ids = [await t.book(), await t.book(), await t.book(), await t.book()];
    const cancel = async (id: string) => expect((await t.s.call("POST", `/bookings/${id}/cancel-worker`, t.w.token, {})).status).toBe(200);
    await cancel(ids[0]!);
    await cancel(ids[1]!);
    expect(alert).not.toHaveBeenCalled();
    await cancel(ids[2]!);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(String(alert.mock.calls[0]![1])).toMatch(/cancelled 3 accepted bookings/);
    t.s.clock.t += 8 * 86_400_000;
    alert.mockClear();
    await cancel(ids[3]!);
    expect(alert).not.toHaveBeenCalled();
    expect((await t.s.store.get<WorkerDoc>("workers", t.wid))?.recentCancels).toHaveLength(1);
    const publicWorker = (await t.s.call("GET", `/workers/${t.wid}`, null)).body["worker"];
    expect("recentCancels" in publicWorker).toBe(false);
  });

  it("lets an admin forgive failed jobs with a reason, never below zero, and writes the audit log", async () => {
    const t = await world();
    const adm = await adminToken(t.s);
    await t.s.store.update("workers", t.wid, { failedJobs: 5 });
    const forgive = (body: object, token: string | null = adm) => t.s.call("POST", `/admin/workers/${t.wid}/forgive-failed`, token, body);
    expect((await forgive({ count: 1 })).status).toBe(400);
    expect((await forgive({ count: 1, note: "ok" })).status).toBe(400);
    expect((await forgive({ count: 1, note: "Hospital emergency" }, t.w.token)).status).toBeGreaterThanOrEqual(401);
    const first = await forgive({ count: 2, note: "Hospital emergency" });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ failedJobs: 3, forgiven: 2 });
    expect((await t.s.store.get<WorkerDoc>("workers", t.wid))?.failedJobs).toBe(3);
    const rest = await forgive({ count: 10, note: "Customer confirmed the delay" });
    expect(rest.body).toMatchObject({ failedJobs: 0, forgiven: 3 });
    expect((await forgive({ count: 1, note: "Nothing left" })).status).toBe(400);
    const log = (await t.s.store.query<{ id: string; actor: string; action: string }>("audit", {})).map((e) => e.action);
    expect(log).toContain("Forgave 2 failed jobs for Person 9500000001: Hospital emergency");
    expect(((await t.s.call("GET", `/workers/${t.wid}`, null)).body["worker"] as { failedJobs?: number }).failedJobs ?? 0).toBe(0);
  });

  it("counts where bookings are lost: no reply, declined, accepted but never paid, waiting and paid", async () => {
    const t = await world();
    const adm = await adminToken(t.s);
    const paidId = await t.book();
    const order = await t.s.call("POST", `/bookings/${paidId}/order`, t.c.token, {});
    const orderId = order.body["orderId"] as string;
    t.rz.payments.set("pay_funnel", { order_id: orderId, amount: (order.body["amount"] as number) * 100, status: "captured" });
    expect((await t.s.call("POST", `/bookings/${paidId}/pay`, t.c.token, { method: "UPI", razorpay_order_id: orderId, razorpay_payment_id: "pay_funnel", razorpay_signature: signPayment(SECRET, orderId, "pay_funnel") })).status).toBe(200);
    const unpaidId = await t.book();
    await t.book();
    const declinedId = await t.ask();
    expect((await t.s.call("POST", `/bookings/${declinedId}/decline`, t.w.token, {})).status).toBe(200);
    const silentId = await t.ask();
    const before = (await t.s.call("GET", "/admin/analytics?days=7", adm)).body["payment"];
    expect(before).toMatchObject({ asked: 5, accepted: 3, paid: 1, waiting: 2, unpaid: 0, declined: 1, noReply: 0 });
    t.s.clock.t += 3 * 86_400_000;
    await t.s.core.sweep();
    const gone = await t.s.store.get<BookingDoc>("bookings", unpaidId);
    expect(gone?.status).toBe("Expired");
    expect((await t.s.store.get<BookingDoc>("bookings", silentId))?.status).toBe("Expired");
    const core = (t.s.core as unknown as { analyticsCache: { clear?: () => void } });
    core.analyticsCache.clear?.();
    const after = (await t.s.call("GET", "/admin/analytics?days=7", adm)).body["payment"];
    expect(after).toMatchObject({ asked: 5, accepted: 3, paid: 1, declined: 1, noReply: 1 });
    expect(after.unpaid + after.waiting).toBe(2);
    expect(after.unpaid).toBeGreaterThanOrEqual(1);
  });
});
