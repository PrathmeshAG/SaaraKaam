import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, StatusChip, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Report, ReportStatus } from "@/lib/admin-data";
import type { Ticket } from "@/lib/store";
import { nowIso, useDemoState } from "@/lib/demo-state";
import {
  formatSupportWait,
  isPrioritySupportTicket,
  isSupportTicketOverdue,
  sortSupportTickets,
  supportPlanLabel,
  supportPlanBadgeClass,
  supportReplyTargetLabel,
} from "@/lib/support-priority";

const FILTERS = ["Open", "Investigating", "Resolved", "Dismissed", "All"] as const;
type Filter = (typeof FILTERS)[number];

function ReportCard({ report }: { report: Report }) {
  const { state, dispatch } = useDemoState();
  const [note, setNote] = useState("");
  const [action, setAction] = useState("No further action");
  const target =
    report.targetType === "Listing"
      ? state.listings.find((l) => l.id === report.targetId)
      : undefined;
  const worker =
    report.targetType === "Worker"
      ? state.workers.find((w) => w.id === report.targetId)
      : undefined;
  const person =
    report.targetType === "User"
      ? state.users.find((u) => u.id === report.targetId)
      : target
        ? state.users.find((u) => u.id === target.ownerId)
        : undefined;
  const closed = report.status === "Resolved" || report.status === "Dismissed";
  const update = (status: ReportStatus, resolution = "") => {
    dispatch({ type: "updateReport", id: report.id, status, resolution, note, at: nowIso() });
    setNote("");
    toast.success(`Report ${status.toLowerCase()}`);
  };
  const resolve = () => {
    if (action === "Remove the listing" && target)
      dispatch({
        type: "moderateListing",
        id: target.id,
        status: "Removed",
        reason: `Removed after report: ${report.reason}.`,
        at: nowIso(),
      });
    if (action === "Suspend the worker" && worker)
      dispatch({
        type: "moderateWorker",
        id: worker.id,
        status: "Suspended",
        reason: `Suspended after report: ${report.reason}.`,
        at: nowIso(),
      });
    if (action === "Suspend the owner" && person)
      dispatch({ type: "setUserStatus", id: person.id, status: "Suspended", at: nowIso() });
    update(
      "Resolved",
      action === "Remove the listing"
        ? "Listing removed."
        : action === "Suspend the owner"
          ? "Owner suspended."
          : action === "Suspend the worker"
            ? "Worker suspended."
            : "Reviewed. No action was needed.",
    );
  };

  return (
    <article className={`moderation-card report-card sev-${report.severity.toLowerCase()}`}>
      <div className="moderation-main">
        <div className="moderation-title">
          <strong>{report.reason}</strong>
          <StatusChip status={report.status} />
          <StatusChip status={report.severity} label={`${report.severity} severity`} />
        </div>
        <p>
          {report.targetType}: <strong>{report.targetName}</strong> · reported by {report.reporter}{" "}
          · <Time iso={report.createdAt} mode="ago" />
        </p>
        {report.details && <p className="moderation-desc">“{report.details}”</p>}
        {report.notes.map((n, i) => (
          <p key={i} className="report-note">
            Note: {n}
          </p>
        ))}
        {report.resolution && <p className="reason">Outcome: {report.resolution}</p>}
      </div>
      {!closed && (
        <div className="moderation-actions report-actions">
          <Input
            aria-label={`Add a note to report ${report.id}`}
            placeholder="Add a note (optional)"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          {report.status === "Open" && (
            <Button size="sm" variant="outline" onClick={() => update("Investigating")}>
              Start investigating
            </Button>
          )}
          <select
            aria-label="Resolution"
            className="settings-select compact"
            value={action}
            onChange={(event) => setAction(event.target.value)}
          >
            <option>No further action</option>
            {target && target.status === "Live" && <option>Remove the listing</option>}
            {person && person.status !== "Suspended" && <option>Suspend the owner</option>}
            {worker && worker.status !== "Suspended" && <option>Suspend the worker</option>}
          </select>
          <Button size="sm" onClick={resolve}>
            Resolve
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => update("Dismissed", "Dismissed. No issue found.")}
          >
            Dismiss
          </Button>
        </div>
      )}
      {closed && (
        <div className="moderation-actions">
          <Button size="sm" variant="ghost" onClick={() => update("Open")}>
            Reopen
          </Button>
        </div>
      )}
    </article>
  );
}

function TicketCard({ ticket }: { ticket: Ticket }) {
  const { dispatch } = useDemoState();
  const [answer, setAnswer] = useState("");
  const send = () => {
    const text = answer.trim();
    if (text.length < 2) {
      toast.error("Write a reply first");
      return;
    }
    dispatch({ type: "answerTicket", id: ticket.id, answer: text, at: nowIso() });
    setAnswer("");
    toast.success("Reply sent");
  };
  const overdue = isSupportTicketOverdue(ticket);
  const waiting = ticket.status === "Received";
  return (
    <article className={`moderation-card ${overdue ? "border border-red-300 bg-red-50/60" : ""}`}>
      <header className="flex flex-wrap items-center gap-2">
        <strong>{ticket.subject}</strong>
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${supportPlanBadgeClass(ticket.supportPlan)}`}>
          {supportPlanLabel(ticket.supportPlan)}
        </span>
        <StatusChip status={ticket.status} />
      </header>
      {ticket.sender && (
        <p className="text-sm">
          <strong>From:</strong> {ticket.sender.name || "No name"}
          {ticket.sender.kind ? ` · ${ticket.sender.kind}` : ""}
          {ticket.sender.phone ? ` · ${ticket.sender.phone}` : ""}
          {ticket.sender.email ? ` · ${ticket.sender.email}` : ""}
          {ticket.sender.city ? ` · ${ticket.sender.city}` : ""}
          {ticket.sender.status && ticket.sender.status !== "Active" ? ` · ${ticket.sender.status}` : ""}
        </p>
      )}
      <p>{ticket.message}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="text-muted-foreground">Opened <Time iso={ticket.at} mode="ago" /></span>
        {waiting && (
          <span className={overdue ? "font-semibold text-red-700" : "text-muted-foreground"}>
            Waiting {formatSupportWait(ticket.at)}{overdue ? ` · Overdue (${supportReplyTargetLabel()} target)` : ""}
          </span>
        )}
      </div>
      {ticket.status === "Answered" ? (
        <p>
          <strong>Reply:</strong> {ticket.answer}
        </p>
      ) : (
        <div className="moderation-actions">
          <Input
            aria-label={`Reply to ${ticket.subject}`}
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            placeholder="Write a reply"
          />
          <Button size="sm" onClick={send}>
            Send reply
          </Button>
        </div>
      )}
    </article>
  );
}

function SupportRequests() {
  const { state } = useDemoState();
  const allTickets = state.adminLive ? state.adminTickets : [];
  const [ticketFilter, setTicketFilter] = useState<"All" | "Priority">(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("ticketFilter") === "priority"
      ? "Priority"
      : "All",
  );
  const sorted = sortSupportTickets(allTickets);
  const tickets = ticketFilter === "Priority" ? sorted.filter(isPrioritySupportTicket) : sorted;
  if (allTickets.length === 0) return null;
  return (
    <section className="admin-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>Support requests</h2>
        <div className="filter-tabs admin-tabs" role="tablist" aria-label="Support request filter">
          {(["All", "Priority"] as const).map((filter) => (
            <Button
              key={filter}
              role="tab"
              aria-selected={ticketFilter === filter}
              size="sm"
              variant={ticketFilter === filter ? "default" : "outline"}
              onClick={() => setTicketFilter(filter)}
            >
              {filter}
              {filter === "Priority" && (
                <span className="tab-count">{allTickets.filter(isPrioritySupportTicket).length}</span>
              )}
            </Button>
          ))}
        </div>
      </div>
      {tickets.length === 0 ? (
        <EmptyState title="No priority requests waiting." text="Ustaad and Karigar support requests appear here." />
      ) : (
        <div className="moderation-list">
          {tickets.map((t) => <TicketCard key={t.id} ticket={t} />)}
        </div>
      )}
    </section>
  );
}

export function AdminReports() {
  const { state } = useDemoState();
  const [filter, setFilter] = useState<Filter>("Open");
  const matches = (r: Report, f: Filter) =>
    f === "All" ? true : f === "Open" ? r.status === "Open" : r.status === f;
  const rows = (state.adminLive ? state.reports : []).filter((r) => matches(r, filter));
  return (
    <>
      <section className="admin-card">
        <div className="filter-tabs admin-tabs" role="tablist" aria-label="Report status">
          {FILTERS.map((f) => (
            <Button
              key={f}
              role="tab"
              aria-selected={filter === f}
              size="sm"
              variant={filter === f ? "default" : "outline"}
              onClick={() => setFilter(f)}
            >
              {f}{" "}
              <span className="tab-count">{(state.adminLive ? state.reports : []).filter((r) => matches(r, f)).length}</span>
            </Button>
          ))}
        </div>
        {rows.length === 0 ? (
          <EmptyState
            title="No reports here."
            text="Reports filed from job, service and message screens appear in this queue."
          />
        ) : (
          <div className="moderation-list">
            {rows.map((r) => (
              <ReportCard key={r.id} report={r} />
            ))}
          </div>
        )}
      </section>
      <SupportRequests />
    </>
  );
}
