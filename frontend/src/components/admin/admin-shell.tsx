import { SosAlerts } from "@/components/safety/sos-alerts";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  AlertTriangle, BarChart3, Building2, CalendarCheck, ChevronDown, ChevronRight,
  ClipboardCheck, FileText, Flag, History, LayoutDashboard, MapPinned, Menu,
  RefreshCw, Search, Settings, ShieldCheck, Tags, Trash2, Users, Wallet, Wrench, X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useDemoState } from "@/lib/demo-state";
import { useAdminWho } from "@/lib/admin-auth";
import { SignOutButton } from "./admin-gate";
import { allBookings } from "@/lib/store";
import { tradeOf } from "@/lib/workers";

const GROUPS = [
  { title: "Workspace", items: [
    { to: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
    { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  ]},
  { title: "Operations", items: [
    { to: "/admin/bookings", label: "Bookings", icon: CalendarCheck },
    { to: "/admin/disputes", label: "Complaints", icon: AlertTriangle },
    { to: "/admin/listings", label: "Listings", icon: ClipboardCheck },
    { to: "/admin/businesses", label: "Businesses", icon: Building2 },
    { to: "/admin/reports", label: "Reports", icon: Flag },
    { to: "/admin/fraud", label: "Fraud checks", icon: ShieldCheck },
  ]},
  { title: "People", items: [
    { to: "/admin/users", label: "People", icon: Users },
    { to: "/admin/deleted-accounts", label: "Deleted accounts", icon: Trash2 },
    { to: "/admin/workers", label: "Workers", icon: Wrench },
  ]},
  { title: "Finance", items: [
    { to: "/admin/payments", label: "Payments", icon: Wallet },
    { to: "/admin/pricing", label: "Worker plan pricing", icon: Tags },
    { to: "/admin/money", label: "Payouts & accounts", icon: Wallet },
  ]},
  { title: "Configuration", items: [
    { to: "/admin/categories", label: "Categories", icon: Tags },
    { to: "/admin/areas", label: "Service areas", icon: MapPinned },
    { to: "/admin/legal", label: "Legal & careers", icon: FileText },
  ]},
  { title: "Administration", items: [
    { to: "/admin/team", label: "Team", icon: ShieldCheck },
    { to: "/admin/audit", label: "Activity log", icon: History },
    { to: "/admin/settings", label: "Settings", icon: Settings },
  ]},
] as const;

function SyncButton() {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(() => new Date());
  useEffect(() => {
    const done = () => { setBusy(false); setLast(new Date()); };
    window.addEventListener("sabkaam:admin-synced", done);
    return () => window.removeEventListener("sabkaam:admin-synced", done);
  }, []);
  return (
    <button type="button" className="admin-sync" aria-label="Sync admin data" title="Sync latest data"
      disabled={busy} onClick={() => {
        setBusy(true);
        window.setTimeout(() => setBusy(false), 8000);
        window.dispatchEvent(new Event("sabkaam:admin-token"));
      }}>
      <RefreshCw size={15} className={busy ? "animate-spin" : ""} />
      <span>{busy ? "Syncing…" : `Synced ${last.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`}</span>
    </button>
  );
}

export function AdminLayout() {
  const who = useAdminWho();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { state, adminSync, reviewQueue, openReports, pendingSuggestions, pendingWorkers } = useDemoState();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const openDisputes = (state.adminLive ? state.adminDisputes : []).filter((b) => b.issueStatus === "Open").length
    + (state.adminLive ? state.adminFlagged.length : 0);
  const badge = (to: string) => to === "/admin/disputes" ? openDisputes
    : to === "/admin/workers" ? pendingWorkers
    : to === "/admin/listings" ? reviewQueue
    : to === "/admin/reports" ? openReports
    : to === "/admin/categories" ? pendingSuggestions : 0;
  const navItems = useMemo(() => GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g.title }))), []);
  const term = search.trim().toLowerCase();
  const workerMatches = state.adminLive ? state.adminWorkers
    .filter((w) => (w.name + " " + w.city + " " + w.area + " " + (tradeOf(w.trade)?.label ?? w.trade)).toLowerCase().includes(term))
    .slice(0, 5)
    .map((w) => ({ key: "worker-" + w.id, title: w.name, detail: (tradeOf(w.trade)?.label ?? w.trade) + " · " + w.area + ", " + w.city, to: "/admin/workers", kind: "Worker" })) : [];
  const bookingMatches = state.adminLive ? allBookings(state)
    .filter((b) => (b.customer + " " + b.service + " " + b.provider + " " + b.id).toLowerCase().includes(term))
    .slice(0, 5)
    .map((b) => ({ key: "booking-" + b.id, title: b.service + " · " + b.customer, detail: b.provider + " · " + b.status, to: "/admin/bookings", kind: "Booking" })) : [];
  const searchResults = term ? [...workerMatches, ...bookingMatches].slice(0, 7) : [];
  const active = navItems.find((i) => ("exact" in i && i.exact ? pathname === i.to : pathname === i.to || pathname.startsWith(i.to + "/")));
  const crumbs = pathname.split("/").filter(Boolean).map((part) => part === "admin" ? "Admin" : part.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));
  const first = who?.name?.trim().split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase() || "AD";
  useEffect(() => {
    document.title = `${active?.label || "Overview"} | SaaraKaam Admin`;
  }, [active?.label]);

  return (
    <div className="admin-root admin-enterprise">
      <a className="admin-skip" href="#admin-main">Skip to content</a>
      <aside className={`admin-sidebar ${mobileOpen ? "is-open" : ""}`} aria-label="Admin sidebar">
        <div className="admin-brand">
          <span className="admin-brand-mark">S</span>
          <span><strong>SaaraKaam</strong><small>ADMIN CONSOLE</small></span>
          <button className="admin-mobile-close" type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={19}/></button>
        </div>
        <nav className="admin-nav" aria-label="Admin navigation">
          {GROUPS.map((group) => (
            <div key={group.title} className="admin-group">
              <span className="admin-group-title">{group.title}</span>
              {group.items.map((item) => {
                const Icon = item.icon;
                const selected = "exact" in item && item.exact ? pathname === item.to : pathname === item.to || pathname.startsWith(item.to + "/");
                const count = state.adminLive ? badge(item.to) : 0;
                return <Link key={item.to} to={item.to} onClick={() => setMobileOpen(false)}
                  className={`admin-nav-link ${selected ? "is-active" : ""}`} aria-current={selected ? "page" : undefined}>
                  <Icon size={17} strokeWidth={1.8}/><span>{item.label}</span>
                  {count > 0 && <span className="admin-nav-count">{count}</span>}
                </Link>;
              })}
            </div>
          ))}
        </nav>
        <div className="admin-sidebar-foot">
          <span className="admin-secure-dot"/><span>Secure staff workspace</span>
        </div>
      </aside>
      {mobileOpen && <button className="admin-mobile-scrim" type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)}/>}
      <div className="admin-main-column">
        <header className="admin-topbar">
          <div className="admin-topbar-leading">
            <button className="admin-menu-trigger" type="button" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={20}/></button>
            <div className="admin-breadcrumbs" aria-label="Breadcrumb">
              {crumbs.map((crumb, index) => <span key={index}>{index > 0 && <ChevronRight size={13}/>}<span className={index === crumbs.length - 1 ? "current" : ""}>{crumb}</span></span>)}
            </div>
          </div>
          <div className="admin-topbar-search">
            <div className="admin-global-search">
              <Search size={16}/>
              <input aria-label="Search loaded workers and bookings" placeholder="Search workers or bookings…" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => {
                if (e.key === "Enter" && searchResults[0]) { window.location.assign(searchResults[0].to); setSearch(""); }
                if (e.key === "Escape") setSearch("");
              }}/>
              <kbd>↵</kbd>
              {term && <div className="admin-search-results" role="listbox" aria-label="Matching workers and bookings">
                {searchResults.length ? searchResults.map((item) => <Link key={item.key} to={item.to} role="option" onClick={() => setSearch("")}><span>{item.title}<small>{item.detail}</small></span><em>{item.kind}</em></Link>) : <p>{state.adminLive ? "No loaded workers or bookings match." : "Live admin data is not available in demo mode."}</p>}
              </div>}
            </div>
          </div>
          <div className="admin-topbar-actions">
            <SyncButton/>
            <div className="admin-profile-menu">
              <button type="button" className="admin-profile-trigger" aria-label="Admin profile menu" onClick={(e) => {
                const menu = e.currentTarget.nextElementSibling as HTMLElement | null;
                if (menu) menu.hidden = !menu.hidden;
              }}>
                <span className="admin-avatar">{first}</span><span className="admin-profile-copy"><strong>{who?.name || "Administrator"}</strong><small>{who?.role || "Staff"}</small></span><ChevronDown size={15}/>
              </button>
              <div className="admin-profile-dropdown" hidden><div><strong>{who?.name || "Administrator"}</strong><small>{who?.role || "Staff account"}</small></div><SignOutButton/></div>
            </div>
          </div>
        </header>
        <main id="admin-main" className="admin-content" tabIndex={-1}>
          <div className="admin-page-heading">
            <div><span className="admin-eyebrow">SAARAKAAM / OPERATIONS</span><h1>{active?.label || "Admin"}</h1><p>{active?.label === "Overview" ? "A clear view of platform activity and operational priorities." : `Manage ${(active?.label || "workspace").toLowerCase()} and review the latest platform activity.`}</p></div>
            <span className="admin-page-context"><span className="admin-live-indicator"/>{state.adminLive ? "Live data" : "Demo workspace"}</span>
          </div>
          <div className="admin-body">
            {adminSync.loading && !adminSync.loaded ? (
              <section className="admin-loading-state" aria-label="Loading admin data" aria-busy="true">
                <div className="admin-skeleton-grid">{[1,2,3,4].map((n) => <span key={n} className="admin-skeleton-card"><i/><i/><i/></span>)}</div>
                <div className="admin-skeleton-panel"><i/><i/><i/><i/><i/></div>
              </section>
            ) : adminSync.error && !adminSync.loaded ? (
              <section className="admin-fetch-error" role="alert">
                <strong>We couldn’t load admin data</strong><p>{adminSync.error}</p>
                <button type="button" onClick={() => window.dispatchEvent(new Event("sabkaam:admin-token"))}>Try again</button>
              </section>
            ) : (
              <>
                {adminSync.error && <div className="admin-stale-warning" role="status">Latest refresh failed: {adminSync.error}. Showing the last successfully loaded data. <button type="button" onClick={() => window.dispatchEvent(new Event("sabkaam:admin-token"))}>Retry</button></div>}
                <SosAlerts />
                <Outlet/>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
