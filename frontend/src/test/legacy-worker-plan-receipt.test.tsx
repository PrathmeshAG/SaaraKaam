import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Payment } from "@/lib/payments";
import { ReceiptSheet } from "@/components/pages/payments";

const mocks = vi.hoisted(() => ({
  state: {
    profile: { name: "Ravi", phone: "9876543210", email: "ravi@test.in" },
    adminSettings: { supportEmail: "" },
  },
}));

vi.mock("@/lib/demo-state", () => ({
  useDemoState: () => ({ state: mocks.state }),
}));

const payment = (overrides: Partial<Payment> = {}): Payment => ({
  id: "worker-plan-payment",
  kind: "worker-plan",
  ref: "worker-1",
  label: "Mistri plan · 3 customers",
  amount: 129,
  gst: 19.68,
  method: "UPI",
  status: "Paid",
  at: "2026-10-27T10:00:00.000Z",
  orderId: "order_worker_plan",
  paymentId: "pay_worker_plan",
  note: "Paid through Razorpay.",
  ...overrides,
});

describe("worker-plan receipt tax precision", () => {
  it("renders two decimal places for a new payment with saved baseAmount", () => {
    render(<ReceiptSheet p={payment({ baseAmount: 109.32 })} />);

    expect(screen.getByText("Taxable value")).toBeInTheDocument();
    expect(screen.getByText("₹109.32")).toBeInTheDocument();
    expect(screen.getByText("GST included (18%)")).toBeInTheDocument();
    expect(screen.getByText("₹19.68")).toBeInTheDocument();
  });

  it("renders two decimal places for a legacy payment without baseAmount", () => {
    const legacyPayment = payment();
    expect(legacyPayment.baseAmount).toBeUndefined();

    expect(() => render(<ReceiptSheet p={legacyPayment} />)).not.toThrow();
    expect(screen.getByText("Taxable value")).toBeInTheDocument();
    expect(screen.getByText("₹109.32")).toBeInTheDocument();
    expect(screen.getByText("GST included (18%)")).toBeInTheDocument();
    expect(screen.getByText("₹19.68")).toBeInTheDocument();
  });
});
