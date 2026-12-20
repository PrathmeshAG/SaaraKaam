import { apiEnabled } from "@/lib/api";
import { Illustration, type Pic, jobPic } from "@/components/illustration";
import { Link, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, Clock3, Flag, Heart, MapPin, Star } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Art, EmptyArt } from "@/components/art";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { type Job, formatDate, formatINR, timeAgo } from "@/lib/sabkaam";
import { uid } from "@/lib/store";
import type { Report } from "@/lib/admin-data";

/** Times depend on the viewer's clock and timezone, so the server and browser can disagree. */
export function Time({ iso, mode = "clock" }: { iso: string; mode?: "clock" | "date" | "ago" }) {
  const text =
    mode === "date"
      ? formatDate(iso)
      : mode === "ago"
        ? timeAgo(iso)
        : new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  return <span suppressHydrationWarning>{text}</span>;
}

export type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
const TONES: Record<string, Tone> = {
  Live: "ok",
  Approved: "ok",
  Active: "ok",
  Confirmed: "ok",
  Completed: "ok",
  Resolved: "ok",
  Shortlisted: "ok",
  "Interview scheduled": "ok",
  Merged: "info",
  "Pending review": "warn",
  Pending: "warn",
  "Awaiting payment": "warn",
  Requested: "warn",
  Paid: "ok",
  Hired: "ok",
  Refunded: "info",
  Failed: "bad",
  Expired: "neutral",
  Open: "warn",
  Investigating: "info",
  "Under review": "info",
  "Application sent": "info",
  Received: "info",
  Flagged: "bad",
  Rejected: "bad",
  Removed: "bad",
  Suspended: "bad",
  Cancelled: "bad",
  Declined: "bad",
  "Not selected": "bad",
  High: "bad",
  Medium: "warn",
  Low: "neutral",
  Closed: "neutral",
  Withdrawn: "neutral",
  Dismissed: "neutral",
};
export const toneOf = (status: string): Tone => TONES[status] ?? "neutral";
export function StatusChip({ status, label }: { status: string; label?: string }) {
  return <span className={`status-chip chip-${toneOf(status)}`}>{label ?? status}</span>;
}

export function ComingSoonPage({
  title = "This feature is coming soon",
  description = "We’re getting this experience ready. Please check back soon.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="page-container py-10">
      <section className="mx-auto max-w-xl rounded-2xl border border-border bg-card px-6 py-10 text-center shadow-sm">
        <span className="mb-3 inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">Coming soon</span>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
      </section>
    </div>
  );
}

export function EmptyState({
  title,
  text,
  action,
  image,
}: {
  title: string;
  text: string;
  action?: ReactNode;
  image?: Pic;
}) {
  return (
    <div className="empty-state">
      {image ? (
        <Illustration name={image} className="mx-auto mb-3 h-40 w-full max-w-xs" />
      ) : (
        <span className="empty-state-art">
          <EmptyArt />
        </span>
      )}
      <h2>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  );
}

export function JobCard({ job, compact = false }: { job: Job; compact?: boolean }) {
  const { state, dispatch } = useDemoState();
  const pic = compact ? null : jobPic(job.category, job.title);
  const saved = state.savedJobs.includes(job.id);
  const applied = state.applications.some((a) => a.jobId === job.id && a.status !== "Withdrawn");
  return (
    <article className={`job-card ${compact ? "job-card-compact" : ""}`}>
      {pic ? (
        <Illustration name={pic} className="job-card-photo" />
      ) : (
        <Link
          to="/jobs/$jobId"
          params={{ jobId: job.id }}
          className={`item-art job-card-art ${job.tone}`}
          aria-label={`Open ${job.title}`}
        >
          <Art name={job.art} />
        </Link>
      )}
      <div className="job-card-main">
        <Link to="/jobs/$jobId" params={{ jobId: job.id }} className="job-title-link">
          {job.title}
        </Link>
        <p className="item-subtitle">
          {job.employer}
          {job.promotionTier === 2 ? (
            <span className="verified-mark">Urgent hiring</span>
          ) : job.promotionTier === 1 ? (
            <span className="verified-mark">Hiring now</span>
          ) : null}
          {job.ownerListing ? (
            <span className="verified-mark">your post</span>
          ) : job.employerVerified ? (
            <span className="verified-mark">
              <BadgeCheck size={13} /> Verified business
            </span>
          ) : apiEnabled ? null : (
            <span className="verified-mark">
              <BadgeCheck size={13} /> demo profile
            </span>
          )}
        </p>
        <div className="item-meta">
          <span>
            <MapPin size={13} />
            {job.location}
          </span>
          <span>
            <Clock3 size={13} />
            {job.posted}
          </span>
        </div>
        {!compact && (
          <div className="skill-row">
            {job.skills.map((skill) => (
              <span key={skill} className="skill-chip">
                {skill}
              </span>
            ))}
            {applied && <span className="skill-chip chip-applied">Applied</span>}
          </div>
        )}
      </div>
      <div className="job-card-side">
        <strong>{job.salary}</strong>
        <span>{job.type}</span>
        <Button
          variant="ghost"
          size="icon"
          aria-pressed={saved}
          aria-label={saved ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`}
          className={`save-button ${saved ? "is-saved" : ""}`}
          onClick={() => {
            dispatch({ type: "toggleSaved", id: job.id });
            toast(saved ? "Removed from saved jobs" : "Saved to your activity", {
              description: job.title,
            });
          }}
        >
          <Heart size={17} fill={saved ? "currentColor" : "none"} />
        </Button>
      </div>
    </article>
  );
}

const REPORT_REASONS = [
  "Asks for money upfront",
  "Pay or details are misleading",
  "Looks like a scam",
  "Offensive or unsafe",
  "Something else",
];

/** Lets the demo user file a report that lands in the admin report queue. */
export function ReportButton({
  targetType,
  targetId,
  targetName,
  className = "",
}: {
  targetType: Report["targetType"];
  targetId: string;
  targetName: string;
  className?: string;
}) {
  const { dispatch } = useDemoState();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REPORT_REASONS[0] ?? "");
  const [details, setDetails] = useState("");
  const navigate = useNavigate();
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    dispatch({
      type: "fileReport",
      id: uid("rep"),
      at: nowIso(),
      targetType,
      targetId,
      targetName,
      reason,
      details: details.trim(),
      severity: /money|scam/i.test(reason) ? "High" : "Medium",
    });
    setOpen(false);
    setDetails("");
    toast.success(
      apiEnabled
        ? "Report sent. Our team will look into it."
        : "Report sent to the demo review team",
      {
        ...(apiEnabled
          ? {}
          : { action: { label: "Admin view", onClick: () => navigate({ to: "/admin/reports" }) } }),
      },
    );
  };
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={`report-button ${className}`}
        onClick={() => setOpen(true)}
      >
        <Flag size={14} /> Report
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="dialog-form">
            <DialogHeader>
              <DialogTitle>Report “{targetName}”</DialogTitle>
              <DialogDescription>
                {apiEnabled
                  ? "This goes to the SaaraKaam team. They may contact you for details."
                  : "This goes to the demo admin queue. No real person receives it."}
              </DialogDescription>
            </DialogHeader>
            <label className="field-label" htmlFor="report-reason">
              What’s wrong?
            </label>
            <select
              id="report-reason"
              className="full-select"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            >
              {REPORT_REASONS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <label className="field-label" htmlFor="report-details">
              Details <span className="optional">optional</span>
            </label>
            <Textarea
              id="report-details"
              rows={3}
              maxLength={300}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              placeholder="Tell the team what happened."
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Send report</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** A small confirm dialog used for destructive demo actions. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
  destructive = false,
  loading,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  destructive?: boolean;
  /** When given, the dialog stays open and shows a spinner while true instead of closing at once. */
  loading?: boolean;
  className?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`notranslate confirm-dialog ${className ?? ""}`} translate="no">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" disabled={loading} onClick={() => onOpenChange(false)}>
            Keep it
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            loading={loading}
            onClick={() => {
              onConfirm();
              if (loading === undefined) onOpenChange(false);
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
