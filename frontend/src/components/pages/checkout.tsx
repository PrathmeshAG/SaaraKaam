import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, CalendarDays, Lock, MapPin, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckoutSheet } from "@/components/checkout/razorpay-checkout";
import { PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { startRazorpay } from "@/lib/razorpay";
import { formatINR } from "@/lib/sabkaam";
import { ConfirmDialog, EmptyState } from "./shared";

export function CheckoutPage({ bookingId }: { bookingId?: string }) {
  const { state, dispatch, confirmPayment, busyFor } = useDemoState();
  const navigate = useNavigate();
  const booking = state.bookings.find((b) => b.id === (bookingId ?? state.lastBookingId));
  const [open, setOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [paying, setPaying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const busy = busyFor(bookingId ?? state.lastBookingId ?? "");
  // Payment went through at the gateway: stay here with a clear message until the booking is updated.
  useEffect(() => {
    if (!confirming || busy) return;
    const id = bookingId ?? state.lastBookingId;
    if (!id) return;
    setConfirming(false);
    toast.success("Payment received", { description: "Your visit code is ready." });
    navigate({ to: "/bookings/$bookingId", params: { bookingId: id } });
  }, [confirming, busy, bookingId, state.lastBookingId, navigate]);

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
    if (!state.serverLive) return setOpen(true);
    setPaying(true);
    try {
      const r = await startRazorpay(booking.id, `${booking.service} · ${booking.provider}`, {
        name: state.profile.name,
        email: state.profile.email,
        phone: state.profile.phone,
      });
      if (r.kind === "demo") return setOpen(true);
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
          <div className="checkout-service-row">
            <span>
              <strong>{booking.service}</strong>
              <small>with {booking.provider}</small>
            </span>
            <span className="booking-date">
              <CalendarDays size={14} /> {booking.date}, {booking.time}
            </span>
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground">
            <MapPin size={14} className="mt-0.5 shrink-0" /> {booking.address}, {booking.area},{" "}
            {booking.city}
          </p>
          {booking.problem && (
            <p className="mt-1 text-sm text-muted-foreground">Work: {booking.problem}</p>
          )}
          <div className="checkout-separator" />
          <h2>Price breakdown</h2>
          <div className="price-breakdown large-breakdown">
            <div>
              <span>Visit charge to {first} (adjusted in the final bill)</span>
              <strong>
                {booking.advance === 0 ? "Free (new worker)" : formatINR(booking.advance)}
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
            <div>
              <span>Work price, paid to {first} directly (cash or UPI)</span>
              <strong>{first} tells you after the visit</strong>
            </div>
          </div>
          <div className="pay-methods" aria-label="Ways to pay">
            <strong>Pay with</strong>
            {[
              ["Google Pay", "#4285f4"],
              ["PhonePe", "#5f259f"],
              ["Paytm", "#00b9f1"],
              ["BHIM UPI", "#f58220"],
              ["Cards", "#344054"],
              ["Netbanking", "#0e9f6e"],
            ].map(([name, color]) => (
              <span key={name} className="pay-chip">
                <i style={{ background: color }}>{name!.charAt(0)}</i>
                {name}
              </span>
            ))}
          </div>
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
            <Button onClick={() => void startPay()} disabled={paying || !agreed}>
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
            {first} gets the visit charge only after the work is finished. The platform charge keeps
            SaaraKaam running. Cancel at least {state.adminSettings.freeCancelHours} hours before
            the visit and the visit charge comes back.
          </p>
          <Link to="/support" className="text-link">
            Refund and cancellation rules <ArrowRight size={14} />
          </Link>
        </aside>
      </div>
      <CheckoutSheet
        open={open}
        onOpenChange={setOpen}
        amount={booking.total}
        title={`${booking.service} · ${booking.provider}`}
        lines={[
          { label: "Visit charge", value: formatINR(booking.advance) },
          {
            label: "Platform charge",
            value:
              state.adminSettings.platformChargeMrp > booking.fee
                ? `${formatINR(booking.fee)} (launch offer, was ${formatINR(state.adminSettings.platformChargeMrp)})`
                : formatINR(booking.fee),
          },
        ]}
        onSuccess={(result) => {
          confirmPayment(booking.id, {
            method: result.method,
            orderId: result.orderId,
            paymentId: result.paymentId,
          });
          setConfirming(true);
        }}
        onFailure={(result) =>
          dispatch({
            type: "paymentFailed",
            at: nowIso(),
            ref: booking.id,
            label: `${booking.service} with ${booking.provider}`,
            amount: booking.total,
            method: result.method,
            orderId: result.orderId,
            paymentId: result.paymentId,
            note: result.reason,
          })
        }
      />
      {confirming && (
        <div className="pay-confirming" role="status" aria-live="polite">
          <div className="pay-confirming-card">
            <span className="btn-spinner is-dark" aria-hidden="true" />
            <strong>Payment received</strong>
            <span>Confirming your booking. Please do not close this page.</span>
          </div>
        </div>
      )}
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
