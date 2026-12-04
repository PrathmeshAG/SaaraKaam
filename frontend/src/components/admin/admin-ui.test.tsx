import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminLayout } from "@/components/admin/admin-shell";
import { AdminOverview } from "@/components/admin/overview";
import { AdminDataTable } from "@/components/admin/data-table";
import { AdminAnalytics } from "@/components/admin/analytics";

const mockApi = vi.hoisted(() => vi.fn());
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
    adminWorkers: [] as { id: string; name: string; city: string; area: string; trade: string }[],
  },
  adminSync: { loading: false, loaded: false, error: null as string | null },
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
vi.mock("@/lib/api", () => ({ api: (...args: unknown[]) => mockApi(...args), apiEnabled: true, getAdminToken: () => "test-admin-token" }));
vi.mock("@/lib/store", () => ({ allBookings: (state: { platformBookings?: unknown[]; bookings?: unknown[] }) => state.platformBookings ?? state.bookings ?? [] }));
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
    mockApi.mockReset();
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
      adminWorkers: [],
    };
    mockState.adminSync = { loading: false, loaded: false, error: null };
  });

  it("renders the grouped enterprise navigation, breadcrumb, search and admin profile", () => {
    render(<AdminLayout />);
    expect(screen.getByText("SaaraKaam")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Admin navigation" })).toBeInTheDocument();
    expect(screen.getByText("Workspace")).toBeInTheDocument();
    expect(screen.getByText("Operations")).toBeInTheDocument();
    expect(screen.getByText("Finance")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Search loaded workers and bookings" })).toBeInTheDocument();
    expect(document.querySelector(".admin-root.admin-enterprise")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Admin profile menu" })).toBeInTheDocument();
    expect(screen.getByText("Route content")).toBeInTheDocument();
  });

  it("searches loaded workers and navigates to the matching admin screen", () => {
    mockState.state.adminWorkers = [{ id: "w1", name: "Arun Patil", city: "Nagpur", area: "Dighori", trade: "plumber" }];
    render(<AdminLayout />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search loaded workers and bookings" }), { target: { value: "Arun" } });
    const option = screen.getByRole("option", { name: /Arun Patil/ });
    expect(option.closest("a")).toHaveAttribute("href", "/admin/workers");
  });

  it("shows a skeleton while the initial admin dataset is loading", () => {
    mockState.adminSync = { loading: true, loaded: false, error: null };
    render(<AdminLayout />);
    expect(screen.getByRole("region", { name: "Loading admin data" })).toHaveAttribute("aria-busy", "true");
  });

  it("shows a retryable error when the initial admin dataset fails", () => {
    mockState.adminSync = { loading: false, loaded: false, error: "Network unavailable" };
    render(<AdminLayout />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn’t load admin data");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("sorts loaded table rows and paginates them client-side", () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({ name: "User " + (30 - index), age: 30 - index }));
    render(<AdminDataTable label="Test records"><table><thead><tr><th>Name</th><th>Age</th></tr></thead><tbody>
      {rows.map((row) => <tr key={row.name}><td>{row.name}</td><td>{row.age}</td></tr>)}
    </tbody></table></AdminDataTable>);
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(26);
    fireEvent.click(within(table).getByRole("button", { name: /Age/ }));
    expect(table.querySelector("tbody tr")?.textContent).toContain("1");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(table.querySelector("tbody tr")?.textContent).toContain("26");
    fireEvent.change(screen.getByRole("combobox", { name: "Rows per page in Test records" }), { target: { value: "50" } });
    expect(within(table).getAllByRole("row")).toHaveLength(31);
    fireEvent.change(screen.getByRole("textbox", { name: "Filter Test records" }), { target: { value: "User 2" } });
    expect(screen.getByText("11 records")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter Test records" }), { target: { value: "no-such-record" } });
    expect(screen.getByText("No records match your search.")).toBeInTheDocument();
  });

  it("shows analytics skeletons while its data request is pending", () => {
    mockApi.mockReturnValue(new Promise(() => {}));
    render(<AdminAnalytics />);
    expect(screen.getByRole("region", { name: "Loading analytics" })).toHaveAttribute("aria-busy", "true");
  });

  it("shows a retryable analytics error when the data request fails", async () => {
    mockApi.mockRejectedValueOnce(new Error("Analytics unavailable"));
    render(<AdminAnalytics />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Analytics could not be loaded"));
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
  it("renders Overview metrics in a responsive full-width grid", () => {
    render(<AdminOverview />);
    const grid = document.querySelector(".admin-overview-grid");
    expect(grid).toBeInTheDocument();
    expect(grid).toHaveAttribute("aria-label", "Overview metrics");
    expect(grid?.children).toHaveLength(4);
    expect(grid).toHaveClass("admin-stat-grid");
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
