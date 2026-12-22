import { SosButton } from "@/components/safety/sos-button";
import { BookingStepper, compactStage } from "@/components/booking-stepper";
import { Illustration } from "@/components/illustration";
import { api, apiEnabled } from "@/lib/api";
import type { Worker } from "@/lib/workers";
import { BookingProcessing } from "@/components/processing";
import { refCode } from "@/lib/sabkaam";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  Circle,
  Copy,
  Loader2,
  MessageCircle,
  Repeat,
  Star,
  Timer,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AnimatedCheck } from "@/components/motion";
import { PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Timeline } from "@/components/workers/lifecycle";
import { workerProfileParam } from "@/lib/worker-seo";
import {
  ContactActions,
  MapLinks,
  SocialLinks,
  WorkerAvatar,
} from "@/components/workers/worker-ui";
import { whatsappUrl } from "@/lib/contact";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { appointmentDate, formatDay } from "@/lib/schedule";
import { formatINR, isDemoPhone } from "@/lib/sabkaam";
import { formatCountdown, useNow } from "@/lib/use-now";
import { cancelBlockReason } from "@/lib/schedule";
import { ConfirmDialog, EmptyState, StatusChip } from "./shared";

/** A plain grey placeholder so the demo worker can "upload" proof. Real workers use the camera. */
export const SAMPLE_PHOTO =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="180"><rect width="240" height="180" fill="#dbe7e2"/><text x="120" y="96" font-size="16" text-anchor="middle" fill="#2d4a40" font-family="sans-serif">Sample photo</text></svg>',
  );

export function BookingDetailPage({ bookingId }: { bookingId: string }) {
  const { state, dispatch, openConversation, isBusy, busyFor } = useDemoState();
  const navigate = useNavigate();
  const now = useNow(1000);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const busy = busyFor(bookingId);
  useEffect(() => {
    if (cancelling && !busy) {
      setCancelling(false);
      setCancelOpen(false);
      toast("Booking cancelled");
      navigate({ to: "/activity" });
    }
  }, [cancelling, busy, navigate]);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [issue, setIssue] = useState("");
  // An urgent request is one booking for the customer, but it can continue under the id of the worker who accepted.
  const booking =
    state.bookings.find((b) => b.id === bookingId) ?? state.bookings.find((b) => b.groupId === `g_${bookingId}`);
  useEffect(() => {
    if (booking && booking.id !== bookingId)
      navigate({ to: "/bookings/$bookingId", params: { bookingId: booking.id }, replace: true });
  }, [booking, bookingId, navigate]);
  const cachedWorker = booking ? state.workers.find((w) => w.id === booking.workerId) : undefined;
  const [remoteWorker, setRemoteWorker] = useState<Worker | undefined>(undefined);
  useEffect(() => {
    if (!apiEnabled || !booking || !booking.workerId || cachedWorker) return;
    let cancelled = false;
    api<{ worker: Worker }>(`/workers/${encodeURIComponent(booking.workerId)}`)
      .then((res) => { if (!cancelled) setRemoteWorker(res.worker); })
      .catch(() => { /* keep the booking usable if profile loading fails */ });
    return () => { cancelled = true; };
  }, [booking?.workerId, cachedWorker]);
  const worker = cachedWorker ?? remoteWorker;

  if (!booking && isBusy("createBooking", bookingId)) return <BookingProcessing />;
  if (!booking)
    return (
      <div className="notranslate" translate="no">
      <PageFrame title="Booking not found">
        <EmptyState
          title="We couldn’t find that booking."
          text="It may belong to another browser, was cleared, or the request did not go through (for example when no one is available right now)."
          action={
            <Button asChild>
              <Link to="/activity">Open activity</Link>
            </Button>
          }
        />
      </PageFrame>
      </div>
    );

  const first = booking.provider.split(" ")[0];
  // While nobody has accepted, the server sends one booking that names no worker.
  const finding = !booking.workerId;
  const visit = booking.kind === "visit";
  const steps = [
    "Request sent",
    "Workman accepts",
    "You pay",
    "Workman visits",
    ...(visit ? ["Price"] : []),
    "Work",
    "You confirm",
    "Rated",
  ];
  const workAt = visit ? 5 : 4;
  const visited = booking.visitedAt !== "";
  const stage =
    booking.status === "Requested"
      ? 1
      : booking.status === "Awaiting payment"
        ? 2
        : booking.status === "Quote sent"
          ? 4
          : booking.status === "Confirmed"
            ? !visited
              ? 3
              : visit && booking.quoteStatus !== "Accepted"
                ? 4
                : workAt
            : booking.status === "In progress"
              ? workAt
              : booking.status === "Awaiting confirmation" || booking.status === "Disputed"
                ? workAt + 1
                : booking.status === "Completed"
                  ? booking.rating
                    ? steps.length
                    : steps.length - 1
                  : 0;
  const closed = ["Cancelled", "Declined", "Expired"].includes(booking.status);
  const live = [
    "Confirmed",
    "Quote sent",
    "In progress",
    "Awaiting confirmation",
    "Disputed",
    "Completed",
  ].includes(booking.status);
  const contactActive = [
    "Confirmed",
    "Quote sent",
    "In progress",
    "Awaiting confirmation",
  ].includes(booking.status);
  const completed = booking.status === "Completed";
  // "Always" is for pre-booking profiles, not a bypass for a completed, cancelled or disputed booking.
  const unlocked = contactActive;
  const msLeft = booking.expiresAt && now ? Date.parse(booking.expiresAt) - now : 0;
  const payLeft = booking.payBy && now ? Date.parse(booking.payBy) - now : 0;
  const lostToOther = booking.events.some((e) => e.label === "Taken by another worker");
  const earlyCancel = (() => {
    if (booking.status !== "Confirmed") return true;
    if (booking.urgent)
      return now - Date.parse(booking.acceptedAt || booking.createdAt) <= 10 * 60000;
    const when = appointmentDate(booking.date, booking.time)?.getTime() ?? 0;
    return when - now >= state.adminSettings.freeCancelHours * 3_600_000;
  })();
  // Closed an hour before the visit, or once the workman has left. Same rule as the server.
  const cancelClosed = now ? cancelBlockReason(booking, now) : "";
  const confirmLeft = booking.confirmBy && now ? Date.parse(booking.confirmBy) - now : 0;
  const at = () => nowIso();
  const day = formatDay(booking.date, new Date());
  const message = `Hi ${first}, I booked you on SaaraKaam for ${day}, ${booking.time}. Address: ${booking.address}, ${booking.area}. Map: ${booking.mapsUrl || "—"}`;
  const demoWorker = worker ? isDemoPhone(worker.contact.phone) : true;
  const finalAmount = booking.finalAmount || (visit ? booking.quoteAmount : booking.servicePrice);

  const chat = () => {
    const id = openConversation(
      booking.provider,
      `${booking.service} · ${booking.city}`,
      `${booking.service}, ${day}`,
      worker?.ownerId,
    );
    navigate({ to: "/messages", search: { c: id } });
  };
  const send = (action: Parameters<typeof dispatch>[0]) => dispatch(action);

  return (
    <div className="notranslate" translate="no">
    <PageFrame
      eyebrow="Your booking"
      title={finding ? `${booking.service}: urgent request` : `${booking.service} with ${booking.provider}`}
      description={`${day}, ${booking.time === "ASAP" ? "as soon as possible" : booking.time}${[booking.area, booking.city].map((part) => part?.trim()).filter(Boolean).length ? ` · ${[booking.area, booking.city].map((part) => part?.trim()).filter(Boolean).join(", ")}` : ""}`}
      action={
        <Button asChild variant="outline" className="booking-history-back">
          <Link to="/history">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Booking History</span>
          </Link>
        </Button>
      }
    >
      <div className="booking-details-ui">
      <nav className="booking-breadcrumb" aria-label="Breadcrumb">
        <Link to="/history">Bookings</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Booking Details</span>
      </nav>
      {booking.outstation && booking.outstationMinimumAccepted && (booking.outstationMinimumOrder ?? 0) > 0 && (
        <p className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Outstation booking for {booking.city}. You accepted the minimum order of {formatINR(booking.outstationMinimumOrder!)}.
        </p>
      )}
      {booking.status === "Cancelled" && (
        <div className="booking-cancelled-alert" role="status">
          <AlertTriangle size={18} />
          <div><strong>This booking has been cancelled</strong><p>Review the booking status and payment summary below for the latest details.</p></div>
        </div>
      )}
      {booking.status === "Disputed" && booking.issueStatus !== "Resolved" && (
        <div
          className="mb-4 rounded-2xl border-2 border-amber-500 bg-amber-50 p-4 text-amber-950"
          role="status"
          aria-label="Our team is looking into this booking"
        >
          <p className="flex items-center gap-2 font-bold">
            <AlertTriangle size={18} /> Our team is looking into this
          </p>
          <p className="mt-1 text-sm">
            {booking.issueBy === "worker"
              ? `${first} says they reached your address and could not meet you. Please tell us what happened below. Our team may call you to check.`
              : "Your complaint is with our team. We will contact you and the worker and decide as soon as we can."}
          </p>
        </div>
      )}
      {booking.status === "Confirmed" && !visited && (
        <Illustration name="booking-confirmed" className="booking-hero-image mb-4 w-full" />
      )}
      {(visited || booking.status === "In progress" || booking.status === "Quote sent") &&
        booking.status !== "Completed" && (
          <Illustration name="booking-verified" className="booking-hero-image mb-4 w-full" />
        )}
      {booking.status === "Completed" && !booking.rating && (
        <Illustration name="rate-review" className="booking-hero-image mb-4 w-full" />
      )}
      {finding && (booking.status === "Declined" || booking.status === "Expired" || booking.status === "Cancelled") && (
        <section className="mb-4 rounded-2xl border-2 border-amber-500 bg-amber-50 p-4 text-amber-950" role="status" aria-label="No one available">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <AlertTriangle size={18} /> No one is available right now
          </h2>
          <p className="mt-1 text-sm">
            No worker could take your urgent request. Nothing was charged. Please try again in a little while, or choose a worker
            yourself.
          </p>
          <div className="mt-3">
            <Button asChild>
              <Link to="/workers">Find a worker</Link>
            </Button>
          </div>
        </section>
      )}
      {finding && booking.status === "Requested" && (
        <section
          className="mb-4 flex items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm"
          aria-label="Finding a worker"
          role="status"
        >
          <span className="finding-radar" aria-hidden="true">
            <Loader2 size={26} className="animate-spin" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Urgent request</p>
            <h2 className="mt-0.5 text-base font-bold">Finding the best worker near you…</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              We are asking nearby workers. The first one who says yes gets the job and you will see their details here. Nothing is charged until you pay.
            </p>
          </div>
        </section>
      )}
      <div
        className={`track-hero shadow-sm ring-1 ring-black/5 is-${closed ? "closed" : booking.status === "Completed" ? "done" : booking.status === "Awaiting payment" || booking.status === "Quote sent" || booking.status === "Awaiting confirmation" ? "action" : "live"}`}
      >
        <div className="track-hero-top">
          <span className="track-icon">
            {closed ? (
              <Circle size={20} />
            ) : booking.status === "Completed" ? (
              <Check size={22} />
            ) : (
              <Timer size={22} />
            )}
          </span>
          <div>
            <p className="track-kicker">{booking.status}</p>
            <h2>
              {booking.status === "Requested" && (finding ? "Finding a worker for you" : `Waiting for ${first} to accept`)}
              {booking.status === "Awaiting payment" && `${first} said yes. Pay to confirm`}
              {booking.status === "Confirmed" &&
                (booking.visitedAt
                  ? "Visit done"
                  : booking.leftAt
                    ? `${first} is on the way`
                    : "Booking confirmed")}
              {booking.status === "Quote sent" && `${first} sent a price`}
              {booking.status === "In progress" && "Work in progress"}
              {booking.status === "Awaiting confirmation" && "Work is done. Please confirm"}
              {booking.status === "Disputed" &&
                (booking.issueBy === "worker"
                  ? "The workman says nobody was home. Support will call you to check."
                  : "We are looking into your issue")}
              {booking.status === "Completed" && "All done"}
              {booking.status === "Cancelled" && "Booking cancelled"}
              {booking.status === "Declined" && (finding ? "No worker could take this" : `${first} could not take this`)}
              {booking.status === "Expired" && "Request expired"}
            </h2>
            <p>
              {booking.status === "Requested" &&
                (!finding && msLeft > 0
                  ? `They have about ${formatCountdown(msLeft)} to reply. Nothing is charged yet.`
                  : "Nothing is charged yet.")}
              {booking.status === "Awaiting payment" &&
                (payLeft > 0
                  ? `Time left: ${formatCountdown(payLeft)}`
                  : "Pay now to keep your slot.")}
              {booking.status === "Confirmed" &&
                `${day}, ${booking.time === "ASAP" ? "as soon as possible" : booking.time}`}
              {booking.status === "Quote sent" && "Review the price and accept or say no."}
              {booking.status === "In progress" &&
                `${first} has started. You will be asked to confirm when done.`}
              {booking.status === "Awaiting confirmation" &&
                "Check the work, then confirm so the workman is paid."}
              {closed && "Nothing more is due unless it says so below."}
            </p>
          </div>
        </div>
        {!closed && (
          <div className="track-bar" aria-hidden="true">
            <span
              style={{ width: `${Math.min(100, Math.round(((stage + 1) / steps.length) * 100))}%` }}
            />
          </div>
        )}
        {booking.status === "Awaiting payment" && (
          <Button asChild size="lg" className="track-cta">
            <Link to="/checkout" search={{ booking: booking.id }}>
              Pay {formatINR(booking.total)} <ArrowRight size={16} />
            </Link>
          </Button>
        )}
        {["Confirmed", "In progress", "Quote sent", "Awaiting confirmation", "Disputed"].includes(booking.status) && <SosButton bookingId={booking.id} />}
        {booking.status === "Confirmed" && !booking.visitedAt && (
          <div
            className="track-code"
            aria-label={`Visit code ${booking.visitCode.split("").join(" ")}`}
          >
            <small>Share this code with {first} when they arrive</small>
            <div>
              {booking.visitCode.split("").map((d, i) => (
                <b key={i}>{d}</b>
              ))}
            </div>
          </div>
        )}
      </div>
      {booking.closedReason === "no-show" && (
        <div
          className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          role="alert"
        >
          <strong className="block">{first} did not arrive</strong>
          <span>
            The worker did not reach you within one hour of the booked time, so we cancelled the
            booking. You get back everything you paid: {formatINR(booking.total)} (visit charge and
            platform charge), to your original payment method, usually within 2 to 24 hours. The
            workman has been penalised. Sorry for the trouble.
          </span>
        </div>
      )}
      <div className="detail-grid">
        <div className="detail-main">
          <section className="detail-section">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="!m-0">Booking Status</h3>
              <StatusChip status={booking.status} />
            </div>
            {booking.urgent && (
              <p className="mt-2 text-xs font-medium text-amber-800">
                Abhi chahiye · urgent booking
              </p>
            )}
            {closed ? (
              <div className="mt-3 rounded-lg bg-muted/60 p-3 text-sm">
                {booking.status === "Cancelled" &&
                  (booking.quoteStatus === "Declined"
                    ? "You said no to the price. The visit charge stays with the workman and nothing more is due. "
                    : booking.issueStatus === "Refunded"
                      ? "The SaaraKaam team decided in your favour. A full refund has started. "
                      : "You cancelled this booking. ")}
                {booking.status === "Declined" && (finding ? "No worker could take this job. " : `${first} could not take this job. `)}
                {booking.status === "Expired" &&
                  (lostToOther
                    ? "Another worker accepted first. "
                    : booking.acceptedAt && !booking.txn
                      ? `You did not pay within ${state.adminSettings.payWindowMins} minutes, so ${first} was released. `
                      : finding
                        ? "No worker accepted in time. Nothing was charged. "
                        : `${first} did not reply in time. `)}
                {booking.quoteStatus === "Declined"
                  ? "Only the platform charge and visit charge you paid are used."
                  : booking.txn
                    ? booking.advance === 0
                      ? "This booking had a free visit, so there was no visit charge to return. The platform charge is not refunded."
                      : "If the cancel was early enough, the visit charge goes back to your original payment method, usually within 2 to 24 hours (some banks take up to 5 working days). The platform charge is not refunded."
                    : "Nothing was charged."}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button asChild size="sm">
                    <Link to="/workers" search={{ trade: booking.trade }}>
                      Pick another {booking.service.toLowerCase()} <ArrowRight size={13} />
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/payments">See payments</Link>
                  </Button>
                </div>
              </div>
            ) : booking.status === "Awaiting payment" ? (
              <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">
                <strong>{first} said yes.</strong> Pay to confirm the booking and get your visit
                code.{" "}
                {now &&
                  (payLeft > 0 ? (
                    <>
                      Time left:{" "}
                      <strong className="tabular-nums">{formatCountdown(payLeft)}</strong>
                    </>
                  ) : (
                    "Checking…"
                  ))}
                <div className="mt-2">
                  <Button asChild size="sm">
                    <Link to="/checkout" search={{ booking: booking.id }}>
                      Pay {formatINR(booking.total)} <ArrowRight size={13} />
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              <BookingStepper stage={compactStage(stage, workAt, booking.status === "Completed", Boolean(booking.rating))} />
            )}

            {booking.status === "Requested" && (
              <div
                className="mt-4 flex items-center gap-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-900"
                role="status"
              >
                <Timer size={16} /> {finding ? "Waiting for a worker to accept" : `Waiting for ${first} to accept`}. Nothing is charged yet.{" "}
                {now && !finding ? (
                  msLeft > 0 ? (
                    <>
                      Reply expected in{" "}
                      <strong className="tabular-nums">{formatCountdown(msLeft)}</strong>.
                    </>
                  ) : (
                    "Checking…"
                  )
                ) : null}
              </div>
            )}
            {booking.status === "Confirmed" && !visited && (
              <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                <div className="flex items-center gap-3">
                  <AnimatedCheck size={34} />
                  <span>
                    Booking confirmed. When {first} arrives, tell them this code. Do not share it
                    before.
                  </span>
                </div>
                <div
                  className="visit-code"
                  role="img"
                  aria-label={`Visit code ${booking.visitCode.split("").join(" ")}`}
                >
                  {booking.visitCode.split("").map((d, i) => (
                    <span key={i} style={{ "--i": i } as React.CSSProperties}>
                      {d}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-center text-xs">
                  The visit charge reaches {first} only after the code is entered.
                </p>
              </div>
            )}
            {booking.status === "Confirmed" && visited && (
              <div className="mt-4 flex items-center gap-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                <AnimatedCheck size={34} />
                {first} visited. Settle the work price directly with {first}. When the work is done you will be asked to rate it.
              </div>
            )}
            {booking.status === "In progress" && (
              <div className="mt-4 rounded-lg bg-sky-50 p-3 text-sm text-sky-900">
                {first} started the work. When it is finished you will be asked to check it.
              </div>
            )}
          </section>

          {booking.status === "Quote sent" && (
            <section className="detail-section" aria-label="Price from the workman">
              <h3>{first} sent a price</h3>
              <p className="text-2xl font-semibold">{formatINR(booking.quoteAmount)}</p>
              <p className="text-sm text-muted-foreground">
                About {booking.quoteDays} day{booking.quoteDays > 1 ? "s" : ""} of work.
                {booking.quoteNote && ` “${booking.quoteNote}”`}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {booking.advance > 0
                  ? `You already paid ${formatINR(booking.advance)} as the visit charge. `
                  : "The visit was free. "}
                If you accept, it is counted inside this price and you pay the remaining{" "}
                {formatINR(Math.max(0, booking.quoteAmount - booking.advance))} to {first} after the
                work. If you say no, nothing more is due.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  loading={busy}
                  onClick={() => {
                    send({ type: "respondQuote", id: booking.id, at: at(), accept: true });
                    toast.success("Price accepted");
                  }}
                >
                  <Check size={15} /> Accept {formatINR(booking.quoteAmount)}
                </Button>
                <Button variant="outline" onClick={() => setDeclineOpen(true)}>
                  No thanks
                </Button>
              </div>
            </section>
          )}

          {booking.status === "Awaiting confirmation" && booking.doneAt && (
            <section className="detail-section" aria-label="Check the work">
              <h3>{first} says the work is done</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Was the work done properly? Tap Confirm if it is fine. Settle the work price directly with {first}. If something is wrong,
                report it before the time below ends. You can rate {first} after.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  loading={busy}
                  onClick={() => {
                    dispatch({ type: "confirmDone", id: booking.id, at: at(), actor: "customer" });
                    toast.success("Thanks. The booking is complete.");
                  }}
                >
                  <Check size={15} /> Confirm: the work is fine
                </Button>
                <Button variant="outline" onClick={() => setIssueOpen((v) => !v)}>
                  <AlertTriangle size={15} /> Report a problem
                </Button>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Timer size={13} />
                {now && confirmLeft > 0
                  ? `If you do nothing, the work is accepted in ${formatCountdown(confirmLeft)} and the visit charge goes to ${first}.`
                  : "Checking…"}
              </p>
            </section>
          )}

          {booking.status === "Disputed" && booking.issueBy === "worker" && (
            <section className="detail-section" aria-label="Were you home?">
              <h3>Were you available?</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {first} says they reached your address and could not meet you. Please tell us what happened. If you were not available, the
                visit charge goes to {first} and the platform charge is not refunded. If you were home, our team checks with both sides and you
                are refunded in full when that is confirmed.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    dispatch({ type: "answerNotHome", id: booking.id, wasHome: false });
                    toast.success("Thanks. The booking is closed.");
                  }}
                >
                  I was not available
                </Button>
                <Button
                  onClick={() => {
                    dispatch({ type: "answerNotHome", id: booking.id, wasHome: true });
                    toast.success("Thanks. Our team will check with both sides.");
                  }}
                >
                  I was at home
                </Button>
              </div>
            </section>
          )}

          {booking.status === "Disputed" && (
            <section className="detail-section" aria-label="Problem reported">
              <h3>The SaaraKaam team is looking at this</h3>
              <p className="text-sm">“{booking.issueReason}”</p>
              <p className="mt-2 text-xs text-muted-foreground">
                We check the photos and both sides, and reply within 2 working days.
              </p>
            </section>
          )}

          {issueOpen && booking.status !== "Disputed" && (
            <section className="detail-section" aria-label="Report a problem">
              <h3>What went wrong?</h3>
              <Textarea
                rows={3}
                maxLength={400}
                value={issue}
                onChange={(e) => setIssue(e.target.value)}
                placeholder="For example: the tap still leaks, or the workman did not come"
                aria-label="Describe the problem"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Do not write phone numbers. At least 10 letters. The team decides after checking the
                photos.
              </p>
              <Button
                className="mt-2"
                onClick={() => {
                  if (issue.trim().length < 10) {
                    toast.error("Please write a little more");
                    return;
                  }
                  send({ type: "raiseIssue", id: booking.id, at: at(), reason: issue });
                  setIssueOpen(false);
                  setIssue("");
                  toast("Problem reported", {
                    description: "We will reply within 2 working days.",
                  });
                }}
              >
                Send to the team
              </Button>
            </section>
          )}

          {worker && (
            <>
            <section className="detail-section assigned-professional-card">
              <h3>Your Assigned Professional</h3>
              <div className="flex items-center gap-3">
                <WorkerAvatar worker={worker} size={64} />
                <div className="min-w-0 flex-1">
                  <Link
                    to="/workers/$workerId"
                    params={{ workerId: workerProfileParam(worker) }}
                    className="font-semibold hover:underline"
                  >
                    {worker.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {worker.area}, {worker.city}
                  </p>
                  {worker.reviews > 0 && (
                    <p className="booking-professional-rating">
                      <Star size={13} fill="currentColor" /> {worker.rating.toFixed(1)} <span>({worker.reviews} reviews)</span>
                    </p>
                  )}
                </div>
                {!closed && !completed && (
                  <Button variant="outline" size="sm" onClick={chat}>
                    <MessageCircle size={14} /> Chat
                  </Button>
                )}
              </div>
              {worker.portfolio?.length > 0 && (
                <div className="mt-4">
                  <h4 className="mb-2 text-sm font-semibold">Work &amp; portfolio</h4>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {worker.portfolio.map((src, i) => (
                      <img
                        key={i}
                        src={src}
                        alt={`${worker.name} portfolio photo ${i + 1}`}
                        loading="lazy"
                        className="aspect-square w-full rounded-lg object-cover"
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
            <section className="detail-section booking-contact-card">
              <h3>Communication &amp; Contact</h3>
              {!completed ? (
                <>
                  <ContactActions worker={worker} unlocked={unlocked} message={message} />
                  <div className="mt-3">
                    <SocialLinks worker={worker} />
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  This booking is complete. Worker call, WhatsApp and chat are no longer available
                  from booking history.
                </p>
              )}
            </section>
            </>
          )}

          <section className="detail-section booking-location-card">
            <h3>Where the workman comes</h3>
            {booking.sizeLabel && (
              <p className="text-sm text-muted-foreground">{booking.sizeLabel}</p>
            )}
            <p className="flex flex-wrap items-center gap-2">
              {booking.address}, {booking.area}, {booking.city}
              {booking.addressLabel && <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{booking.addressLabel === "home" ? "Home" : booking.addressLabel === "office" ? "Office" : "Other"}</span>}
            </p>
            {booking.addressLabel === "other" && booking.addressLabelNote && <p className="mt-1 text-sm text-muted-foreground">{booking.addressLabelNote}</p>}
            <div className="mt-2">
              {booking.contactName && (
                <p className="mb-2 text-sm">
                  For <strong>{booking.contactName}</strong>
                  {booking.contactPhone ? ` · ${booking.contactPhone}` : ""}
                </p>
              )}
              <MapLinks
                mapsUrl={booking.mapsUrl}
                address={`${booking.address}, ${booking.area}, ${booking.city}`}
                lat={booking.lat}
                lng={booking.lng}
                showMap
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {booking.status === "Awaiting payment" || booking.status === "Requested"
                ? "Shared with the workman after you pay."
                : "The worker received this address and the Google Maps link."}
            </p>
          </section>

          {booking.status === "Confirmed" && !visited && worker && (
            <section className="detail-section">
              <h3 className="flex items-center gap-2">
                <BellRing size={16} /> Make sure {first} knows
              </h3>
              <p className="text-sm text-muted-foreground">
                {first} is told by app alert and WhatsApp. If you want to be extra sure, send the
                details yourself. It is free and works even if {first}&rsquo;s app is closed.
              </p>
              <div className="mt-2">
                {demoWorker ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      toast("Sample worker", {
                        description:
                          "On a real worker this opens WhatsApp with the booking details and your map link filled in.",
                      })
                    }
                  >
                    Send details on WhatsApp
                  </Button>
                ) : (
                  <Button asChild variant="outline" size="sm">
                    <a
                      href={whatsappUrl(worker.contact.whatsapp || worker.contact.phone, message)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Send details on WhatsApp
                    </a>
                  </Button>
                )}
              </div>
            </section>
          )}

          {visited &&
            !booking.startedAt &&
            ["Confirmed", "Quote sent"].includes(booking.status) && (
              <section className="detail-section">
                <h3>Not going ahead with {first}?</h3>
                <p className="text-sm text-muted-foreground">
                  {first} has visited. If you do not want to hire {first}, you can close this
                  booking. It is not a cancellation: SaaraKaam only brings you and the workman
                  together, so the visit charge goes to {first} and the visit and platform charges
                  are not refunded.
                </p>
                <Button
                  className="mt-2"
                  size="sm"
                  variant="outline"
                  onClick={() => setRejectOpen(true)}
                >
                  I do not want to hire {first}
                </Button>
              </section>
            )}
          {booking.status === "Completed" && booking.metOnly && (
            <section className="detail-section">
              <h3>{booking.issueBy === "worker" ? "Booking closed" : "Meeting done"}</h3>
              <p className="text-sm">
                {booking.issueBy === "worker"
                  ? `${first} reached your address and you were not available. The visit charge went to ${first} and the platform charge is not refunded. Nothing more is due.`
                  : `You met ${first} and chose not to go ahead. The visit charge went to ${first}. Nothing more is due.`}
              </p>
            </section>
          )}
          {booking.status === "Completed" && !booking.metOnly && (
            <section className="detail-section">
              <h3>How was {first}?</h3>
              {booking.rating ? (
                <>
                  <span className="rating-done">
                    <Star size={13} fill="currentColor" /> You rated {booking.rating}/5. Thank you.
                  </span>
                  {booking.feedback && (
                    <p className="mt-2 text-sm text-muted-foreground">“{booking.feedback}”</p>
                  )}
                </>
              ) : (
                <RateBox
                  who={booking.provider}
                  onSubmit={(rating, feedback) => {
                    dispatch({ type: "rateBooking", id: booking.id, rating, feedback });
                    toast.success("Thanks for your feedback");
                  }}
                />
              )}
              {worker && (
                <div className="mt-3">
                  <Button asChild size="sm">
                    <Link
                      to="/workers/$workerId"
                      params={{ workerId: workerProfileParam(worker) }}
                      search={{ again: booking.id }}
                    >
                      <Repeat size={14} /> Book {first} again
                    </Link>
                  </Button>
                </div>
              )}
            </section>
          )}

        </div>

        <aside className="booking-details-sidebar">
          <section className="booking-panel self-start rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <span className="panel-kicker">Booking Payment</span>
          {finding ? (
            <p className="mt-2 text-sm text-muted-foreground">
              The visit charge depends on the worker who accepts. You will see it, and pay it, only after someone accepts.
            </p>
          ) : (
            <div className="price-breakdown">
              <div>
                <span>Visit charge to {first}</span>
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
                <span>{booking.txn ? "Paid online" : "To pay after the workman accepts"}</span>
                <strong>{formatINR(booking.total)}</strong>
              </div>
            </div>
          )}
          <div className="booking-id-row mt-3">
            <span>Booking ID <strong>{refCode("BK", booking.id)}</strong></span>
            <button type="button" className="booking-copy-id" aria-label="Copy booking ID" title="Copy booking ID"
              onClick={() => {
                void navigator.clipboard.writeText(refCode("BK", booking.id))
                  .then(() => toast.success("Booking ID copied"))
                  .catch(() => toast.error("Could not copy booking ID"));
              }}>
              <Copy size={14} />
            </button>
          </div>
          {booking.txn && (
            <p className="mt-2 break-all text-xs text-muted-foreground">
              Payment ID {refCode("PY", booking.txn)} · {booking.method} · {booking.txn}
            </p>
          )}
          <div className="mt-3 grid gap-2">
            {(booking.status === "Confirmed" || booking.status === "In progress") &&
              !visited &&
              !issueOpen && (
                <Button variant="outline" size="sm" onClick={() => setIssueOpen(true)}>
                  <AlertTriangle size={14} /> Workman did not come / problem
                </Button>
              )}
            {(booking.status === "Requested" ||
              booking.status === "Awaiting payment" ||
              (booking.status === "Confirmed" && !visited)) &&
              (cancelClosed ? (
                <p className="text-xs text-muted-foreground" role="note">
                  {cancelClosed}
                </p>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setCancelOpen(true)}>
                  Cancel booking
                </Button>
              ))}
            {visited && ["Confirmed", "In progress"].includes(booking.status) && (
              <p className="basis-full text-xs text-muted-foreground">
                The visit code was entered, so the workman is at your place. This booking can no
                longer be cancelled and the visit charge is not refunded. If something is wrong with
                the work, use “Report a problem” after it is done.
              </p>
            )}
          </div>
          {!apiEnabled &&
            (live || booking.status === "Requested" || booking.status === "Awaiting payment") &&
            booking.status !== "Completed" && (
              <details className="mt-4 rounded-lg border border-dashed border-border p-2.5 text-xs">
                <summary className="cursor-pointer font-medium">Demo controls</summary>
                <p className="my-2 text-muted-foreground">
                  Stand in for the workman while there is no backend.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {booking.status === "Confirmed" && !visited && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        send({
                          type: "verifyVisit",
                          id: booking.id,
                          code: booking.visitCode,
                          at: at(),
                        })
                      }
                    >
                      Workman arrives and enters the code
                    </Button>
                  )}
                  {booking.status === "Awaiting payment" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        send({
                          type: "expireStale",
                          at: new Date(Date.parse(booking.payBy || at()) + 1000).toISOString(),
                        })
                      }
                    >
                      Payment time runs out
                    </Button>
                  )}
                  {booking.status === "Confirmed" &&
                    visited &&
                    visit &&
                    booking.quoteStatus !== "Accepted" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          send({
                            type: "workerQuote",
                            id: booking.id,
                            at: at(),
                            amount: Math.max(booking.servicePrice * 20, 4000),
                            days: 3,
                            note: "Seen the work. Material and labour included.",
                          })
                        }
                      >
                        Workman visits and quotes
                      </Button>
                    )}
                  {booking.status === "Confirmed" &&
                    visited &&
                    (!visit || booking.quoteStatus === "Accepted") && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          send({
                            type: "startWork",
                            id: booking.id,
                            at: at(),
                            photos: [SAMPLE_PHOTO],
                          })
                        }
                      >
                        Workman starts work
                      </Button>
                    )}
                  {(booking.status === "In progress" ||
                    (booking.status === "Confirmed" && visited && !visit)) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        send({
                          type: "markDone",
                          id: booking.id,
                          at: at(),
                          finalAmount: visit ? booking.quoteAmount : booking.servicePrice,
                          receivedAmount: 0,
                          note: "Work finished and area cleaned.",
                          photos: [SAMPLE_PHOTO],
                        })
                      }
                    >
                      Workman marks done
                    </Button>
                  )}
                  {booking.status === "Awaiting confirmation" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        send({
                          type: "expireStale",
                          at: new Date(Date.parse(booking.confirmBy || at()) + 1000).toISOString(),
                        })
                      }
                    >
                      Skip the wait (auto-confirm)
                    </Button>
                  )}
                  {booking.status === "Requested" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          send({
                            type: "workerRespondBooking",
                            id: booking.id,
                            response: "accept",
                            at: at(),
                          })
                        }
                      >
                        Workman accepts
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          send({
                            type: "workerRespondBooking",
                            id: booking.id,
                            response: "decline",
                            at: at(),
                          })
                        }
                      >
                        Workman declines
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          send({
                            type: "expireStale",
                            at: new Date(
                              Date.parse(booking.expiresAt || at()) + 1000,
                            ).toISOString(),
                          })
                        }
                      >
                        No reply
                      </Button>
                    </>
                  )}
                </div>
              </details>
            )}
          </section>
          {booking.events.length > 0 && (
            <section className="detail-section booking-history-card">
              <h3>Booking History</h3>
              <Timeline events={booking.events} />
            </section>
          )}
        </aside>
      </div>
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel this booking?"
        description={
          booking.status === "Requested" || booking.status === "Awaiting payment"
            ? "Nothing has been charged, so nothing is lost."
            : earlyCancel
              ? booking.advance === 0
                ? "This booking has a free visit, so there is no visit charge to refund. The platform charge is not refunded."
                : `You are cancelling early enough. ${formatINR(booking.advance)} (the visit charge) is refunded to your original payment method, usually within 2 to 24 hours. The platform charge is not refunded.`
              : `This is less than ${state.adminSettings.freeCancelHours} hours before the visit (or the free-cancel time for an urgent job has passed). The visit charge stays with ${first}. The platform charge is not refunded.`
        }
        confirmLabel="Cancel booking"
        destructive
        loading={cancelling}
        onConfirm={() => {
          setCancelling(true);
          dispatch({
            type: "setBookingStatus",
            id: booking.id,
            status: "Cancelled",
            at: at(),
            actor: "user",
          });
        }}
      />
      <ConfirmDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title={`Do not hire ${first}?`}
        description={`${first} has already visited. The visit charge of ${formatINR(booking.advance)} goes to ${first} and the platform charge is not refunded. Nothing more is due.`}
        confirmLabel="Close this booking"
        destructive
        onConfirm={() => {
          send({
            type: "rejectVisit",
            id: booking.id,
            at: at(),
            reason: "The customer chose not to go ahead",
          });
          toast("Booking closed");
        }}
      />
      <ConfirmDialog
        open={declineOpen}
        onOpenChange={setDeclineOpen}
        title="Say no to this price?"
        description={`${first} came and looked at the work, so the visit charge of ${formatINR(booking.advance)} stays with ${first}. Nothing more is due.`}
        confirmLabel="Say no"
        destructive
        onConfirm={() => {
          send({ type: "respondQuote", id: booking.id, at: at(), accept: false });
          toast("Price declined");
        }}
      />
      </div>
    </PageFrame>
    </div>
  );
}

function RateBox({
  who,
  onSubmit,
}: {
  who: string;
  onSubmit: (rating: number, feedback: string) => void;
}) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  return (
    <div>
      <span className="rate-row" role="group" aria-label={`Rate ${who}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            aria-pressed={rating === n}
            onClick={() => setRating(n)}
          >
            <Star size={20} fill={n <= rating ? "currentColor" : "none"} />
          </button>
        ))}
      </span>
      {rating > 0 && (
        <div className="mt-3 grid gap-2">
          <textarea
            className="full-select"
            style={{ minHeight: 80, padding: 10 }}
            maxLength={400}
            placeholder={
              rating <= 3
                ? "What went wrong? SaaraKaam reads this."
                : "Tell others what was good (optional)"
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <small className="text-muted-foreground">
            Do not write phone numbers. {text.length}/400
          </small>
          <Button size="sm" onClick={() => onSubmit(rating, text.trim())}>
            Send feedback
          </Button>
        </div>
      )}
    </div>
  );
}
