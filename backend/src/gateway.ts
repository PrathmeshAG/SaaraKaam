// The payment gateway. One interface, two engines:
//  - DemoGateway: no money moves (local testing and demos).
//  - RazorpayGateway: real orders, signature checks, payment lookups, refunds and webhook checks.
// Money is never trusted from the browser: the server makes the order, the server checks the signature, and the
// server asks Razorpay what was really paid before a booking is confirmed.
import { createHmac, timingSafeEqual } from "node:crypto";

export type GatewayOrder = { orderId: string; amountPaise: number; currency: "INR" };
export type GatewayPayment = { id: string; orderId: string; amountPaise: number; status: string; method: string };
export type GatewayRefund = { id: string; status: string };

export interface Gateway {
  readonly mode: "demo" | "razorpay";
  /** Public key the browser needs to open checkout. Empty in demo. */
  readonly keyId: string;
  createOrder(input: { amountRupees: number; receipt: string; notes: Record<string, string> }): Promise<GatewayOrder>;
  verifySignature(orderId: string, paymentId: string, signature: string): boolean;
  fetchPayment(paymentId: string): Promise<GatewayPayment>;
  refund(paymentId: string, amountRupees: number, notes: Record<string, string>): Promise<GatewayRefund>;
  /** Refunds already made on a payment; `note` is our payment-document id, so a retry never refunds twice. */
  refundsOf(paymentId: string): Promise<(GatewayRefund & { note: string })[]>;
  verifyWebhook(rawBody: string, signature: string): boolean;
}

export const toPaise = (rupees: number) => Math.round(rupees * 100);
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const hmac = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");

export class DemoGateway implements Gateway {
  readonly mode = "demo" as const;
  readonly keyId = "";
  private n = 0;
  async createOrder(i: { amountRupees: number; receipt: string }): Promise<GatewayOrder> {
    this.n += 1;
    return { orderId: `demo_order_${i.receipt}_${this.n}`, amountPaise: toPaise(i.amountRupees), currency: "INR" };
  }
  verifySignature() {
    return true;
  }
  async fetchPayment(id: string): Promise<GatewayPayment> {
    return { id, orderId: "", amountPaise: 0, status: "captured", method: "demo" };
  }
  async refund(paymentId: string): Promise<GatewayRefund> {
    return { id: `demo_refund_${paymentId}`, status: "processed" };
  }
  async refundsOf() {
    return [];
  }
  verifyWebhook() {
    return false;
  }
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class RazorpayGateway implements Gateway {
  readonly mode = "razorpay" as const;
  constructor(
    readonly keyId: string,
    private readonly keySecret: string,
    private readonly webhookSecret: string,
    private readonly http: FetchLike = fetch as unknown as FetchLike,
  ) {}
  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.http(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: {
        authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64")}`,
        "content-type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: { description?: string } } & T;
    if (!res.ok) throw new Error(`Razorpay ${res.status}: ${data.error?.description ?? "request failed"}`);
    return data;
  }
  async createOrder(i: { amountRupees: number; receipt: string; notes: Record<string, string> }): Promise<GatewayOrder> {
    const amountPaise = toPaise(i.amountRupees);
    if (amountPaise < 100) throw new Error("Amount must be at least ₹1.");
    const o = await this.call<{ id: string }>("POST", "/orders", { amount: amountPaise, currency: "INR", receipt: i.receipt.slice(0, 40), notes: i.notes });
    return { orderId: o.id, amountPaise, currency: "INR" };
  }
  /** Razorpay signs "order_id|payment_id" with the key secret. */
  verifySignature(orderId: string, paymentId: string, signature: string) {
    return typeof signature === "string" && safeEqual(hmac(this.keySecret, `${orderId}|${paymentId}`), signature);
  }
  async fetchPayment(paymentId: string): Promise<GatewayPayment> {
    const p = await this.call<{ id: string; order_id: string; amount: number; status: string; method: string }>("GET", `/payments/${encodeURIComponent(paymentId)}`);
    return { id: p.id, orderId: p.order_id, amountPaise: p.amount, status: p.status, method: p.method };
  }
  async refund(paymentId: string, amountRupees: number, notes: Record<string, string>): Promise<GatewayRefund> {
    const r = await this.call<{ id: string; status: string }>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: toPaise(amountRupees), speed: "normal", notes });
    return { id: r.id, status: r.status };
  }
  async refundsOf(paymentId: string) {
    const r = await this.call<{ items?: { id: string; status: string; notes?: { ref?: string } }[] }>("GET", `/payments/${encodeURIComponent(paymentId)}/refunds?count=100`);
    return (r.items ?? []).map((x) => ({ id: x.id, status: x.status, note: x.notes?.ref ?? "" }));
  }
  /** Razorpay signs the exact raw request body with the webhook secret. */
  verifyWebhook(rawBody: string, signature: string) {
    return typeof signature === "string" && safeEqual(hmac(this.webhookSecret, rawBody), signature);
  }
}

export function makeGateway(c: { keyId: string; keySecret: string; webhookSecret: string }): Gateway {
  return c.keyId ? new RazorpayGateway(c.keyId, c.keySecret, c.webhookSecret) : new DemoGateway();
}
/** Test helper: what the browser would send after a real payment. */
export const signPayment = (secret: string, orderId: string, paymentId: string) => hmac(secret, `${orderId}|${paymentId}`);
export const signWebhook = (secret: string, raw: string) => hmac(secret, raw);
