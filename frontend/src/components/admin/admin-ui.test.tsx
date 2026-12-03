import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminLayout } from "@/components/admin/admin-shell";
import { AdminOverview } from "@/components/admin/overview";

const mockState = vi.hoisted(() => ({
  state: {
    adminLive: true,
    adminDisputes: [],
    adminFlagged: [],
    adminTickets: [],
    tickets: [],
    listings: [],
    users: [],
    bookings: [],
    platformBookings: [],
    adminSettings: { platformCharge: 49 },
    audit: [],
    adminGateway: null,
    adminUsage: null,
  },
  reviewQueue: 0,
  openReports: 0,
  pendingSuggestions: 0,
  pendingWorkers: 0,
}));

vi.mock("@/lib/demo-state", () => ({ useDemoState: () => mockState }));
vi.mock("@/lib/admin-auth", () => ({
  useAdminWho: () => ({ name: "Asha Admin", email: "asha@example.test", role: "owner" }),
}));
vi.mock("./admin-gate", () => ({ SignOutButton: () => <button type="button">Sign out</button> }));
vi.mock("@/components/motion", () => ({ CountUp: ({ value }: { value: number }) => <>{value}</> }));
vi.mock("@/components/pages/shared", () => ({
  Time: () => <span>Just now</span>,
}));
vi.mock("@/lib/sabkaam", () => ({ formatINR: (value: number) => `₹${value}` }));
vi.mock("@tanstack/react-router", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
  return {
    Link: ({ children, to, ...props }: { children?: ReactNode; to?: string; [key: string]: unknown }) =>
      React.createElement("a", { ...props, href: to || "#" }, children),
    Outlet: () => React.createElement("div", { "data-testid": "admin-route-content" }, "Route content"),
    useRouterState: (options: { select: (state: { location: { pathname: string } }) => unknown }) => options.select({ location: { pathname: "/admin" } }),
  };
});

describe("enterprise admin UI", () => {
  beforeEach(() => {
    mockState.state = {
      adminLive: true,
      adminDisputes: [],
      adminFlagged: [],
      adminTickets: [],
      tickets: [],
      listings: [],
      users: [],
      bookings: [],
      platformBookings: [],
      adminSettings: { platformCharge: 49 },
      audit: [],
      adminGateway: null,
      adminUsage: null,
    };
  });

  it("renders the grouped enterprise navigation, breadcrumb, search and admin profile", () => {
    render(<AdminLayout />);
    expect(screen.getByText("SaaraKaam")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Admin navigation" })).toBeInTheDocument();
    expect(screen.getByText("Workspace")).toBeInTheDocument();
    expect(screen.getByText("Operations")).toBeInTheDocument();
    expect(screen.getByText("Finance")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Search admin pages" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Admin profile menu" })).toBeInTheDocument();
    expect(screen.getByText("Route content")).toBeInTheDocument();
  });

  it("filters global navigation search results without changing route behavior", () => {
    render(<AdminLayout />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search admin pages" }), { target: { value: "workers" } });
    expect(screen.getByRole("listbox", { name: "Matching pages" })).toHaveTextContent("Workers");
    expect(within(screen.getByRole("listbox", { name: "Matching pages" })).queryByRole("link", { name: "Bookings" })).not.toBeInTheDocument();
  });

  it("renders dashboard metrics from the current state and shows the operational queues", () => {
    render(<AdminOverview />);
    expect(screen.getByText("People")).toBeInTheDocument();
    expect(screen.getByText("Live listings")).toBeInTheDocument();
    expect(screen.getByText("Bookings")).toBeInTheDocument();
    expect(screen.getByText("Platform charges")).toBeInTheDocument();
    expect(screen.getByText("Needs your attention")).toBeInTheDocument();
    expect(screen.getByText("Complaints to decide")).toBeInTheDocument();
    expect(screen.getByText("Listings to review")).toBeInTheDocument();
  });
});
