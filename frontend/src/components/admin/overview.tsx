import { Link } from "@tanstack/react-router";
import { ArrowRight, CalendarCheck, ClipboardCheck, Flag, LifeBuoy, Tags, Users, Wallet } from "lucide-react";
import { CountUp } from "@/components/motion";
import { Time } from "@/components/pages/shared";
import { useDemoState } from "@/lib/demo-state";
import { formatINR } from "@/lib/sabkaam";
import { allBookings, type AppState } from "@/lib/store";
import { isPrioritySupportTicket } from "@/lib/support-priority";

export function AdminOverview() {
  const { state, reviewQueue, openReports, pendingSuggestions } = useDemoState();
  const ticketRows = state.adminLive ? state.adminTickets : state.tickets;
  const bookings = allBookings(state);
  const live = state.listings.filter((l) => l.status === "Live").length;
  // The platform charge of every booking a customer has paid for (sample bookings use the current charge).
  const revenue =
    state.bookings
      .filter((b) => b.txn !== "" && b.status !== "Cancelled" && b.status !== "Disputed")
      .reduce((sum, b) => sum + b.fee, 0) +
    state.platformBookings.filter((b) => b.status === "Completed" || b.status === "Confirmed")
      .length *
      state.adminSettings.platformCharge;
  const kpis = [
    {
      label: "People",
      icon: Users,
      value: state.users.length,
      foot: `${state.users.filter((u) => u.status === "Active").length} active`,
    },
    { label: "Live listings", icon: ClipboardCheck, value: live, foot: `${state.listings.length} in total` },
    {
      label: "Bookings",
      icon: CalendarCheck,
      value: bookings.length,
      foot: `${bookings.filter((b) => b.status === "Confirmed").length} confirmed`,
    },
    {
      label: "Platform charges",
      icon: Wallet,
      value: revenue,
      foot: state.adminLive ? "From real bookings" : "Demo estimate",
      money: true,
    },
  ];
  const openDisputes = (
    state.adminLive ? state.adminDisputes : state.bookings.filter((b) => b.status === "Disputed")
  ).filter((b) => b.issueStatus === "Open").length +
    (state.adminLive ? (state.adminFlagged?.length ?? 0) : 0);
  const queues = [
    {
      to: "/admin/disputes",
      icon: Flag,
      title: "Complaints to decide",
      action: "Resolve",
      count: openDisputes,
      text: "A customer reported a problem after the work. Refund, or pay the worker.",
    },
    {
      to: "/admin/listings",
      icon: ClipboardCheck,
      title: "Listings to review",
      action: "Review",
      count: reviewQueue,
      text: "New and flagged posts waiting for a decision",
    },
    {
      to: "/admin/reports",
      icon: Flag,
      title: "Open reports",
      action: "Inspect",
      count: openReports,
      text: "Safety and quality reports from readers",
    },
    {
      to: "/admin/categories",
      icon: Tags,
      title: "Category suggestions",
      action: "Review",
      count: pendingSuggestions,
      text: "New categories people asked for",
    },
    {
      to: "/admin/bookings",
      icon: CalendarCheck,
      title: "Unanswered bookings",
      action: "Follow up",
      count: bookings.filter((b) => b.status === "Requested").length,
      text: "Paid, waiting for the worker to reply",
    },
  ];

  return (
    <>
      <div className="admin-stat-grid admin-overview-grid" aria-label="Overview metrics">
        {kpis.map((kpi) => (
          <span key={kpi.label}>
            <small>{kpi.label}</small>
            <i className="admin-kpi-icon" aria-hidden="true"><kpi.icon size={17} /></i>
            <strong>
              <CountUp value={kpi.value} format={kpi.money ? formatINR : undefined} />
            </strong>
            <em>{kpi.foot}</em>
          </span>
        ))}
      </div>
      <div className="admin-two-col">
        <section className="admin-card">
          <h2>Needs your attention</h2>
          <p className="muted-text">Urgent operational tasks</p>
          <div className="queue-list">
            {queues.map((q) => {
              const Icon = q.icon;
              return (
                <Link key={q.to} to={q.to} className="queue-item">
                  <span className="queue-icon">
                    <Icon size={17} />
                  </span>
                  <span>
                    <strong>{q.title}</strong>
                    <small>{q.text}</small>
                  </span>
                  <span className={`queue-count ${q.count ? "has-items" : ""}`}>
                    {q.count} pending
                  </span>
                  <span className="queue-action">
                    {q.action} <ArrowRight size={14} />
                  </span>
                </Link>
              );
            })}
          </div>
          {ticketRows.length > 0 && (
            <div className="queue-item static">
              <span className="queue-icon">
                <LifeBuoy size={17} />
              </span>
              <span>
                <strong>Support requests</strong>
                <small>{ticketRows[0]?.subject}</small>
              </span>
              <span className="queue-count has-items">{ticketRows.length}</span>
            </div>
          )}
          {state.adminLive && (
            <a href="/admin/reports?ticketFilter=priority" className="queue-item">
              <span className="queue-icon"><LifeBuoy size={17} /></span>
              <span>
                <strong>Priority support waiting</strong>
                <small>Unanswered Premium and Pro requests</small>
              </span>
              <span className={`queue-count ${ticketRows.filter((t) => t.status === "Received" && isPrioritySupportTicket(t)).length ? "has-items" : ""}`}>
                {ticketRows.filter((t) => t.status === "Received" && isPrioritySupportTicket(t)).length}
              </span>
              <ArrowRight size={15} />
            </a>
          )}
        </section>
        <div className="admin-side-column">
        {state.adminUsage?.counted && (
          <section className="admin-card">
            <h2>Database &amp; Server Quota</h2>
            {(["reads", "writes"] as const).map((kind) => (
              <div key={kind} className="admin-quota-row">
                <p className="muted-text">
                  <span>
                    {kind === "reads" ? "Reads" : "Writes"}:{" "}
                    <strong>{state.adminUsage![kind].toLocaleString("en-IN")}</strong> of{" "}
                    {state.adminUsage!.limits[kind].toLocaleString("en-IN")} {kind}
                  </span>
                  <b>
                    {+((state.adminUsage![kind] / state.adminUsage!.limits[kind]) * 100).toFixed(1)}% used
                  </b>
                </p>
                <progress
                  max={state.adminUsage!.limits[kind]}
                  value={Math.min(state.adminUsage!.limits[kind], state.adminUsage![kind])}
                  aria-label={`${kind} quota used`}
                />
              </div>
            ))}
            <p className="muted-text">
              This server's own count, not official Firebase usage.
              {state.adminUsage.percent >= 70 && " Close to the limit: check Firebase usage."}
            </p>
          </section>
        )}
        <section className="admin-card">
          <h2>Recent Platform Activity</h2>
          {state.audit.length === 0 ? (
            <p className="muted-text">No admin decisions have been recorded yet.</p>
          ) : <ol className="audit-list">
            {state.audit.slice(0, 8).map((entry) => (
              <li key={entry.id}>
                <span>
                  <strong>{entry.action}</strong>
                  <small>
                    {entry.actor} · <Time iso={entry.at} mode="ago" />
                  </small>
                </span>
              </li>
            ))}
          </ol>}
        </section>
        </div>
      </div>
      {state.adminGateway && <PaymentsHealth g={state.adminGateway} />}
      {!state.adminLive && (
        <section className="admin-card admin-howto">
          <h2>Try the whole loop</h2>
          <ol>
            <li>As the demo user, book a worker under Book a worker.</li>
            <li>
              Come back to{" "}
              <Link to="/admin/listings" className="text-link">
                Listings
              </Link>{" "}
              and approve or reject it.
            </li>
            <li>
              Open{" "}
              <Link to="/notifications" className="text-link">
                Notifications
              </Link>{" "}
              and{" "}
              <Link to="/jobs" className="text-link">
                Find work
              </Link>{" "}
              to see the result.
            </li>
          </ol>
        </section>
      )}
    </>
  );
}

/** Real money: on or off, test or live keys, and what Razorpay last said. Answers "why did my payment not reach Razorpay?". */
function PaymentsHealth({ g }: { g: NonNullable<AppState["adminGateway"]> }) {
  const when = (iso: string) => (iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "not since the server started");
  const problem =
    g.mode === "demo"
      ? "Razorpay keys are missing on the server, so NO real payment can happen. Add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET."
      : g.keys === "test"
        ? "The server uses TEST keys (rzp_test_…). Payments will show only in the Razorpay TEST dashboard, and no real money moves."
        : !g.webhook
          ? "The webhook secret is missing. A payment whose browser callback is lost will not be completed."
          : g.lastError
            ? `Razorpay refused the last order: ${g.lastError}`
            : "";
  return (
    <section className="admin-card admin-payment-health">
      <h2>Payments health</h2>
      <p className={problem ? "admin-payment-warning" : "admin-payment-ok"} role={problem ? "alert" : undefined}>
        {problem || "Razorpay is switched on with live keys."}
      </p>
      <dl className="mt-2 grid gap-1 text-sm">
        <div>Mode: <strong>{g.mode === "razorpay" ? `Razorpay (${g.keys} keys)` : "Demo (no money)"}</strong></div>
        <div>Webhook secret: <strong>{g.webhook ? "set" : "missing"}</strong> · Payouts: <strong>{g.payouts ? "on" : "off"}</strong></div>
        <div>Last order created: {when(g.lastOrderAt)}</div>
        <div>Last payment captured: {when(g.lastPaymentAt)}</div>
        <div>Last Razorpay webhook: {when(g.lastWebhookAt)}</div>
        {g.lastError && <div>Last error: {g.lastError} ({when(g.lastErrorAt)})</div>}
      </dl>
    </section>
  );
}
