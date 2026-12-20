import { AdminDataTable } from "@/components/admin/data-table";
import { Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CountUp } from "@/components/motion";
import { ConfirmDialog, StatusChip, Time } from "@/components/pages/shared";
import { BookingSupport } from "@/components/admin/booking-support";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BookingStatus, PlatformBooking } from "@/lib/admin-data";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { ProofGallery } from "@/components/workers/lifecycle";
import { formatINR, refCode } from "@/lib/sabkaam";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { allBookings } from "@/lib/store";

const STATUSES: ("All" | BookingStatus)[] = [
  "All",
  "Awaiting payment",
  "Requested",
  "Confirmed",
  "Quote sent",
  "In progress",
  "Awaiting confirmation",
  "Disputed",
  "Completed",
  "Cancelled",
  "Declined",
  "Expired",
];

export function AdminBookings() {
  const { state, dispatch } = useDemoState();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [cancelling, setCancelling] = useState<PlatformBooking | null>(null);
  const [viewing, setViewing] = useState<PlatformBooking | null>(null);
  const all = state.adminLive ? allBookings(state) : [];
  const disputes = state.adminLive ? state.adminDisputes : [];
  const rows = all.filter(
    (b) =>
      `${b.customer} ${b.service} ${b.provider} ${b.id}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (status === "All" || b.status === status),
  );
  const set = (b: PlatformBooking, next: BookingStatus) => {
    dispatch({ type: "setBookingStatus", id: b.id, status: next, at: nowIso(), actor: "admin" });
    toast.success(`Booking ${b.id.slice(-6)} marked ${next.toLowerCase()}`);
  };
  const value = all
    .filter((b) => b.status === "Completed" || b.status === "Confirmed")
    .reduce((sum, b) => sum + b.total, 0);

  return (
    <section className="admin-card">
      <div className="admin-stat-grid compact-stats">
        <span>
          <small>Total bookings</small>
          <strong>
            <CountUp value={all.length} />
          </strong>
        </span>
        <span>
          <small>Confirmed or done</small>
          <strong>
            <CountUp
              value={all.filter((b) => b.status === "Confirmed" || b.status === "Completed").length}
            />
          </strong>
        </span>
        <span>
          <small>{state.adminLive ? "Booked value" : "Booked value"}</small>
          <strong>
            <CountUp value={value} format={formatINR} />
          </strong>
        </span>
        <span>
          <small>Cancelled</small>
          <strong>
            <CountUp value={all.filter((b) => b.status === "Cancelled").length} />
          </strong>
        </span>
      </div>
      <div className="admin-toolbar">
        <label className="search-field">
          <Search size={16} />
          <Input
            aria-label="Search bookings"
            placeholder="Search customer, service or provider"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          aria-label="Filter by status"
          className="settings-select"
          value={status}
          onChange={(event) => setStatus(event.target.value as typeof status)}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === "All" ? "All statuses" : s}
            </option>
          ))}
        </select>
      </div>
      <AdminDataTable label="Bookings">
        <table className="data-table">
          <thead>
            <tr>
              <th>Booking</th>
              <th>Customer</th>
              <th>Provider</th>
              <th>When</th>
              <th>Platform fee</th>
              <th>Visit charge</th>
              <th>Total</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td>
                  <strong>{b.service}</strong>
                  <small className="cell-sub">
                    {refCode("BK", b.id)} · <Time iso={b.createdAt} mode="date" />
                  </small>
                </td>
                <td>
                  {b.customer}
                  {b.mine && <span className="you-tag">you</span>}
                </td>
                <td>{b.provider}</td>
                <td>
                  {b.date}, {b.time}
                </td>
                <td>{b.fee === undefined ? "-" : formatINR(b.fee)}</td>
                <td>{b.advance === undefined ? "-" : formatINR(b.advance)}</td>
                <td>{formatINR(b.total)}</td>
                <td>
                  <StatusChip status={b.status} />
                </td>
                <td className="row-actions">
                  <Button size="sm" variant="outline" onClick={() => setViewing(b)}>
                    View
                  </Button>
                  {b.status === "Confirmed" && (
                    <Button size="sm" variant="outline" onClick={() => set(b, "Completed")}>
                      Mark done
                    </Button>
                  )}
                  {(b.status === "Requested" || b.status === "Confirmed") && (
                    <Button size="sm" variant="ghost" onClick={() => setCancelling(b)}>
                      Cancel
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="table-empty">
                  No bookings match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </AdminDataTable>
      {disputes.length > 0 && (
        <section className="mt-6" aria-label="Open disputes">
          <h2 className="mb-2 text-base font-semibold">
            Open complaints (decide them on the Complaints page too)
          </h2>
          <div className="grid gap-3">
            {disputes.map((b) => (
              <article key={b.id} className="rounded-xl border border-border bg-card p-4 text-sm">
                <strong>
                  {b.service} · {b.provider}
                </strong>
                <p className="mt-1">Customer says: “{b.issueReason}”</p>
                {b.workerNote && (
                  <p className="text-muted-foreground">Worker says: “{b.workerNote}”</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Paid {formatINR(b.total)} · final price{" "}
                  {formatINR(b.finalAmount || b.servicePrice)} · {b.daysTaken || "—"} day(s)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <ProofGallery title="Before" photos={b.proofBefore} />
                  <ProofGallery title="After" photos={b.proofAfter} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      dispatch({
                        type: "resolveDispute",
                        id: b.id,
                        at: nowIso(),
                        outcome: "refund",
                        note: "Refund after review.",
                      })
                    }
                  >
                    Refund customer
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      dispatch({
                        type: "resolveDispute",
                        id: b.id,
                        at: nowIso(),
                        outcome: "release",
                        note: "Work accepted after review.",
                      })
                    }
                  >
                    Work is fine, pay worker
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      <Dialog open={Boolean(viewing)} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {viewing ? `${viewing.service} · ${refCode("BK", viewing.id)}` : ""}
            </DialogTitle>
          </DialogHeader>
          {viewing && (
            <div className="grid gap-3 text-sm">
              <p>
                {viewing.customer} → {viewing.provider} · {viewing.date}, {viewing.time}
              </p>
              <p>
                Platform fee {formatINR(viewing.fee ?? 0)} · Visit charge{" "}
                {formatINR(viewing.advance ?? 0)} · Paid total {formatINR(viewing.total)}
                {viewing.released ? ` · Released to worker ${formatINR(viewing.released)}` : ""}
              </p>
              <ol className="grid gap-2 border-l-2 border-border pl-4">
                {(viewing.events ?? []).map((e, i) => (
                  <li key={`${e.at}-${i}`}>
                    <strong>{e.label}</strong>
                    <small className="block text-muted-foreground">
                      <Time iso={e.at} mode="date" />
                    </small>
                  </li>
                ))}
                {(viewing.events ?? []).length === 0 && <li>No steps recorded.</li>}
              </ol>
              {state.adminLive && <BookingSupport bookingId={viewing.id} />}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={Boolean(cancelling)}
        onOpenChange={(open) => !open && setCancelling(null)}
        title="Cancel this booking?"
        description={
          cancelling?.mine
            ? "The demo user is notified in the app."
            : "This is a sample booking from another person."
        }
        confirmLabel="Cancel booking"
        destructive
        onConfirm={() => cancelling && set(cancelling, "Cancelled")}
      />
    </section>
  );
}
