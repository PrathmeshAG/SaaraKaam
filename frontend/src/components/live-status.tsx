// A small card that sticks to the corner of every page while a booking is moving, so the customer
// hears "accepted", "declined" or "pay now" without opening the Activity page.
import { Link, useRouterState } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, BadgeCheck, CircleAlert, Clock3, Hammer, Wallet, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useDemoState } from "@/lib/demo-state";
import type { Booking } from "@/lib/store";
import { useNow } from "@/lib/use-now";

type Card = {
  key: string;
  tone: "wait" | "good" | "bad" | "pay";
  icon: ReactNode;
  title: string;
  text: string;
  cta:
    | { label: string; to: "/bookings/$bookingId" | "/checkout"; id: string }
    | { label: string; to: "/workers" };
};

const mins = (ms: number) => Math.max(1, Math.ceil(ms / 60000));

function cardFor(b: Booking, now: number): Card | null {
  const first = b.provider.split(" ")[0] ?? "The worker";
  const key = `${b.id}:${b.status}`;
  const open = { label: "Open booking", to: "/bookings/$bookingId" as const, id: b.id };
  const last = b.events[b.events.length - 1]?.at;
  const fresh = last ? now - Date.parse(last) < 15 * 60000 : false;
  switch (b.status) {
    case "Requested": {
      const left = b.expiresAt && now ? Date.parse(b.expiresAt) - now : 0;
      return {
        key,
        tone: "wait",
        icon: <Clock3 size={18} />,
        title: `Waiting for ${first}`,
        text:
          left > 0
            ? `Request sent. They have about ${mins(left)} min to accept.`
            : "Request sent. Waiting for a reply.",
        cta: open,
      };
    }
    case "Awaiting payment": {
      const left = b.payBy && now ? Date.parse(b.payBy) - now : 0;
      return {
        key,
        tone: "pay",
        icon: <BadgeCheck size={18} />,
        title: `${first} accepted your request`,
        text:
          left > 0
            ? `Pay within ${mins(left)} min to confirm your booking.`
            : "Pay now to confirm your booking.",
        cta: { label: "Pay now", to: "/checkout", id: b.id },
      };
    }
    case "Confirmed":
      return {
        key,
        tone: "good",
        icon: <BadgeCheck size={18} />,
        title: b.leftAt ? `${first} is on the way` : "Booking confirmed",
        text: b.visitedAt ? "Visit done." : "Keep your visit code ready for the worker.",
        cta: open,
      };
    case "Quote sent":
      return {
        key,
        tone: "pay",
        icon: <Wallet size={18} />,
        title: `${first} sent a price`,
        text: "Review the price and accept or say no.",
        cta: open,
      };
    case "In progress":
      return {
        key,
        tone: "good",
        icon: <Hammer size={18} />,
        title: "Work in progress",
        text: `${first} has started the work.`,
        cta: open,
      };
    case "Awaiting confirmation":
      return {
        key,
        tone: "pay",
        icon: <BadgeCheck size={18} />,
        title: "Work is done",
        text: "Please check and confirm so the worker is paid.",
        cta: open,
      };
    case "Declined":
    case "Expired":
      return fresh
        ? {
            key,
            tone: "bad",
            icon: <CircleAlert size={18} />,
            title:
              b.status === "Declined"
                ? `${first} could not take this job`
                : "This request was not accepted",
            text: "Nothing was charged. Pick another worker.",
            cta: { label: "Pick another", to: "/workers" },
          }
        : null;
    default:
      return null;
  }
}

const HIDE_ON = ["/welcome", "/checkout", "/admin", "/staff", "/legal"];

export function LiveStatus() {
  const { state } = useDemoState();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const now = useNow(15000);
  const [dismissed, setDismissed] = useState<string[]>([]);

  const card = useMemo(() => {
    if (!state.signedIn || !now) return null;
    const order = [...state.bookings].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    for (const b of order) {
      if (pathname === `/bookings/${b.id}`) continue;
      const c = cardFor(b, now);
      if (c && !dismissed.includes(c.key)) return c;
    }
    return null;
  }, [state.bookings, state.signedIn, now, pathname, dismissed]);

  if (HIDE_ON.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return (
    <div className="live-status-wrap" aria-live="polite">
      <AnimatePresence mode="popLayout">
        {card && (
          <motion.div
            key={card.key}
            className={`live-status is-${card.tone}`}
            role="status"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
          >
            <span className="live-status-icon">{card.icon}</span>
            <div className="live-status-body">
              <strong>{card.title}</strong>
              <span>{card.text}</span>
              {card.cta.to === "/workers" ? (
                <Link to="/workers" className="live-status-cta">
                  {card.cta.label} <ArrowRight size={13} />
                </Link>
              ) : card.cta.to === "/checkout" ? (
                <Link to="/checkout" search={{ booking: card.cta.id }} className="live-status-cta">
                  {card.cta.label} <ArrowRight size={13} />
                </Link>
              ) : (
                <Link
                  to="/bookings/$bookingId"
                  params={{ bookingId: card.cta.id }}
                  className="live-status-cta"
                >
                  {card.cta.label} <ArrowRight size={13} />
                </Link>
              )}
            </div>
            <button
              type="button"
              className="live-status-close"
              aria-label="Dismiss"
              onClick={() => setDismissed((d) => [...d, card.key])}
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
