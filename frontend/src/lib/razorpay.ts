// The real Razorpay checkout (used only when the server says it has Razorpay keys).
// The browser never decides a payment is good: it hands Razorpay's answer to the server, which checks the signature.
import { ApiError, api } from "@/lib/api";
import { clearExpiredAppSession, refreshAppSession } from "@/lib/firebase-auth";
import type { PaymentMethod } from "@/lib/payments";

type Order = {
  mode: "demo" | "razorpay";
  keyId: string;
  orderId: string;
  amount: number;
  free: boolean;
  /** The server's plain-words description of what is being paid for. */
  description?: string;
};
type RzpOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: "INR";
  name: string;
  description: string;
  prefill: { name?: string; email?: string; contact?: string };
  notes?: Record<string, string>;
  theme: { color: string };
  handler: (r: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => void;
  modal: { ondismiss: () => void };
  /** Puts UPI at the top of Razorpay's list. Everything else still follows. */
  config?: {
    display: {
      blocks: Record<string, { name: string; instruments: { method: string }[] }>;
      sequence: string[];
      preferences: { show_default_blocks: boolean };
    };
  };
};
declare global {
  interface Window {
    Razorpay?: new (o: RzpOptions) => {
      open(): void;
      on(ev: string, cb: (r: { error?: { description?: string } }) => void): void;
    };
  }
}

let loading: Promise<boolean> | null = null;
const loadScript = () =>
  (loading ??= new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement("script");
    let done = false;
    // A failed or stuck load must not be remembered: on a weak connection the next try can work.
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      if (!ok) {
        loading = null;
        s.remove();
      }
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), 20_000);
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => finish(true);
    s.onerror = () => finish(false);
    document.head.appendChild(s);
  }));

export type RazorpayOutcome =
  | { kind: "demo" }
  | { kind: "paid"; method: PaymentMethod; orderId: string; paymentId: string; signature: string }
  | { kind: "dismissed" }
  | { kind: "failed"; reason: string };

/** A purchase can also come back free: the server priced it at ₹0 (a free first job post), so there is nothing to pay. */
export type PurchaseOutcome = RazorpayOutcome | { kind: "free" };

export type PurchaseRequest = {
  kind: "lead-pack" | "worker-pro" | "job-listing" | "worker-plan";
  days?: 7 | 30;
  planId?: string;
};
type Who = { name: string; email: string; phone: string };

/** Opens Razorpay for an order the server already made, and returns what Razorpay said. */
async function openCheckout(order: Order, title: string, who: Who): Promise<RazorpayOutcome> {
  if (!(await loadScript()) || !window.Razorpay)
    return {
      kind: "failed",
      reason: "The payment window could not load because your internet is weak. Nothing was charged. Please try again.",
    };
  return new Promise<RazorpayOutcome>((resolve) => {
    const rz = new window.Razorpay!({
      key: order.keyId,
      order_id: order.orderId,
      amount: Math.round(order.amount * 100),
      currency: "INR",
      name: "SaaraKaam",
      description: order.description || title,
      // Razorpay shows these on its payment page and keeps them on the payment, so the dashboard names the payer.
      prefill: {
        name: who.name.trim() || who.email.split("@")[0] || "SaaraKaam user",
        ...(who.email ? { email: who.email } : {}),
        ...(who.phone.replace(/\D/g, "").slice(-10).length === 10 ? { contact: who.phone.replace(/\D/g, "").slice(-10) } : {}),
      },
      notes: { name: who.name, phone: who.phone, email: who.email },
      theme: { color: "#0f766e" },
      config: {
        display: {
          blocks: { upi: { name: "Pay with UPI", instruments: [{ method: "upi" }] } },
          sequence: ["block.upi"],
          preferences: { show_default_blocks: true },
        },
      },
      handler: (r) =>
        resolve({
          kind: "paid",
          // The server records the method Razorpay really saw; this is only a fallback label.
          method: "UPI",
          orderId: r.razorpay_order_id,
          paymentId: r.razorpay_payment_id,
          signature: r.razorpay_signature,
        }),
      modal: { ondismiss: () => resolve({ kind: "dismissed" }) },
    });
    rz.on("payment.failed", (r) =>
      resolve({
        kind: "failed",
        reason: r.error?.description ?? "The payment failed. No money was taken.",
      }),
    );
    rz.open();
  });
}

/** Booking payment: asks the server for an order, opens Razorpay. "demo" means the server has no keys. */
export async function startRazorpay(
  bookingId: string,
  title: string,
  who: Who,
): Promise<PurchaseOutcome> {
  // Making an order is safe to repeat (an unpaid order costs nothing), so a weak connection gets one more try.
  const order = await api<Order>(`/bookings/${bookingId}/order`, { body: {}, retries: 1, timeoutMs: 25_000 });
  // Credit can cover the whole amount: nothing to pay, so it is not "unavailable".
  if (order.free) return { kind: "free" };
  if (order.mode !== "razorpay") return { kind: "demo" };
  return openCheckout(order, title, who);
}

/** Recharge, Pro and job posts: the server prices the order, so the screen can never pay a different amount. */
export async function startPurchase(
  p: PurchaseRequest,
  title: string,
  who: Who,
): Promise<PurchaseOutcome> {
  const createOrder = () => api<Order>("/payments/order", { body: p, retries: 1, timeoutMs: 25_000 });
  let order: Order;
  const returnToLogin = async (): Promise<never> => {
    await clearExpiredAppSession();
    const next = typeof window === "undefined" ? "/worker?tab=pro" : window.location.pathname + window.location.search;
    if (typeof window !== "undefined") window.location.assign(`/welcome?next=${encodeURIComponent(next)}&session=expired`);
    throw new ApiError("Please log in again to continue. Your session has expired.", 401);
  };
  try {
    order = await createOrder();
  } catch (error) {
    // A 401 is rejected before order creation. Refresh the Firebase-backed app session, then retry once.
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    const refreshed = await refreshAppSession().catch(() => false);
    if (!refreshed) await returnToLogin();
    try {
      order = await createOrder();
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) await returnToLogin();
      throw retryError;
    }
  }
  if (order.free) return { kind: "free" };
  if (order.mode !== "razorpay") return { kind: "demo" };
  return openCheckout(order, title, who);
}
