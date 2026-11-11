import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  FileText,
  Flag,
  History,
  LayoutDashboard,
  MapPinned,
  ShieldCheck,
  Settings,
  Tags,
  RefreshCw,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import { PageFrame } from "@/components/sabkaam-shell";
import { useDemoState } from "@/lib/demo-state";
import { useAdminWho } from "@/lib/admin-auth";
import { SignOutButton } from "./admin-gate";

const GROUPS = [
  {
    title: "Overview",
    items: [
      { to: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
      { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
  {
    title: "Operations",
    items: [
      { to: "/admin/bookings", label: "Bookings", icon: CalendarCheck },
      { to: "/admin/disputes", label: "Complaints", icon: AlertTriangle },
      { to: "/admin/listings", label: "Listings", icon: ClipboardCheck },
      { to: "/admin/businesses", label: "Businesses", icon: Building2 },
      { to: "/admin/reports", label: "Reports", icon: Flag },
      { to: "/admin/fraud", label: "Fraud checks", icon: ShieldCheck },
    ],
  },
  {
    title: "People",
    items: [
      { to: "/admin/users", label: "People", icon: Users },
      { to: "/admin/workers", label: "Workers", icon: Wrench },
    ],
  },
  {
    title: "Money",
    items: [
      { to: "/admin/payments", label: "Payments", icon: Wallet },
      { to: "/admin/money", label: "Payouts & accounts", icon: Wallet },
    ],
  },
  {
    title: "Content",
    items: [
      { to: "/admin/categories", label: "Categories", icon: Tags },
      { to: "/admin/areas", label: "Service areas", icon: MapPinned },
      { to: "/admin/legal", label: "Legal & careers", icon: FileText },
    ],
  },
  {
    title: "System",
    items: [
      { to: "/admin/team", label: "Team", icon: ShieldCheck },
      { to: "/admin/audit", label: "Activity log", icon: History },
      { to: "/admin/settings", label: "Settings", icon: Settings },
    ],
  },
] as const;

/** Staff data is loaded once and then only when this is pressed, so the database is not read all day. */
function SyncButton() {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(() => new Date());
  useEffect(() => {
    const done = () => {
      setBusy(false);
      setLast(new Date());
    };
    window.addEventListener("sabkaam:admin-synced", done);
    return () => window.removeEventListener("sabkaam:admin-synced", done);
  }, []);
  return (
    <button
      type="button"
      className="admin-sync"
      aria-label="Sync admin data"
      title="Sync latest data"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        window.setTimeout(() => setBusy(false), 8000);
        window.dispatchEvent(new Event("sabkaam:admin-token"));
      }}
    >
      <RefreshCw size={16} className={busy ? "animate-spin" : ""} />
      <small>
        {busy
          ? "Syncing…"
          : `Synced ${last.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`}
      </small>
    </button>
  );
}

export function AdminLayout() {
  const who = useAdminWho();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { state, reviewQueue, openReports, pendingSuggestions, pendingWorkers } = useDemoState();
  const openDisputes =
    (state.adminLive
      ? state.adminDisputes
      : state.bookings.filter((b) => b.status === "Disputed")
    ).filter((b) => b.issueStatus === "Open").length +
    (state.adminLive ? state.adminFlagged.length : 0);
  const badge = (to: string) =>
    to === "/admin/disputes"
      ? openDisputes
      : to === "/admin/workers"
        ? pendingWorkers
        : to === "/admin/listings"
          ? reviewQueue
          : to === "/admin/reports"
            ? openReports
            : to === "/admin/categories"
              ? pendingSuggestions
              : 0;
  return (
    <PageFrame
      wide
      eyebrow="Staff only"
      title="Admin"
      description="Approve workers and jobs, watch payments and bookings, and set prices."
      action={
        <span className="flex items-center gap-2">
          <SyncButton />
          {who && (
            <small className="text-muted-foreground">
              {who.name} · {who.role}
            </small>
          )}
          <SignOutButton />
        </span>
      }
    >
      <div className="admin-shell">
        <aside className="admin-side">
          <nav className="admin-nav" aria-label="Admin sections">
            {GROUPS.map((group) => (
              <div key={group.title} className="admin-group">
                <span className="admin-group-title">{group.title}</span>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    "exact" in item && item.exact
                      ? pathname === item.to
                      : pathname === item.to || pathname.startsWith(`${item.to}/`);
                  const count = badge(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`admin-nav-link ${active ? "is-active" : ""}`}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                      {count > 0 && <span className="admin-nav-count">{count}</span>}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>
        <div className="admin-body">
          <Outlet />
        </div>
      </div>
    </PageFrame>
  );
}
