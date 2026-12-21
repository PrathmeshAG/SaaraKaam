import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentRecheck } from "@/components/admin/payment-recheck";
import { WorkerSupport } from "@/components/admin/worker-support";

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: mocks.api }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

afterEach(() => {
  cleanup();
  mocks.api.mockReset();
});

const stray = (canRefund: boolean) => ({
  verdict: "stray",
  action: "none",
  message: "Money was taken, but this booking is no longer waiting for payment.",
  razorpay: {
    id: "pay_abc12345",
    status: "captured",
    amount: 79,
    orderId: "order_1",
    method: "upi",
  },
  booking: { id: "bk_1", status: "Cancelled", total: 79, orderId: "order_1", txn: "" },
  canRefund,
});

describe("refunding an unused payment", () => {
  const check = async (canRefund: boolean) => {
    mocks.api.mockImplementation(async (path: string) =>
      path === "/admin/payments/recheck"
        ? stray(canRefund)
        : { ok: true, amount: 79, status: "Refunded", already: false },
    );
    render(<PaymentRecheck bookingId="bk_1" />);
    fireEvent.click(screen.getByRole("button", { name: "Check with Razorpay" }));
    await screen.findByRole("status");
  };

  it("asks for a reason and a second click, then sends the refund once", async () => {
    await check(true);
    const first = screen.getByRole("button", { name: /Refund/ }) as HTMLButtonElement;
    expect(first.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Reason for the refund"), {
      target: { value: "Customer paid after it expired" },
    });
    expect(first.disabled).toBe(false);
    fireEvent.click(first);
    expect(mocks.api).not.toHaveBeenCalledWith("/admin/payments/refund-stray", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: /Yes, refund/ }));
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith(
        "/admin/payments/refund-stray",
        expect.objectContaining({
          method: "POST",
          body: {
            bookingId: "bk_1",
            paymentId: "pay_abc12345",
            reason: "Customer paid after it expired",
          },
        }),
      ),
    );
    expect(await screen.findByText(/was sent back to the customer/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Refund/ })).toBeNull();
  });

  it("changing the reason asks again before sending", async () => {
    await check(true);
    fireEvent.change(screen.getByLabelText("Reason for the refund"), {
      target: { value: "Customer paid after it expired" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Refund/ }));
    expect(screen.getByRole("button", { name: /Yes, refund/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Reason for the refund"), {
      target: { value: "Customer paid after it expired, twice" },
    });
    expect(screen.queryByRole("button", { name: /Yes, refund/ })).toBeNull();
  });

  it("only tells a non-owner to ask an owner", async () => {
    await check(false);
    expect(screen.getByText(/Only an owner can send this payment back/)).toBeTruthy();
    expect(screen.queryByLabelText("Reason for the refund")).toBeNull();
  });
});

const workerView = (canChangePhone: boolean) => ({
  worker: {
    id: "w1",
    ownerId: "u1",
    name: "Ravi",
    trade: "plumber",
    headline: "",
    city: "Nagpur",
    area: "Dharampeth",
    status: "Live",
    reason: "",
    verified: true,
    accepting: true,
    createdAt: "2026-10-01T10:00:00.000Z",
    plan: "",
    planLeft: 0,
    proUntil: "",
    leadCredits: 4,
    rating: 4.5,
    reviews: 2,
    jobsDone: 3,
    failedJobs: 0,
    noShows: 0,
    jobPrices: {},
    dayRate: 0,
    workingDays: "Every day",
    hours: "9 AM – 7 PM",
    photo: "",
    portfolioCount: 0,
  },
  contact: { accountPhone: "98•••••210", listedPhone: "98•••••211", email: "r•••@x.in" },
  wallet: { balance: 0, payouts: [] },
  bookings: [],
  bookingsByStatus: {},
  verification: null,
  notes: [],
  canAdjustCredits: false,
  canChangePhone,
});

describe("changing a worker's phone number", () => {
  it("is not offered to anyone but owners", async () => {
    mocks.api.mockResolvedValue(workerView(false));
    render(<WorkerSupport workerId="w1" />);
    await screen.findByText("Summary");
    expect(screen.queryByLabelText("New phone number")).toBeNull();
  });

  it("needs the number twice, a reason and a second click, and then sends it", async () => {
    mocks.api.mockImplementation(async (path: string) =>
      path.endsWith("/support") ? workerView(true) : { ok: true },
    );
    render(<WorkerSupport workerId="w1" />);
    const first = await screen.findByLabelText("New phone number");
    const again = screen.getByLabelText("New phone number again");
    const reason = screen.getByLabelText("Reason for changing the number");
    const change = screen.getByRole("button", { name: "Change number" }) as HTMLButtonElement;
    expect(change.disabled).toBe(true);
    fireEvent.change(first, { target: { value: "9700000001" } });
    fireEvent.change(reason, { target: { value: "Lost SIM, confirmed by call" } });
    expect(change.disabled).toBe(true); // the second entry does not match yet
    fireEvent.change(again, { target: { value: "9700000002" } });
    expect(change.disabled).toBe(true);
    fireEvent.change(again, { target: { value: "9700000001" } });
    expect(change.disabled).toBe(false);
    fireEvent.change(first, { target: { value: "5700000001" } }); // must start with 6 to 9
    fireEvent.change(again, { target: { value: "5700000001" } });
    expect(change.disabled).toBe(true);
    fireEvent.change(first, { target: { value: "9700000001" } });
    fireEvent.change(again, { target: { value: "9700000001" } });
    fireEvent.click(change);
    expect(mocks.api).not.toHaveBeenCalledWith("/admin/workers/w1/change-phone", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Yes, change the number" }));
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith(
        "/admin/workers/w1/change-phone",
        expect.objectContaining({
          method: "POST",
          body: {
            target: "listedPhone",
            phone: "9700000001",
            confirmPhone: "9700000001",
            reason: "Lost SIM, confirmed by call",
          },
        }),
      ),
    );
  });
});
