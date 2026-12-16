import { BrandLoader } from "@/components/brand-loader";
import { Link } from "@tanstack/react-router";
import { CalendarDays, MapPin, ReceiptText } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState, StatusChip, Time } from "@/components/pages/shared";
import { PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { useDemoState } from "@/lib/demo-state";
import { formatINR, refCode } from "@/lib/sabkaam";

const ACTIVE = [
  "Awaiting payment",
  "Requested",
  "Confirmed",
  "Quote sent",
  "In progress",
  "Awaiting confirmation",
  "Disputed",
];
type Tab = "All" | "Active" | "Done" | "Closed";

/** Everything the customer has booked, newest first. */
export function HistoryPage() {
  const { state, ready } = useDemoState();
  const [tab, setTab] = useState<Tab>("All");
  const counts = useMemo(() => ({
    All: state.bookings.length,
    Active: state.bookings.filter((b) => ACTIVE.includes(b.status)).length,
    Done: state.bookings.filter((b) => b.status === "Completed").length,
    Closed: state.bookings.filter((b) => !ACTIVE.includes(b.status) && b.status !== "Completed").length,
  }), [state.bookings]);
  const rows = useMemo(() => {
    const all = [...state.bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return all.filter((b) =>
      tab === "All"
        ? true
        : tab === "Active"
          ? ACTIVE.includes(b.status)
          : tab === "Done"
            ? b.status === "Completed"
            : !ACTIVE.includes(b.status) && b.status !== "Completed",
    );
  }, [state.bookings, tab]);
  return (
    <PageFrame
      eyebrow="Customer"
      title="Booking history"
      description="All your bookings in one place."
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Booking summary">
        {(["All", "Active", "Done", "Closed"] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={`rounded-2xl border p-3 text-left transition-colors ${tab === t ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border bg-card hover:bg-muted/50"}`}
          >
            <span className="block text-xs font-medium text-muted-foreground">{t} bookings</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums">{counts[t]}</span>
          </button>
        ))}
      </div>
      {!ready ? (
        <BrandLoader variant="inline" label="Loading your bookings" />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No bookings here yet."
          text="Book a worker and it will show up here."
          action={
            <Button asChild>
              <Link to="/workers" search={{}}>
                Browse workers
              </Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-4">
          {rows.map((b) => (
            <li key={b.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 bg-muted/20 px-4 py-4 sm:px-5">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <CalendarDays size={20} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-semibold leading-snug">{b.service}</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">with {b.provider}</p>
                  </div>
                </div>
                <StatusChip status={b.status} />
              </div>
              <div className="grid gap-3 px-4 py-4 sm:grid-cols-2 sm:px-5">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CalendarDays size={15} className="shrink-0" />
                  <span>{b.date} · {b.time}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <MapPin size={15} className="shrink-0" />
                  <span className="min-w-0 truncate">{b.area}, {b.city}</span>
                  {b.addressLabel && <span className="inline-flex shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{b.addressLabel === "home" ? "Home" : b.addressLabel === "office" ? "Office" : "Other"}</span>}
                  {b.addressLabel === "other" && b.addressLabelNote && <span className="text-xs text-muted-foreground">{b.addressLabelNote}</span>}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <ReceiptText size={14} className="shrink-0" />
                  <span>{refCode("BK", b.id)} · Booked <Time iso={b.createdAt} mode="date" /></span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:justify-end">
                  <span>Platform {formatINR(b.fee)}</span>
                  <span>Visit {formatINR(b.advance)}</span>
                  <span className="font-semibold text-foreground">Paid {formatINR(b.total)}</span>
                </div>
              </div>
              {b.outstation && b.outstationMinimumAccepted && (b.outstationMinimumOrder ?? 0) > 0 && (
                <p className="mx-4 mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900 sm:mx-5">
                  Outstation booking. You accepted the minimum order of {formatINR(b.outstationMinimumOrder!)}.
                </p>
              )}
              {b.status === "Completed" && b.metOnly && (
                <p className="mx-4 mb-3 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground sm:mx-5">
                  {b.issueBy === "worker"
                    ? "Closed: you were not available when the worker came. The visit charge went to the worker."
                    : "Meeting completed. The worker retained the visit charge."}
                </p>
              )}
              <div className="flex justify-end border-t border-border/70 px-4 py-3 sm:px-5">
                <Button asChild size="sm">
                  <Link to="/bookings/$bookingId" params={{ bookingId: b.id }}>
                    View booking <span aria-hidden="true">→</span>
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </PageFrame>
  );
}
