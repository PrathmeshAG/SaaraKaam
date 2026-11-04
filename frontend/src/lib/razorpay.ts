// The real Razorpay checkout (used only when the server says it has Razorpay keys).
// The browser never decides a payment is good: it hands Razorpay's answer to the server, which checks the signature.
import { api } from "@/lib/api";
import type { PaymentMethod } from "@/lib/payments";

type Order = {
  mode: "demo" | "razorpay";
  keyId: string;
  orderId: string;
  amount: number;
  free: boolean;
};
type RzpOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: "INR";
  name: string;
  description: string;
  prefill: { name?: string; email?: string; contact?: string };
  theme: { color: string };
  handler: (r: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => void;
  modal: { ondismiss: () => void };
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
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  }));

export type RazorpayOutcome =
  | { kind: "demo" }
  | { kind: "paid"; method: PaymentMethod; orderId: string; paymentId: string; signature: string }
  | { kind: "dismissed" }
  | { kind: "failed"; reason: string };

/** Asks the server for an order, opens Razorpay, and returns what Razorpay said. "demo" means the server has no keys. */
export async function startRazorpay(
  bookingId: string,
  title: string,
  who: { name: string; email: string; phone: string },
): Promise<RazorpayOutcome> {
  const order = await api<Order>(`/bookings/${bookingId}/order`, { body: {} });
  if (order.mode !== "razorpay" || order.free) return { kind: "demo" };
  if (!(await loadScript()) || !window.Razorpay)
    return { kind: "failed", reason: "Could not load the payment window. Check your internet." };
  return new Promise<RazorpayOutcome>((resolve) => {
    const rz = new window.Razorpay!({
      key: order.keyId,
      order_id: order.orderId,
      amount: Math.round(order.amount * 100),
      currency: "INR",
      name: "SaaraKaam",
      description: title,
      prefill: { name: who.name, email: who.email, ...(who.phone ? { contact: who.phone } : {}) },
      theme: { color: "#0f766e" },
      handler: (r) =>
        resolve({
          kind: "paid",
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
