import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  ConciergeBell,
  Info,
  Lock,
  MapPin,
  ShieldCheck,
  Star,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageFrame } from "@/components/sabkaam-shell";
import { WorkerAvatar } from "@/components/workers/worker-ui";
import { Button } from "@/components/ui/button";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { startRazorpay } from "@/lib/razorpay";
import { formatINR } from "@/lib/sabkaam";
import { ConfirmDialog, EmptyState } from "./shared";

export function CheckoutPage({ bookingId }: { bookingId?: string }) {
  const { state, dispatch, confirmPayment } = useDemoState();
  const navigate = useNavigate();
  const booking = state.bookings.find((b) => b.id === (bookingId ?? state.lastBookingId));
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [paying, setPaying] = useState(false);


  if (!booking)
    return (
      <PageFrame
        eyebrow="Checkout"
        title="No booking to pay for."
        description="Pick a worker and a time, then come back here to pay."
      >
        <EmptyState
          image="secure-payments"
          title="Nothing waiting for payment."
          text="Your bookings appear here once you choose a worker and a time."
          action={
            <div className="empty-actions">
              <Button asChild>
                <Link to="/workers">
                  Browse workers <ArrowRight size={15} />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/activity">View activity</Link>
              </Button>
            </div>
          }
        />
      </PageFrame>
    );

  const first = booking.provider.split(" ")[0];
  const worker = state.workers.find((w) => w.id === booking.workerId);
  // "2026-12-16" + "2:40 PM" -> "Wed, 16 Dec 2026 · 2:40 PM" (older saves with words like "Tomorrow" stay as they are)
  const day = new Date(`${booking.date}T00:00:00`);
  const whenText = `${
    Number.isNaN(day.getTime())
      ? booking.date
      : day
          .toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
          .replace(/^(\w+),? /, "$1, ")
  } · ${booking.time}`;
  const whereText = [booking.address, booking.area, booking.city].filter(Boolean).join(", ");
  if (booking.status !== "Awaiting payment")
    return (
      <PageFrame eyebrow="Checkout" title="This booking is already paid or closed.">
        <EmptyState
          title={`${booking.service} with ${booking.provider}`}
          text={`Status: ${booking.status}.`}
          action={
            <Button asChild>
              <Link to="/bookings/$bookingId" params={{ bookingId: booking.id }}>
                Open booking <ArrowRight size={15} />
              </Link>
            </Button>
          }
        />
      </PageFrame>
    );

  const startPay = async () => {
    if (!agreed) return void toast.error("Please accept the Terms and Refund Policy to pay.");
    setPaying(true);
    try {
      const r = await startRazorpay(booking.id, `${booking.service} · ${booking.provider}`, {
        name: state.profile.name,
        email: state.profile.email,
        phone: state.profile.phone,
      });
      if (r.kind === "demo") return void toast.error("Online payment is not switched on yet. Payment has not been started.");
      if (r.kind === "free") {
        // The server priced it at ₹0 (credit covered it). It confirms the booking without a payment window.
        confirmPayment(booking.id, { method: "UPI", orderId: "", paymentId: "", signature: "" });
        toast.success("Booking confirmed", { description: "Your visit code is ready." });
        navigate({ to: "/bookings/$bookingId", params: { bookingId: booking.id } });
        return;
      }
      if (r.kind === "dismissed") return;
      if (r.kind === "failed") return void toast.error(r.reason);
      confirmPayment(booking.id, {
        method: r.method,
        orderId: r.orderId,
        paymentId: r.paymentId,
        signature: r.signature,
      });
      toast.success("Payment received", { description: "Your visit code is ready." });
      navigate({ to: "/bookings/$bookingId", params: { bookingId: booking.id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start the payment.");
    } finally {
      setPaying(false);
    }
  };

  return (
    <PageFrame
      eyebrow="Checkout"
      title="Confirm your booking."
      description={`${first} said yes. Pay to lock the slot and get your visit code.`}
    >
      <div className="checkout-layout">
        <div className="checkout-card">
          <div className="checkout-worker">
            {worker ? (
              <span className="checkout-worker-photo">
                <WorkerAvatar worker={worker} size={64} />
                {worker.verified && <BadgeCheck size={20} className="checkout-worker-tick" aria-label="Verified" />}
              </span>
            ) : null}
            <span className="checkout-worker-text">
              <strong>{booking.provider}</strong>
              {worker && worker.reviews > 0 && (
                <span className="checkout-worker-rating">
                  <Star size={14} fill="currentColor" /> <b>{worker.rating.toFixed(1)}</b>
                  <em>({worker.reviews} reviews)</em>
                </span>
              )}
              <small>{booking.service}</small>
            </span>
          </div>
          <div className="checkout-separator" />
          <ul className="checkout-facts">
            <li>
              <CalendarDays size={18} /> <span>{whenText}</span>
            </li>
            <li>
              <MapPin size={18} /> <span>{whereText}</span>
            </li>
            {booking.problem && (
              <li>
                <ConciergeBell size={18} /> <span>Work: {booking.problem}</span>
              </li>
            )}
          </ul>
          <div className="checkout-separator" />
          <h2>
            Price breakdown <Info size={15} aria-hidden />
          </h2>
          <div className="price-breakdown large-breakdown">
            <div>
              <span>Visit charge to {first} (separate from the work price)</span>
              <strong>
                {booking.advance === 0 ? "₹0 (free first visit)" : formatINR(booking.advance)}
              </strong>
            </div>
            <div>
              <span>SaaraKaam platform charge</span>
              <strong>{formatINR(booking.fee)}</strong>
            </div>
            {booking.creditUsed > 0 && (
              <div>
                <span>Referral credit</span>
                <strong>− {formatINR(booking.creditUsed)}</strong>
              </div>
            )}
            <div className="price-total">
              <span>Pay now</span>
              <strong>{formatINR(booking.total)}</strong>
            </div>
          </div>
          <p className="checkout-note">
            <Info size={15} aria-hidden />
            <span>
              Work price is paid directly to {first} via cash or UPI. {first} tells you the exact
              amount after the visit.
            </span>
          </p>
          <label className="pay-terms">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>
              I agree to the{" "}
              <Link
                to="/legal/$slug"
                params={{ slug: "terms" }}
                target="_blank"
                className="underline"
              >
                Terms
              </Link>
              ,{" "}
              <Link
                to="/legal/$slug"
                params={{ slug: "refund" }}
                target="_blank"
                className="underline"
              >
                Refund Policy
              </Link>{" "}
              and understand that SaaraKaam only connects me with the worker. The visit charge is
              held until the visit is done.
            </span>
          </label>
          <div className="checkout-actions">
            <Button onClick={() => void startPay()} disabled={paying}
              aria-disabled={!agreed}
              className="checkout-pay-btn">
              {paying ? <span className="spinner" aria-hidden /> : <Lock size={15} />}{" "}
              {paying ? "Opening payment…" : `Pay ${formatINR(booking.total)}`}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmCancel(true)}>
              Cancel booking
            </Button>
          </div>
        </div>
        <aside className="checkout-side">
          <span className="checkout-side-icon">
            <ShieldCheck size={20} />
          </span>
          <h3>The visit charge is held safely.</h3>
          <p>
            {first} gets the visit charge after the visit, once you confirm or {state.adminSettings.confirmHours} hours
            pass without a problem report. It is separate from the work price. The platform charge keeps
            SaaraKaam running. Cancel at least {state.adminSettings.freeCancelHours} hours before
            the visit and the visit charge comes back.
          </p>
          <Link to="/support" className="text-link">
            Refund and cancellation rules <ArrowRight size={14} />
          </Link>
        </aside>
      </div>
      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel this booking?"
        description="Nothing has been charged. You can book again later."
        confirmLabel="Cancel booking"
        destructive
        onConfirm={() => {
          dispatch({
            type: "setBookingStatus",
            id: booking.id,
            status: "Cancelled",
            at: nowIso(),
            actor: "user",
          });
          toast("Booking cancelled");
          navigate({ to: "/activity" });
        }}
      />
    </PageFrame>
  );
}
