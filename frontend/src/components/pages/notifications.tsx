import { AlertText } from "@/components/otp-text";
import { Link, useRouter } from "@tanstack/react-router";
import {
  ArrowRight,
  BellRing,
  BriefcaseBusiness,
  Check,
  CheckCheck,
  CheckCircle2,
  CalendarDays,
  CalendarX,
  HardHat,
  IdCard,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wallet,
  Wrench,
} from "lucide-react";
import { useMemo, useState } from "react";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { useDemoState } from "@/lib/demo-state";
import type { AppNotification } from "@/lib/store";
import { EmptyState, Time } from "./shared";
import "./notifications.css";

type Kind = AppNotification["kind"];
const KINDS: Record<Kind, { icon: typeof Sparkles; label: string; tone: string }> = {
  booking: { icon: Wrench, label: "Booking", tone: "teal" },
  worker: { icon: HardHat, label: "Work", tone: "teal" },
  payment: { icon: Wallet, label: "Payment", tone: "gold" },
  message: { icon: MessageCircle, label: "Message", tone: "blue" },
  job: { icon: BriefcaseBusiness, label: "Job", tone: "blue" },
  admin: { icon: ShieldCheck, label: "SaaraKaam team", tone: "navy" },
  system: { icon: Sparkles, label: "Update", tone: "navy" },
};
function notificationVisual(n: AppNotification): { icon: typeof Sparkles; tone: string } {
  const content = `${n.title} ${n.text}`.toLowerCase();
  if (/cancel|could not take|unavailable|not available|declined|rejected/.test(content)) {
    return { icon: CalendarX, tone: "coral" };
  }
  if (/refund|money returned|payment credit|credited back|amount returned/.test(content)) {
    return { icon: RotateCcw, tone: "emerald" };
  }
  if (/completed|complete|done|resolved|successfully finished/.test(content)) {
    return { icon: CheckCircle2, tone: "green" };
  }
  if (/urgent booking|urgent request/.test(content)) {
    return { icon: BriefcaseBusiness, tone: "amber" };
  }
  if (/\b(booked|booking|booking request|new booking)\b/.test(content) || n.kind === "booking") {
    return { icon: CalendarDays, tone: "amber" };
  }
  if (/\b(id|aadhaar|verification|account|profile|work|worker)\b/.test(content) || n.kind === "worker" || n.kind === "admin" || n.kind === "system") {
    return { icon: IdCard, tone: "slate" };
  }
  if (n.kind === "payment") return { icon: Wallet, tone: "emerald" };
  if (n.kind === "message") return { icon: MessageCircle, tone: "blue" };
  if (n.kind === "job") return { icon: BriefcaseBusiness, tone: "slate" };
  return { icon: ShieldCheck, tone: "slate" };
}
const FILTERS: { id: string; label: string; match: (n: AppNotification) => boolean }[] = [
  { id: "all", label: "All", match: () => true },
  { id: "unread", label: "Unread", match: (n) => !n.read },
  { id: "booking", label: "Bookings", match: (n) => n.kind === "booking" || n.kind === "worker" },
  { id: "payment", label: "Payments", match: (n) => n.kind === "payment" },
  { id: "message", label: "Messages", match: (n) => n.kind === "message" },
  { id: "job", label: "Jobs", match: (n) => n.kind === "job" },
];

function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const days = Math.floor(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) /
      86_400_000,
  );
  return days < 7 ? "This week" : "Earlier";
}

export function NotificationsPage() {
  const { state, dispatch, unreadNotifications } = useDemoState();
  const router = useRouter();
  const [filter, setFilter] = useState("all");
  const active = FILTERS.find((f) => f.id === filter) ?? FILTERS[0]!;
  const groups = useMemo(() => {
    const out: { label: string; items: AppNotification[] }[] = [];
    for (const n of state.notifications.filter(active.match)) {
      const label = dayLabel(n.at);
      const g = out.find((x) => x.label === label);
      if (g) g.items.push(n);
      else out.push({ label, items: [n] });
    }
    return out;
  }, [state.notifications, active]);
  const open = (n: AppNotification) => {
    dispatch({ type: "readNotification", id: n.id });
    router.history.push(n.to);
  };

  return (
    <div className="notranslate notifications-page" translate="no">
      <PageFrame
        eyebrow="Stay in the loop"
        title="Notifications"
        description="Bookings, payments, messages and jobs in one place."
        action={
          unreadNotifications > 0 ? (
            <Button variant="outline" onClick={() => dispatch({ type: "readAllNotifications" })}>
              <CheckCheck size={15} /> Mark all as read
            </Button>
          ) : undefined
        }
      >
        {!state.serverLive && (
          <DemoNotice live={null}>
            These updates come from what you do in this demo: applying, booking, posting and the demo
            admin’s decisions.
          </DemoNotice>
        )}
        <div className="nt-summary">
          <span className="nt-summary-icon"><BellRing size={20} /></span>
          <span>
            <strong>
              {unreadNotifications > 0
                ? `${unreadNotifications} new ${unreadNotifications === 1 ? "update" : "updates"}`
                : "You are all caught up"}
            </strong>
            <small>
              {state.settings.notificationsOn
                ? "Alerts are on for this account."
                : "Alerts are off: new updates arrive already read."}
            </small>
          </span>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/settings">Alert settings</Link>
          </Button>
        </div>
        <div className="nt-filters" role="group" aria-label="Filter notifications">
          {FILTERS.map((f) => {
            const count = state.notifications.filter(f.match).length;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                className={`nt-chip ${filter === f.id ? "on" : ""}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
                {f.id !== "all" && count > 0 && <b>{count}</b>}
              </button>
            );
          })}
        </div>
        {groups.length ? (
          groups.map((g) => (
            <section key={g.label} className="nt-group" aria-label={g.label}>
              <h2>{g.label}</h2>
              <ul>
                {g.items.map((n) => {
                  const k = KINDS[n.kind];
                  const visual = notificationVisual(n);\n                  const Icon = visual.icon;
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        className={`nt-card semantic-${visual.tone} ${n.read ? "" : "unread"}`}
                        onClick={() => open(n)}
                      >
                        <span className={`nt-badge tone-${visual.tone}`}><Icon size={18} /></span>
                        <span className="nt-body">
                          <span className="nt-top">
                            <em>{k.label}</em>
                            <small><Time iso={n.at} mode="ago" /></small>
                          </span>
                          <strong>{n.title}</strong>
                          <span className="nt-text"><AlertText text={n.text} /></span>
                        </span>
                        <span className="nt-card-action">View details <ArrowRight size={14} /></span>
                        {n.read ? <Check size={15} className="nt-read" aria-label="Read" /> : <span className="nt-dot" aria-label="Unread" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        ) : (
          <EmptyState
            image="notifications"
            title={filter === "unread" ? "You’re all caught up." : "Nothing here yet."}
            text="Book a worker, apply for a job or post a task and updates will show up here."
            action={
              <Button asChild>
                <Link to="/workers" search={{}}>
                  Book a worker <ArrowRight size={15} />
                </Link>
              </Button>
            }
          />
        )}
      </PageFrame>
    </div>
  );
}
