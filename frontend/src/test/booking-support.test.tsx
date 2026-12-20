import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingSupport } from "@/components/admin/booking-support";
import { PaymentRecheck } from "@/components/admin/payment-recheck";

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: mocks.api }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

afterEach(() => {
  cleanup();
  mocks.api.mockReset();
});

const view = {
  booking: {
    id: "bk_1",
    status: "Awaiting payment",
    service: "Tap repair",
    provider: "Ravi",
    date: "2026-12-21",
    time: "10:00",
    city: "Nagpur",
    area: "Dharampeth",
    address: "12 Test Lane",
    mapsUrl: "",
    servicePrice: 300,
    fee: 29,
    advance: 50,
    total: 79,
    balance: 0,
    method: "",
    txn: "",
    orderId: "order_1",
    createdAt: "2026-12-20T10:00:00.000Z",
    updatedAt: "2026-12-20T10:00:00.000Z",
    risk: null,
  },
  people: {
    customer: { id: "u1", name: "Asha", phone: "98•••••210" },
    worker: { id: "w1", name: "Ravi", phone: "" },
    visitor: null,
  },
  payments: [],
  activity: [],
  notes: [],
  gateway: "razorpay",
};

describe("booking support view", () => {
  it("keeps the number masked until a reason is given, then shows it", async () => {
    mocks.api.mockImplementation(async (path: string) =>
      path.endsWith("/support") ? view : { phone: "9876543210" },
    );
    render(<BookingSupport bookingId="bk_1" />);
    expect(await screen.findByText("98•••••210")).toBeTruthy();
    expect(screen.queryByText("9876543210")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show number" }));
    const show = screen.getByRole("button", { name: "Show" }) as HTMLButtonElement;
    expect(show.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Reason for showing the number"), {
      target: { value: "Customer called support" },
    });
    expect(show.disabled).toBe(false);
    fireEvent.click(show);
    expect(await screen.findByText("9876543210")).toBeTruthy();
    expect(mocks.api).toHaveBeenCalledWith(
      "/admin/bookings/bk_1/reveal-contact",
      expect.objectContaining({
        method: "POST",
        body: { who: "customer", reason: "Customer called support" },
      }),
    );
  });

  it("offers the Razorpay re-check only when real payments are on", async () => {
    mocks.api.mockResolvedValue({ ...view, gateway: "demo" });
    render(<BookingSupport bookingId="bk_1" />);
    await screen.findByText("Tap repair", { exact: false });
    expect(screen.queryByRole("button", { name: "Check with Razorpay" })).toBeNull();
  });
});

describe("payment re-check", () => {
  it("sends the booking and the pasted payment id, and shows the answer", async () => {
    mocks.api.mockResolvedValue({
      verdict: "stray",
      action: "none",
      message: "Money was taken, but this booking is no longer waiting for payment.",
      razorpay: {
        id: "pay_abc123",
        status: "captured",
        amount: 79,
        orderId: "order_1",
        method: "upi",
      },
      booking: null,
    });
    render(<PaymentRecheck bookingId="bk_1" />);
    fireEvent.change(screen.getByLabelText("Razorpay payment id"), {
      target: { value: " pay_abc123 " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check with Razorpay" }));
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    expect(screen.getByRole("status").textContent).toContain("no longer waiting for payment");
    expect(mocks.api).toHaveBeenCalledWith(
      "/admin/payments/recheck",
      expect.objectContaining({ body: { bookingId: "bk_1", paymentId: "pay_abc123" } }),
    );
  });
});
