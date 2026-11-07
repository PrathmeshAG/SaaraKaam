import { describe, expect, it } from "vitest";
import { proofOf } from "../lib/server-sync";

describe("payment proof sent to the server", () => {
  it("is empty for a practice payment, so a demo server is not confused", () => {
    expect(proofOf(undefined)).toEqual({});
    expect(proofOf({ orderId: "o", paymentId: "p" })).toEqual({});
  });
  it("carries exactly Razorpay's three values after a real payment", () => {
    expect(proofOf({ orderId: "order_1", paymentId: "pay_1", signature: "sig" })).toEqual({
      razorpay_order_id: "order_1",
      razorpay_payment_id: "pay_1",
      razorpay_signature: "sig",
    });
  });
});
