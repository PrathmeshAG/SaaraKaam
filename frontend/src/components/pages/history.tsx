import { BrandLoader } from "@/components/brand-loader";
import { Link } from "@tanstack/react-router";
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
      <div className="filter-tabs" role="tablist">
        {(["All", "Active", "Done", "Closed"] as Tab[]).map((t) => (
          <Button
            key={t}
            role="tab"
            aria-selected={tab === t}
            size="sm"
            variant={tab === t ? "default" : "outline"}
            onClick={() => setTab(t)}
          >
            {t}
          </Button>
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
        <ul className="grid gap-3">
          {rows.map((b) => (
            <li key={b.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  {b.service} · {b.provider}
                </strong>
                <StatusChip status={b.status} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {refCode("BK", b.id)} · {b.date}, {b.time} · booked{" "}
                <Time iso={b.createdAt} mode="date" />
              </p>
              <p className="mt-1 text-sm">
                Platform fee {formatINR(b.fee)} · Visit charge {formatINR(b.advance)} · Paid{" "}
                {formatINR(b.total)}
                {b.status === "Completed" && b.metOnly
                  ? " · Meet done, worker kept the visit charge"
                  : ""}
              </p>
              <Button asChild size="sm" variant="outline" className="mt-2">
                <Link to="/bookings/$bookingId" params={{ bookingId: b.id }}>
                  View
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </PageFrame>
  );
}
