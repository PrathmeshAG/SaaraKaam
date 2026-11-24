import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, StatusChip, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ListingKind, ListingRecord, ListingStatus } from "@/lib/admin-data";
import { nowIso, useDemoState } from "@/lib/demo-state";

const TABS = ["Needs review", "Live", "Rejected & removed", "All"] as const;
type Tab = (typeof TABS)[number];
const inTab = (l: ListingRecord, tab: Tab) =>
  tab === "All" ||
  (tab === "Needs review"
    ? l.status === "Pending review" || l.status === "Flagged"
    : tab === "Live"
      ? l.status === "Live"
      : ["Rejected", "Removed", "Closed"].includes(l.status));

export function AdminListings() {
  const { state, dispatch } = useDemoState();
  const [tab, setTab] = useState<Tab>("Needs review");
  const [kind, setKind] = useState<"All" | ListingKind>("All");
  const [query, setQuery] = useState("");
  const [reasonFor, setReasonFor] = useState<{
    listing: ListingRecord;
    status: ListingStatus;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  const liveListings = state.adminLive ? state.listings : [];
  const rows = liveListings
    .filter(
      (l) =>
        inTab(l, tab) &&
        (kind === "All" || l.kind === kind) &&
        `${l.title} ${l.owner} ${l.category}`.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const count = (t: Tab) => liveListings.filter((l) => inTab(l, t)).length;
  const decide = (listing: ListingRecord, status: ListingStatus, why = "") => {
    dispatch({ type: "moderateListing", id: listing.id, status, reason: why, at: nowIso() });
    toast.success(`“${listing.title}” → ${status.toLowerCase()}`);
  };
  const confirmReason = () => {
    if (!reasonFor) return;
    if (reason.trim().length < 5) {
      setReasonError("Add a short reason so the owner knows what to fix.");
      return;
    }
    decide(reasonFor.listing, reasonFor.status, reason.trim());
    setReasonFor(null);
    setReason("");
    setReasonError("");
  };
  const ask = (listing: ListingRecord, status: ListingStatus) => {
    setReasonFor({ listing, status });
    setReason("");
    setReasonError("");
  };
  const link = (l: ListingRecord) =>
    l.status !== "Live" ? null : l.kind === "Service" ? (
      <Button asChild variant="ghost" size="sm">
        <Link to="/services/$serviceId" params={{ serviceId: l.id }}>
          View
        </Link>
      </Button>
    ) : l.kind === "Job" || l.source === "user" ? (
      <Button asChild variant="ghost" size="sm">
        <Link to="/jobs/$jobId" params={{ jobId: l.id }}>
          View
        </Link>
      </Button>
    ) : null;

  return (
    <section className="admin-card">
      <div className="filter-tabs admin-tabs" role="tablist" aria-label="Listing queues">
        {TABS.map((item) => (
          <Button
            key={item}
            role="tab"
            aria-selected={tab === item}
            size="sm"
            variant={tab === item ? "default" : "outline"}
            onClick={() => setTab(item)}
          >
            {item} <span className="tab-count">{count(item)}</span>
          </Button>
        ))}
      </div>
      <div className="admin-toolbar">
        <label className="search-field">
          <Search size={16} />
          <Input
            aria-label="Search listings"
            placeholder="Search title, owner or category"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          aria-label="Filter by kind"
          className="settings-select"
          value={kind}
          onChange={(event) => setKind(event.target.value as typeof kind)}
        >
          <option value="All">All kinds</option>
          <option>Job</option>
          <option>Service</option>
          <option>Work post</option>
        </select>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title={tab === "Needs review" ? "The queue is clear." : "Nothing here."}
          text={
            tab === "Needs review"
              ? "No live listings are available yet. Sync to load current records."
              : "No listings match these filters."
          }
        />
      ) : (
        <div className="moderation-list">
          {rows.map((l) => (
            <article
              key={l.id}
              className={`moderation-card ${l.status === "Flagged" ? "is-flagged" : ""}`}
            >
              <div className="moderation-main">
                <div className="moderation-title">
                  <strong>{l.title}</strong>
                  <StatusChip status={l.status} />
                  {l.source === "user" && <span className="you-tag">demo user</span>}
                </div>
                <p>
                  {l.kind} · {l.owner} · {l.city} · {l.category} · {l.price} ·{" "}
                  <Time iso={l.createdAt} mode="ago" />
                </p>
                {l.description && <p className="moderation-desc">{l.description}</p>}
                {l.reason && <p className="reason">{l.reason}</p>}
              </div>
              <div className="moderation-actions">
                {link(l)}
                {(l.status === "Pending review" ||
                  l.status === "Flagged" ||
                  l.status === "Rejected") && (
                  <Button size="sm" onClick={() => decide(l, "Live")}>
                    Approve
                  </Button>
                )}
                {(l.status === "Pending review" || l.status === "Flagged") && (
                  <Button size="sm" variant="outline" onClick={() => ask(l, "Rejected")}>
                    Reject
                  </Button>
                )}
                {l.status === "Live" && (
                  <Button size="sm" variant="outline" onClick={() => ask(l, "Flagged")}>
                    Flag
                  </Button>
                )}
                {l.status === "Live" && (
                  <Button size="sm" variant="ghost" onClick={() => ask(l, "Removed")}>
                    Remove
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <Dialog open={Boolean(reasonFor)} onOpenChange={(open) => !open && setReasonFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reasonFor?.status === "Rejected"
                ? "Reject"
                : reasonFor?.status === "Flagged"
                  ? "Flag"
                  : "Remove"}{" "}
              “{reasonFor?.listing.title}”
            </DialogTitle>
            <DialogDescription>
              {reasonFor?.listing.source === "user"
                ? "The demo user will see this reason in a notification."
                : "The reason is saved to the admin log."}
            </DialogDescription>
          </DialogHeader>
          <label className="field-label" htmlFor="mod-reason">
            Reason
          </label>
          <Textarea
            id="mod-reason"
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={Boolean(reasonError)}
            placeholder="For example: pay details are unclear."
          />
          {reasonError && (
            <p className="form-error" role="alert">
              {reasonError}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReasonFor(null)}>
              Cancel
            </Button>
            <Button onClick={confirmReason}>Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
