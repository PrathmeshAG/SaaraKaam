import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForgiveFailedJob } from "@/components/admin/forgive-failed-job";
import { PaymentFunnel } from "@/components/admin/payment-funnel";
import { AdminWorkers } from "@/components/admin/workers";
import { seedWorkers, visitCharge, type Worker } from "@/lib/workers";

const dispatch = vi.hoisted(() => vi.fn());
const live = vi.hoisted(() => ({ workers: [] as Worker[] }));
vi.mock("@/lib/demo-state", () => ({
  nowIso: () => "2026-12-20T10:00:00.000Z",
  useDemoState: () => ({ state: { adminLive: true, adminWorkers: live.workers, workers: live.workers }, dispatch }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/admin/id-checks", () => ({ IdChecks: () => null }));
vi.mock("@/components/admin/edit-worker-profile", () => ({ AdminEditWorkerProfile: () => null }));
const base = { ...seedWorkers()[0]!, status: "Live" as const, jobsDone: 21, rating: 4.5, reviews: 18 };

describe("visit charge breakdown for staff", () => {
  beforeEach(() => dispatch.mockClear());
  it("shows the charge and why it is what it is, including the reliability deduction", () => {
    live.workers = [{ ...base, failedJobs: 9 }];
    render(<AdminWorkers />);
    expect(screen.getByText("₹50")).toBeTruthy();
    expect(screen.getByText(/Reliability/)).toBeTruthy();
    expect(screen.getByText(/success rate 70% \(21 done, 9 failed\)/)).toBeTruthy();
  });
  it("shows the full charge and no deduction for a clean record", () => {
    live.workers = [{ ...base, failedJobs: 0 }];
    render(<AdminWorkers />);
    expect(screen.getByText(`₹${visitCharge({ ...base, failedJobs: 0 })}`)).toBeTruthy();
    expect(screen.queryByText(/Reliability/)).toBeNull();
  });
});
describe("forgive failed job", () => {
  beforeEach(() => dispatch.mockClear());
  it("is hidden when the worker has no failed jobs", () => {
    const { container } = render(<ForgiveFailedJob worker={{ ...base, failedJobs: 0 }} />);
    expect(container.textContent).toBe("");
  });
  it("needs a reason before it sends anything, then sends the count and the reason", () => {
    render(<ForgiveFailedJob worker={{ ...base, failedJobs: 4 }} />);
    fireEvent.click(screen.getByRole("button", { name: /Forgive failed job/ }));
    const go = screen.getByRole("button", { name: "Forgive" }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("How many failed jobs to forgive"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Reason for forgiving"), { target: { value: "Hospital emergency" } });
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    expect(dispatch).toHaveBeenCalledWith({ type: "forgiveFailedJob", id: base.id, count: 2, note: "Hospital emergency", at: "2026-12-20T10:00:00.000Z" });
  });
});
describe("payment funnel", () => {
  const data = { from: "2026-12-14", days: 7, asked: 40, accepted: 30, paid: 18, completed: 12, unpaid: 6, waiting: 6, noReply: 5, declined: 5 };
  it("shows each step as a share of the one before, and the payment drop-off", () => {
    render(<PaymentFunnel data={data} />);
    expect(screen.getByText(/75% of requests/)).toBeTruthy();
    expect(screen.getByText(/60% of accepted/)).toBeTruthy();
    expect(screen.getByText(/25% of customers whose worker accepted did not pay \(6 of 24\)/)).toBeTruthy();
    expect(screen.queryByText(/fewer than 30/)).toBeNull();
  });
  it("says plainly when there is nothing yet, and warns about small numbers", () => {
    const { rerender } = render(<PaymentFunnel data={{ ...data, asked: 0, accepted: 0, paid: 0, completed: 0, unpaid: 0, waiting: 0, noReply: 0, declined: 0 }} />);
    expect(screen.getByText(/No bookings counted yet/)).toBeTruthy();
    rerender(<PaymentFunnel data={{ ...data, asked: 10, accepted: 4, paid: 2, completed: 1, unpaid: 1, waiting: 1 }} />);
    expect(screen.getByText(/fewer than 30/)).toBeTruthy();
  });
});
