// The ONE place the payment gateway is touched.
//
// Today `simulatePayment` pretends to be Razorpay in test mode. When the backend exists:
//   1. the server creates an order (amount in paise, receipt = booking id) and returns `order_id`;
//   2. replace `simulatePayment` with `new window.Razorpay({ key, order_id, handler, ... }).open()`;
//   3. send `razorpay_payment_id`, `razorpay_order_id`, `razorpay_signature` to the server and
//      verify the signature there before marking anything paid. Never trust the browser's "success".
// The checkout screen and the store do not change.

import { type PaymentMethod, isTestFailure, makeOrderId, makePaymentId } from "./payments";

export type CheckoutRequest = {
  /** Total in rupees. */
  amount: number;
  description: string;
};
export type CheckoutDetails = { method: PaymentMethod; value: string };
export type CheckoutResult =
  | { ok: true; method: PaymentMethod; orderId: string; paymentId: string; signature?: string }
  | { ok: false; method: PaymentMethod; orderId: string; paymentId: string; reason: string };

export const GATEWAY_MODE: "test" | "live" = "test";

export function simulatePayment(
  request: CheckoutRequest,
  details: CheckoutDetails,
  wait = 1600,
): Promise<CheckoutResult> {
  const orderId = makeOrderId();
  const paymentId = makePaymentId();
  return new Promise((resolve) => {
    window.setTimeout(() => {
      if (request.amount <= 0)
        return resolve({
          ok: false,
          method: details.method,
          orderId,
          paymentId,
          reason: "Amount must be more than ₹0.",
        });
      if (isTestFailure(details.method, details.value))
        return resolve({
          ok: false,
          method: details.method,
          orderId,
          paymentId,
          reason:
            details.method === "Card"
              ? "Your bank declined this card. No money was taken."
              : "The UPI request was declined. No money was taken.",
        });
      resolve({ ok: true, method: details.method, orderId, paymentId });
    }, wait);
  });
}
