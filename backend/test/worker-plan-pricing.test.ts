import { describe, expect, it } from "vitest";
import { DEFAULT_WORKER_PLAN_PRICING } from "../src/shared/payments.js";
import { signToken } from "../src/security.js";
import { config } from "../src/config.js";
import { setup } from "./helpers.js";
import type { Tx } from "../src/store/types.js";

const worker = () => ({
  name: "Ravi Plumber", trade: "plumber", headline: "Fixes taps", bio: "Ten years of plumbing work in Nagpur.",
  city: "Nagpur", area: "Dharampeth", experienceYears: 5, price: 300, languages: ["Hindi"],
  contact: { phone: "9876543210", whatsapp: "", instagram: "", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true },
});

async function workerAccount() {
  const s = await setup("memory");
  const user = await s.login("workerpricing");
  const profile = await s.call("PUT", "/me/worker", user.token, worker());
  expect(profile.status).toBe(200);
  return { s, user };
}

describe("admin-editable worker plan pricing", () => {
  it("publishes the default customer prices with no offer", async () => {
    const { s } = await workerAccount();
    const expected = {
      plans: [
        { id: "mistri", name: "Mistri", price: 129, offerActive: false },
        { id: "karigar", name: "Karigar", price: 199, offerActive: false },
        { id: "ustaad", name: "Ustaad", price: 499, offerActive: false },
      ],
    };
    expect(await s.core.publicWorkerPlanPricing()).toEqual(expected);
    expect((await s.call("GET", "/worker-plans/pricing", null)).body).toEqual(expected);
  });

  it("uses an active offer only until its server-side expiry", async () => {
    const { s, user } = await workerAccount();
    await s.store.set("meta", {
      id: "worker_plan_pricing",
      value: {
        ...DEFAULT_WORKER_PLAN_PRICING,
        mistri: { actualPrice: 180, offerPrice: 149, offerActive: true, offerEndsAt: "2026-10-27T04:31:00.000Z" },
      },
      updatedAt: s.core.clock(),
    } as never);
    expect((await s.core.publicWorkerPlanPricing()).plans[0]).toMatchObject({ price: 149, offerActive: true, actualPrice: 180 });
    s.clock.t += 60_000;
    expect((await s.core.publicWorkerPlanPricing()).plans[0]).toMatchObject({ price: 180, offerActive: false });
    s.core.gateway = {
      mode: "razorpay", keyId: "rzp_test_worker_plans",
      createOrder: async ({ amountRupees }: { amountRupees: number }) => ({
        orderId: "order_after_expiry", amountPaise: amountRupees * 100, currency: "INR",
      }),
    } as never;
    expect((await s.core.createPurchaseOrder(user.id, "worker-plan", { planId: "mistri" })).amount).toBe(180);
  });

  it("rejects public reads and order creation when the pricing read fails", async () => {
    const { s, user } = await workerAccount();
    const mutableStore = s.store as unknown as { get: (collection: string, id: string) => Promise<unknown> };
    const original = mutableStore.get.bind(mutableStore);
    mutableStore.get = async (collection: string, id: string) => {
      if (collection === "meta" && id === "worker_plan_pricing") throw new Error("temporary store failure");
      return original(collection, id);
    };
    try {
      expect((await s.call("GET", "/worker-plans/pricing", null)).status).toBe(503);
      s.core.gateway = {
        mode: "razorpay", keyId: "rzp_test_worker_plans",
        createOrder: async ({ amountRupees }: { amountRupees: number }) => ({
          orderId: "order_must_not_be_created", amountPaise: amountRupees * 100, currency: "INR",
        }),
      } as never;
      const result = await s.call("POST", "/payments/order", user.token, { kind: "worker-plan", planId: "mistri" });
      expect(result.status).toBe(503);
      expect(JSON.stringify(result.body)).toMatch(/pricing.*try again/i);
    } finally {
      mutableStore.get = original;
    }
  });

  it("charges the exact entered rupee price for all plans and ignores a client-supplied amount", async () => {
    const { s, user } = await workerAccount();
    const requested: number[] = [];
    let n = 0;
    s.core.gateway = {
      mode: "razorpay", keyId: "rzp_test_worker_plans",
      createOrder: async ({ amountRupees }: { amountRupees: number }) => {
        requested.push(amountRupees);
        n += 1;
        return { orderId: `order_worker_plan_${n}`, amountPaise: amountRupees * 100, currency: "INR" };
      },
    } as never;
    for (const [planId, expected] of [["mistri", 129], ["karigar", 199], ["ustaad", 499]] as const) {
      const result = await s.call("POST", "/payments/order", user.token, { kind: "worker-plan", planId, amount: 1 });
      expect(result.status).toBe(200);
      expect(result.body["amount"]).toBe(expected);
      const order = await s.store.get("meta", `order_${String(result.body["orderId"])}`) as { value?: { amount?: number } } | undefined;
      expect(order?.value?.amount).toBe(expected);
    }
    expect(requested).toEqual([129, 199, 499]);
    expect(requested.map((rupees) => rupees * 100)).toEqual([12900, 19900, 49900]);
  });

  it("keeps an old order amount and accepts its captured webhook after pricing changes", async () => {
    const { s, user } = await workerAccount();
    let orderId = "";
    s.core.gateway = {
      mode: "razorpay", keyId: "rzp_test_worker_plans",
      createOrder: async ({ amountRupees }: { amountRupees: number }) => {
        orderId = "order_before_price_change";
        return { orderId, amountPaise: amountRupees * 100, currency: "INR" };
      },
      verifyWebhook: () => true,
    } as never;
    const order = await s.core.createPurchaseOrder(user.id, "worker-plan", { planId: "mistri" });
    expect(order.amount).toBe(129);
    await s.core.updateWorkerPlanPricing("mistri", {
      actualPrice: 250, offerPrice: null, offerActive: false, offerEndsAt: null,
    }, "Updated price after launch", "owner@test.in", "Owner <owner@test.in>");
    const raw = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_old_order", order_id: orderId, amount: 12900, method: "upi", status: "captured" } } },
    });
    const webhook = await s.core.handleWebhook(raw, "valid-test-signature", "event_old_order");
    expect(webhook).toEqual({ ok: true, note: "worker purchase fulfilled" });
    const payment = await s.store.get("payments", `purchase_${orderId}`) as { amount: number; baseAmount?: number; gst: number } | undefined;
    expect(payment?.amount).toBe(129);
    expect(payment?.baseAmount).toBe(109.32);
    expect(payment?.gst).toBe(19.68);
  });

  it("activates a pre-change worker-plan order on the browser return using its saved amount", async () => {
    const { s, user } = await workerAccount();
    let orderId = "";
    let fetchedAmount = 0;
    s.core.gateway = {
      mode: "razorpay", keyId: "rzp_test_worker_plans",
      createOrder: async ({ amountRupees }: { amountRupees: number }) => {
        orderId = "order_browser_before_price_change";
        return { orderId, amountPaise: amountRupees * 100, currency: "INR" };
      },
      verifySignature: () => true,
      fetchPayment: async (paymentId: string) => ({
        id: paymentId, orderId, amountPaise: fetchedAmount, status: "captured", method: "upi",
      }),
    } as never;

    const created = await s.core.createPurchaseOrder(user.id, "worker-plan", { planId: "mistri" });
    expect(created.amount).toBe(129);
    fetchedAmount = 12900;

    await s.core.updateWorkerPlanPricing("mistri", {
      actualPrice: 250, offerPrice: 199, offerActive: true, offerEndsAt: "2026-10-28T10:00:00.000Z",
    }, "Price and offer changed after checkout", "owner@test.in", "Owner");

    // Exercise the actual browser-return endpoint with Razorpay's proof; this does not call handleWebhook().
    const browserReturn = await s.call("POST", "/me/worker/plan", user.token, {
      planId: "mistri",
      method: "UPI",
      razorpay_order_id: orderId,
      razorpay_payment_id: "pay_browser_old_order",
      razorpay_signature: "valid-browser-signature",
    });
    expect(browserReturn.status).toBe(200);

    const userDoc = await s.store.get("users", user.id) as { workerId?: string };
    const workerDoc = await s.store.get("workers", userDoc?.workerId ?? "") as { plan: string; planLeft: number } | undefined;
    expect(workerDoc).toMatchObject({ plan: "mistri", planLeft: 3 });
    const payment = await s.store.get("payments", `purchase_${orderId}`) as { amount: number; baseAmount?: number; gst: number } | undefined;
    expect(payment).toMatchObject({ amount: 129, baseAmount: 109.32, gst: 19.68 });
  });

  it("records structured pricing audit data and rejects invalid prices", async () => {
    const { s } = await workerAccount();
    await s.core.updateWorkerPlanPricing("karigar", {
      actualPrice: 250, offerPrice: 199, offerActive: true, offerEndsAt: "2026-10-28T10:00:00.000Z",
    }, "Seasonal offer setup", "admin@test.in", "Admin <admin@test.in>");
    const rows = await s.store.query("audit", { limit: 10 }) as unknown as { action?: string; adminId?: string }[];
    expect(rows.some((row) => row.action === "Worker plan pricing updated: karigar" && row.adminId === "admin@test.in")).toBe(true);
    await expect(s.core.updateWorkerPlanPricing("mistri", {
      actualPrice: 100, offerPrice: 100, offerActive: true, offerEndsAt: null,
    }, "Invalid offer reason", "admin@test.in", "Admin")).rejects.toThrow();
  });

  it("writes the pricing document and its audit record in one transaction", async () => {
    const { s } = await workerAccount();
    const txStore = s.store as unknown as { tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> };
    const original = txStore.tx.bind(s.store);
    let transactionCount = 0;
    txStore.tx = <T>(fn: (tx: Tx) => Promise<T>) => {
      transactionCount += 1;
      return original(fn);
    };
    await s.core.updateWorkerPlanPricing("mistri", {
      actualPrice: 150, offerPrice: 129, offerActive: true, offerEndsAt: null,
    }, "Approved price and offer", "owner@test.in", "Owner");
    expect(transactionCount).toBe(1);
    const saved = await s.store.get("meta", "worker_plan_pricing") as { value?: { mistri?: { actualPrice?: number } } } | undefined;
    const audit = await s.store.query("audit", { limit: 10 }) as unknown as { action?: string; oldValue?: unknown; newValue?: unknown }[];
    expect(saved?.value?.mistri?.actualPrice).toBe(150);
    expect(audit.some((row) => row.action === "Worker plan pricing updated: mistri" && row.oldValue && row.newValue)).toBe(true);
  });

  it("denies the pricing admin endpoint to Reviewers but permits Admins", async () => {
    const { s } = await workerAccount();
    const addAdmin = async (email: string, role: "reviewer" | "admin") => {
      await s.store.set("admins", { id: email, email, name: role, role, active: true, addedBy: "test", addedAt: s.core.clock(), lastLoginAt: "" } as never);
      await s.core.loadAdmins();
      return signToken({ sub: `admin-${role}`, role: "admin", email }, config.jwtSecret, 3600);
    };
    const reviewer = await addAdmin("reviewer@test.in", "reviewer");
    expect((await s.call("GET", "/admin/worker-plan-pricing", reviewer)).status).toBe(403);
    const admin = await addAdmin("admin@test.in", "admin");
    expect((await s.call("GET", "/admin/worker-plan-pricing", admin)).status).toBe(200);
    const saved = await s.call("PUT", "/admin/worker-plan-pricing", admin, {
      planId: "mistri", actualPrice: 180, offerPrice: 149, offerActive: true,
      offerEndsAt: "2026-10-28T10:00:00.000Z", reason: "Approved seasonal promotion",
    });
    expect(saved.status).toBe(200);
    expect((await s.call("PUT", "/admin/worker-plan-pricing", reviewer, {
      planId: "mistri", actualPrice: 200, offerPrice: null, offerActive: false, reason: "Reviewer must not update",
    })).status).toBe(403);
  });
});
