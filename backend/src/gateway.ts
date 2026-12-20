// The payment gateway. One interface, two engines:
//  - DemoGateway: no money moves (local testing and demos).
//  - RazorpayGateway: real orders, signature checks, payment lookups, refunds and webhook checks.
// Money is never trusted from the browser: the server makes the order, the server checks the signature, and the
// server asks Razorpay what was really paid before a booking is confirmed.
import { createHmac, timingSafeEqual } from "node:crypto";

export type GatewayOrder = { orderId: string; amountPaise: number; currency: "INR" };
export type GatewayPayment = { id: string; orderId: string; amountPaise: number; status: string; method: string };
export type GatewayRefund = { id: string; status: string };
export type GatewayPayout = { id: string; status: string; utr: string; failureReason: string };

export interface Gateway {
  readonly mode: "demo" | "razorpay";
  /** Public key the browser needs to open checkout. Empty in demo. */
  readonly keyId: string;
  createOrder(input: { amountRupees: number; receipt: string; notes: Record<string, string> }): Promise<GatewayOrder>;
  verifySignature(orderId: string, paymentId: string, signature: string): boolean;
  fetchPayment(paymentId: string): Promise<GatewayPayment>;
  /** Every payment attempt Razorpay has for one order. Lets staff find the payment when only the order id is known. */
  paymentsOfOrder?(orderId: string): Promise<GatewayPayment[]>;
  refund(paymentId: string, amountRupees: number, notes: Record<string, string>, idempotencyKey?: string): Promise<GatewayRefund>;
  /** Refunds already made on a payment; `note` is our payment-document id, so a retry never refunds twice. */
  refundsOf(paymentId: string): Promise<(GatewayRefund & { note: string })[]>;
  verifyWebhook(rawBody: string, signature: string): boolean;
  /** True when money can be sent out (RazorpayX): a worker's withdrawal goes to their UPI in one click. */
  readonly payouts: boolean;
  /** Sends `amountRupees` to a UPI id. `reference` is our withdrawal id: sending the same one twice never pays twice. */
  payoutUpi(input: { amountRupees: number; vpa: string; name: string; reference: string }): Promise<GatewayPayout>;
  /** Asks RazorpayX where a payout stands now. The safety net for a webhook that never came. */
  fetchPayout(id: string): Promise<GatewayPayout & { reference: string }>;
}

export const toPaise = (rupees: number) => Math.round(rupees * 100);
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const hmac = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");

export class DisabledGateway implements Gateway {
  readonly mode = "razorpay" as const;
  readonly keyId = "";
  readonly payouts = false;
  constructor(private readonly reason: string) {}
  async createOrder(_input: { amountRupees: number; receipt: string; notes: Record<string, string> }): Promise<GatewayOrder> { throw new Error(this.reason); }
  verifySignature(_orderId: string, _paymentId: string, _signature: string): boolean { return false; }
  async fetchPayment(_paymentId: string): Promise<GatewayPayment> { throw new Error(this.reason); }
  async refund(_paymentId: string, _amountRupees: number, _notes: Record<string, string>, _idempotencyKey?: string): Promise<GatewayRefund> { throw new Error(this.reason); }
  async refundsOf(_paymentId: string): Promise<(GatewayRefund & { note: string })[]> { return []; }
  verifyWebhook(_rawBody: string, _signature: string): boolean { return false; }
  async payoutUpi(_input: { amountRupees: number; vpa: string; name: string; reference: string }): Promise<GatewayPayout> { throw new Error(this.reason); }
  async fetchPayout(_id: string): Promise<GatewayPayout & { reference: string }> { throw new Error(this.reason); }
}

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
  readonly payouts = false;
  async payoutUpi(): Promise<GatewayPayout> {
    throw new Error("Automatic payouts are not switched on.");
  }
  async fetchPayout(): Promise<GatewayPayout & { reference: string }> {
    throw new Error("Automatic payouts are not switched on.");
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
    private readonly accountNumber = "",
  ) {}
  get payouts() {
    return this.accountNumber !== "";
  }
  private async call<T>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
    const res = await this.http(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: {
        authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64")}`,
        "content-type": "application/json",
        ...extra,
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
  async paymentsOfOrder(orderId: string): Promise<GatewayPayment[]> {
    const r = await this.call<{ items?: { id: string; order_id: string; amount: number; status: string; method: string }[] }>(
      "GET",
      `/orders/${encodeURIComponent(orderId)}/payments`,
    );
    return (r.items ?? []).map((p) => ({ id: p.id, orderId: p.order_id, amountPaise: p.amount, status: p.status, method: p.method }));
  }
  async refund(paymentId: string, amountRupees: number, notes: Record<string, string>, idempotencyKey?: string): Promise<GatewayRefund> {
    const r = await this.call<{ id: string; status: string }>(
      "POST",
      `/payments/${encodeURIComponent(paymentId)}/refund`,
      { amount: toPaise(amountRupees), speed: "normal", notes },
      idempotencyKey ? { "X-Refund-Idempotency": idempotencyKey } : {},
    );
    return { id: r.id, status: r.status };
  }
  async refundsOf(paymentId: string) {
    const r = await this.call<{ items?: { id: string; status: string; notes?: { ref?: string } }[] }>("GET", `/payments/${encodeURIComponent(paymentId)}/refunds?count=100`);
    return (r.items ?? []).map((x) => ({ id: x.id, status: x.status, note: x.notes?.ref ?? "" }));
  }
  /**
   * RazorpayX: make (or reuse) a contact and a UPI fund account, then pay out. The idempotency key is our withdrawal id,
   * so a retry after a timeout returns the same payout instead of paying twice.
   */
  async payoutUpi(i: { amountRupees: number; vpa: string; name: string; reference: string }): Promise<GatewayPayout> {
    if (!this.payouts) throw new Error("Automatic payouts are not switched on.");
    const paise = toPaise(i.amountRupees);
    if (paise < 100) throw new Error("Amount must be at least ₹1.");
    const contact = await this.call<{ id: string }>("POST", "/contacts", { name: i.name.slice(0, 50) || "SaaraKaam worker", type: "vendor", reference_id: `c_${i.reference}`.slice(0, 40) });
    const fund = await this.call<{ id: string }>("POST", "/fund_accounts", { contact_id: contact.id, account_type: "vpa", vpa: { address: i.vpa } });
    const p = await this.call<{ id: string; status: string; utr?: string | null; failure_reason?: string | null; status_details?: { description?: string } }>(
      "POST",
      "/payouts",
      { account_number: this.accountNumber, fund_account_id: fund.id, amount: paise, currency: "INR", mode: "UPI", purpose: "payout", queue_if_low_balance: false, reference_id: i.reference.slice(0, 40), narration: "SaaraKaam wallet" },
      { "X-Payout-Idempotency": i.reference },
    );
    return { id: p.id, status: p.status, utr: p.utr ?? "", failureReason: p.failure_reason ?? p.status_details?.description ?? "" };
  }
  async fetchPayout(id: string): Promise<GatewayPayout & { reference: string }> {
    if (!this.payouts) throw new Error("Automatic payouts are not switched on.");
    const p = await this.call<{ id: string; status: string; reference_id?: string; utr?: string | null; failure_reason?: string | null; status_details?: { description?: string } }>(
      "GET",
      `/payouts/${encodeURIComponent(id)}`,
    );
    return { id: p.id, status: p.status, reference: p.reference_id ?? "", utr: p.utr ?? "", failureReason: p.failure_reason ?? p.status_details?.description ?? "" };
  }
  /** Razorpay signs the exact raw request body with the webhook secret. */
  verifyWebhook(rawBody: string, signature: string) {
    return typeof signature === "string" && safeEqual(hmac(this.webhookSecret, rawBody), signature);
  }
}

export function makeGateway(c: { keyId: string; keySecret: string; webhookSecret: string; accountNumber?: string }): Gateway {
  return c.keyId ? new RazorpayGateway(c.keyId, c.keySecret, c.webhookSecret, undefined, c.accountNumber ?? "") : new DemoGateway();
}
/** Test helper: what the browser would send after a real payment. */
export const signPayment = (secret: string, orderId: string, paymentId: string) => hmac(secret, `${orderId}|${paymentId}`);
export const signWebhook = (secret: string, raw: string) => hmac(secret, raw);
