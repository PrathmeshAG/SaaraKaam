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
  gst: 0,
  method: "UPI",
  status: "Paid",
  at: "2026-10-27T10:00:00.000Z",
  orderId: "order_worker_plan",
  paymentId: "pay_worker_plan",
  note: "Paid through Razorpay.",
  ...overrides,
});

describe("payment receipts without GST breakdown", () => {
  it("renders the item and total paid for a new payment record", () => {
    render(<ReceiptSheet p={payment({ baseAmount: 129 })} />);

    expect(screen.getByText("Mistri plan · 3 customers")).toBeInTheDocument();
    expect(screen.getByText("Total paid")).toBeInTheDocument();
    expect(screen.getByText("₹129")).toBeInTheDocument();
    expect(screen.queryByText(/GST|Taxable value/i)).not.toBeInTheDocument();
  });

  it("renders a legacy payment with stored GST fields without crashing or exposing GST", () => {
    const legacyPayment = payment({ gst: 19.68 });
    expect(legacyPayment.baseAmount).toBeUndefined();

    expect(() => render(<ReceiptSheet p={legacyPayment} />)).not.toThrow();
    expect(screen.getByText("Mistri plan · 3 customers")).toBeInTheDocument();
    expect(screen.getByText("Total paid")).toBeInTheDocument();
    expect(screen.getByText("₹129")).toBeInTheDocument();
    expect(screen.queryByText(/GST|Taxable value/i)).not.toBeInTheDocument();
  });
});
