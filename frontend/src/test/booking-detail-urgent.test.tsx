import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initialState, type AppState } from "@/lib/store";

let current: AppState;
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={String(to)}>{children}</a>,
  useNavigate: () => () => undefined,
}));
vi.mock("@/lib/demo-state", () => ({
  nowIso: () => new Date().toISOString(),
  useDemoState: () => ({
    state: current,
    dispatch: () => undefined,
    openConversation: () => "c1",
    isBusy: () => false,
    busyFor: () => false,
  }),
}));

import { BookingDetailPage } from "@/components/pages/booking-detail";

const base = () => {
  const s = initialState();
  s.signedIn = true;
  return s;
};
const masked = (over: Record<string, unknown>) => ({
  id: "urgent_x",
  groupId: "g_urgent_x",
  workerId: "",
  workerOwnerId: "",
  provider: "Finding the best available worker",
  customerId: "u-you",
  service: "Plumber",
  status: "Requested",
  urgent: true,
  address: "12 Ring Road",
  area: "Dharampeth",
  city: "Nagpur",
  date: "2026-12-01",
  time: "ASAP",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  events: [],
  ...over,
});

afterEach(cleanup);

describe("the booking page for an urgent request nobody has accepted", () => {
  it("shows the finding-a-worker spinner while it waits (the page is not empty)", () => {
    current = { ...base(), bookings: [masked({})] as never };
    const { container } = render(<BookingDetailPage bookingId="urgent_x" />);
    expect(container.textContent).toMatch(/Finding the best worker near you/);
    expect(container.querySelector(".finding-radar")).not.toBeNull();
  });

  it("stops the spinner and says so plainly when no one is left", () => {
    current = { ...base(), bookings: [masked({ status: "Expired" })] as never };
    const { container } = render(<BookingDetailPage bookingId="urgent_x" />);
    expect(container.textContent).toMatch(/No one is available right now/);
    expect(container.querySelector(".finding-radar")).toBeNull();
  });

  it("opens under the id the form sent even when the booking continues under another id", () => {
    current = { ...base(), bookings: [masked({ id: "urgent_x-2" })] as never };
    const { container } = render(<BookingDetailPage bookingId="urgent_x" />);
    expect(container.textContent).not.toMatch(/couldn.t find that booking/i);
    expect(screen.queryByText(/Booking not found/i)).toBeNull();
  });
});
