import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminMoney } from "@/components/admin/money-accounts";
import { WalletCard } from "@/components/workers/wallet-card";

const mocks = vi.hoisted(() => ({
  wallet: {
    balance: 500,
    minWithdrawal: 300,
    fee: 11.8,
    payouts: [],
  } as {
    balance: number;
    minWithdrawal: number;
    fee: number;
    payouts: { id: string; amount: number; fee: number; net: number; upi: string; status: string; at: string; note: string }[];
  },
  adminWallet: { payouts: [], payoutsAuto: false } as {
    payouts: {
      id: string; userId: string; workerName: string; amount: number; fee: number; gst?: number;
      net: number; upi: string; status: string; requestedAt: string; note: string;
    }[];
    payoutsAuto: boolean;
  },
}));

vi.mock("@/lib/sync-extras", () => ({
  useExtra: (key: string) => key === "wallet" ? mocks.wallet : key === "admin:wallet" ? mocks.adminWallet : undefined,
}));
vi.mock("@/lib/demo-state", () => ({
  useDemoState: () => ({ state: { workRequests: [] } }),
}));
vi.mock("@/lib/sabkaam", () => ({
  formatINR: (amount: number) => `₹${amount}`,
}));
vi.mock("@/lib/api", () => ({
  api: vi.fn(),
  ApiError: class ApiError extends Error {},
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/components/illustration", () => ({
  Illustration: () => null,
}));
vi.mock("@/components/pages/shared", () => ({
  EmptyState: ({ title }: { title: string }) => <p>{title}</p>,
  Time: () => <span>Today</span>,
}));

describe("payout fee presentation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.wallet = { balance: 500, minWithdrawal: 300, fee: 11.8, payouts: [] };
    mocks.adminWallet = { payouts: [], payoutsAuto: false };
  });

  it("shows the payout fee and amount received before the worker confirms", () => {
    render(<WalletCard />);
    fireEvent.change(screen.getByLabelText("Your UPI ID"), { target: { value: "worker@okbank" } });

    const preview = screen.getByText(/Payout fee:/);
    expect(preview.textContent).toContain("₹11.8");
    expect(preview.textContent).toContain("You receive:");
    expect(preview.textContent).toContain("₹488.2");
    const withdraw = screen.getByRole("button", { name: "Withdraw Funds →" });
    expect(Boolean(preview.compareDocumentPosition(withdraw) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it("shows the full requested amount when the admin sets the payout fee to zero", () => {
    mocks.wallet = { balance: 500, minWithdrawal: 300, fee: 0, payouts: [] };
    render(<WalletCard />);
    fireEvent.change(screen.getByLabelText("Your UPI ID"), { target: { value: "worker@okbank" } });

    const preview = screen.getByText(/Payout fee:/);
    expect(preview.textContent).toContain("₹0");
    expect(preview.textContent).toContain("You receive:");
    expect(preview.textContent).toContain("₹500");
  });

  it("renders legacy payout rows as one fee without changing their stored net", () => {
    mocks.adminWallet = {
      payouts: [{
        id: "legacy-payout", userId: "worker-1", workerName: "Legacy Worker", amount: 300,
        fee: 10, gst: 1.8, net: 288.2, upi: "worker@okbank", status: "Requested",
        requestedAt: "2026-01-01T00:00:00.000Z", note: "",
      }],
      payoutsAuto: false,
    };
    render(<AdminMoney />);
    expect(screen.getByText(/Payout fee ₹11.8/)).toBeInTheDocument();
    expect(screen.getByText(/pay ₹288.2 to worker@okbank/)).toBeInTheDocument();
  });
});
