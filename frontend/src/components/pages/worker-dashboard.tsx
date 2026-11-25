import { apiEnabled } from "@/lib/api";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  BellRing,
  CalendarDays,
  Check,
  Download,
  MapPin,
  MessageSquareText,
  Phone,
  Send,
  Share2,
  Smartphone,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { SAMPLE_PHOTO } from "./booking-detail";
import { toast } from "sonner";
import { PageFrame, SectionHeading } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ProofPicker, ProofGallery, Timeline } from "@/components/workers/lifecycle";
import { ProTab, ScheduleTab } from "@/components/workers/worker-tools";
import { IdCheckCard } from "@/components/workers/id-check";
import { MapLinks, WorkerAvatar } from "@/components/workers/worker-ui";
import { containsPhoneNumber, whatsappUrl } from "@/lib/contact";
import { formatDay } from "@/lib/schedule";
import { quoteProblem } from "@/lib/flow";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { nowIso, useDemoState } from "@/lib/demo-state";
import {
  type PushState,
  askForPush,
  isIos,
  isStandalone,
  pushState,
  showTestAlert,
} from "@/lib/push";
import { WalletCard } from "@/components/workers/wallet-card";
import { formatINR, isDemoPhone } from "@/lib/sabkaam";
import { leadsLeft, uid, workerEarnings } from "@/lib/store";
import { formatCountdown, useNow } from "@/lib/use-now";
import { type WorkRequest, profileChecks, profilePercent, tradeOf } from "@/lib/workers";
import { PickAnother } from "@/components/workers/pick-another";
import { WorkerRulesTab } from "@/components/workers/worker-rules";
import { ConfirmDialog, EmptyState, StatusChip, Time } from "./shared";

export const WORKER_TABS = [
  "requests",
  "completed",
  "time",
  "pro",
  "alerts",
  "profile",
  "rules",
  "earnings",
] as const;
export type WorkerTab = (typeof WORKER_TABS)[number];
/** Bookings that are finished one way or another. They live on the Completed page, not in Requests. */
const DONE_STATUSES: string[] = ["Completed", "Declined", "Expired", "Cancelled"];
const TAB_LABEL: Record<WorkerTab, string> = {
  requests: "Requests",
  completed: "Completed",
  time: "My time & area",
  pro: "Plans",
  alerts: "How you get alerts",
  profile: "My profile",
  rules: "Rules & payments",
  earnings: "Earnings",
};

export function WorkerDashboardPage({ tab: tabParam }: { tab: WorkerTab }) {
  const { state, me, dispatch } = useDemoState();
  const navigate = useNavigate();
  const setTab = (tab: WorkerTab) => navigate({ to: "/worker", search: { tab }, replace: true });

  if (!me)
    return (
      <PageFrame
        eyebrow="For workmen"
        title="Get bookings from people near you."
        description="Plumbers, electricians, carpenters, painters, photographers and more. Free to join."
      >
        <EmptyState
          image="worker-handshake"
          title="You have not set up a workman profile."
          text="You can still book workers as a customer. One account does both."
          action={
            <Button asChild>
              <Link to="/worker/setup">
                Become a worker <ArrowRight size={15} />
              </Link>
            </Button>
          }
        />
      </PageFrame>
    );

  const trade = tradeOf(me.trade);
  const requests = state.workRequests.filter((r) => r.workerId === me.id);
  const fresh = requests.filter((r) => r.status === "New").length;
  const earnings = workerEarnings(state);

  return (
    <PageFrame
      eyebrow="Workman mode"
      title={`Hello, ${me.name.split(" ")[0]}`}
      description={`${trade?.label} · ${me.area}, ${me.city}`}
      action={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/workers/$workerId" params={{ workerId: me.id }}>
              View public profile
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/worker/setup">Edit profile</Link>
          </Button>
        </div>
      }
    >
      {me.status !== "Live" && (
        <div className="inline-alert" role="status">
          Your profile is <StatusChip status={me.status} />.{" "}
          {me.status === "Pending review"
            ? "The team checks new profiles within a day. Customers cannot see it yet."
            : me.reason || "Edit your profile and submit again."}
        </div>
      )}
      {(me.noShows ?? 0) > 0 && (
        <div
          className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900"
          role="alert"
        >
          <strong className="block">
            You have missed {me.noShows} booked visit{me.noShows === 1 ? "" : "s"}.
          </strong>
          If you do not reach the customer within one hour of the booked time, the booking is
          cancelled, the customer gets a full refund, and you lose 1 customer. Three missed bookings
          pause your profile until Support reviews it. Only an admin can reactivate your profile. Message the customer in chat if you will be late.
        </div>
      )}
      {me.status === "Live" && !me.verified && (
        <div className="mb-4">
          <IdCheckCard verified={false} name={me.name} />
        </div>
      )}
      {leadsLeft(state, me) < 1 && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900"
        >
          <span>
            <strong className="block">
              You have 0 customers left. You are hidden from customers.
            </strong>
            <small>
              Every day without a plan, new customers book someone else. Get a plan now to be listed
              again.
            </small>
          </span>
          <Button asChild size="sm" variant="destructive">
            <Link to="/worker" search={{ tab: "pro" }}>
              Get a plan
            </Link>
          </Button>
        </div>
      )}
      <div className="worker-dashboard-profilebar mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <WorkerAvatar worker={me} size={48} />
          <div>
            <strong className="flex items-center gap-1">
              {me.name} {me.verified && <BadgeCheck size={15} className="text-emerald-600" />}
            </strong>
            <small className="text-muted-foreground">
              {me.reviews ? `${me.rating.toFixed(1)} ★ (${me.reviews})` : "New workman"} ·{" "}
              {me.jobsDone} jobs
            </small>
          </div>
        </div>
        <Link
          to="/worker"
          search={{ tab: "pro" }}
          className={`text-sm font-medium underline ${leadsLeft(state, me) < 1 ? "text-destructive" : ""}`}
        >
          {leadsLeft(state, me)} customer{leadsLeft(state, me) === 1 ? "" : "s"} left
        </Link>
        <label className="flex items-center gap-2 text-sm font-medium">
          Taking bookings
          <Switch
            checked={me.accepting}
            onCheckedChange={(v) => {
              dispatch({ type: "setWorkerAccepting", id: me.id, accepting: v });
              toast(v ? "You are listed again" : "You are hidden from search", {
                description: v ? "Customers can book you." : "Existing bookings are not affected.",
              });
            }}
            aria-label="Taking bookings"
          />
        </label>
      </div>

      <div className="activity-stats worker-dashboard-stats">
        <span>
          <strong>{fresh}</strong>
          <small>New requests</small>
        </span>
        <span>
          <strong>
            {
              requests.filter((r) =>
                ["Accepted", "Quote sent", "In progress", "Awaiting confirmation"].includes(
                  r.status,
                ),
              ).length
            }
          </strong>
          <small>Upcoming jobs</small>
        </span>
        <span>
          <strong>{formatINR(earnings.total)}</strong>
          <small>Earned</small>
        </span>
        <span>
          <strong>{profilePercent(me)}%</strong>
          <small>Profile strength</small>
        </span>
      </div>

      <div className="filter-tabs worker-dashboard-tabs" role="tablist" aria-label="Worker sections">
        {WORKER_TABS.map((t) => (
          <Button
            key={t}
            role="tab"
            aria-selected={tabParam === t}
            variant={tabParam === t ? "default" : "outline"}
            size="sm"
            onClick={() => setTab(t)}
          >
            {TAB_LABEL[t]}{" "}
            {t === "requests" && fresh > 0 && <span className="tab-count">{fresh}</span>}
          </Button>
        ))}
      </div>

      {tabParam === "requests" && (
        <section>
          <SectionHeading
            title="Booking requests"
            action={
              apiEnabled ? undefined : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={me.status !== "Live"}
                  onClick={() => {
                    dispatch({
                      type: "receiveWorkRequest",
                      id: uid("req"),
                      at: nowIso(),
                      customerIndex: requests.length,
                    });
                    toast("Sample booking added", {
                      description: "This stands in for a real customer paying and booking you.",
                    });
                  }}
                >
                  <Send size={14} /> Send me a sample booking
                </Button>
              )
            }
          />
          <PickAnother requests={requests} />
          {requests.filter((r) => !DONE_STATUSES.includes(r.status)).length === 0 ? (
            <EmptyState
              title="No requests yet."
              text={
                me.status === "Live"
                  ? "When someone books you, it appears here and you get an alert on your phone."
                  : "Requests start once your profile is approved."
              }
            />
          ) : (
            <div className="grid gap-3">
              {requests
                .filter((r) => !DONE_STATUSES.includes(r.status))
                .map((r) => (
                  <RequestCard key={r.id} r={r} />
                ))}
            </div>
          )}
        </section>
      )}
      {tabParam === "completed" && (
        <section>
          <SectionHeading title="Finished bookings" />
          {requests.filter((r) => DONE_STATUSES.includes(r.status)).length === 0 ? (
            <EmptyState
              title="Nothing finished yet."
              text="Completed, declined and expired bookings are kept here."
            />
          ) : (
            <div className="grid gap-3">
              {requests
                .filter((r) => DONE_STATUSES.includes(r.status))
                .map((r) => (
                  <RequestCard key={r.id} r={r} />
                ))}
            </div>
          )}
        </section>
      )}
      {tabParam === "time" && <ScheduleTab me={me} />}
      {tabParam === "pro" && <ProTab me={me} />}
      {tabParam === "alerts" && <AlertsTab />}
      {tabParam === "rules" && <WorkerRulesTab />}
      {tabParam === "profile" && (
        <section className="grid gap-3">
          <SectionHeading title="Make your profile stronger" />
          <div
            className="h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={profilePercent(me)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full bg-emerald-600" style={{ width: `${profilePercent(me)}%` }} />
          </div>
          <ul className="grid gap-2">
            {profileChecks(me).map((c) => (
              <li
                key={c.key}
                className="flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-sm"
              >
                <span
                  className={`mt-0.5 grid h-5 w-5 place-items-center rounded-full ${c.done ? "bg-emerald-600 text-white" : "border border-border"}`}
                >
                  {c.done && <Check size={12} />}
                </span>
                <span>
                  <strong className="block">{c.label}</strong>
                  {!c.done && <small className="text-muted-foreground">{c.hint}</small>}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to="/worker/setup">Edit profile</Link>
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                const url = `${window.location.origin}/workers/${me.id}`;
                try {
                  if (navigator.share)
                    await navigator.share({ title: `${me.name} on SaaraKaam`, url });
                  else {
                    await navigator.clipboard.writeText(url);
                    toast.success("Profile link copied", {
                      description: "Share it on WhatsApp or Instagram to get bookings.",
                    });
                  }
                } catch {
                  /* share sheet closed */
                }
              }}
            >
              <Share2 size={14} /> Share my profile
            </Button>
          </div>
          {me.verified && <IdCheckCard verified />}
        </section>
      )}
      {tabParam === "earnings" && (
        <section>
          <SectionHeading title="Earnings" />
          <WalletCard />
          <div className="activity-stats">
            <span>
              <strong>{formatINR(earnings.total)}</strong>
              <small>Job value, settled with customers</small>
            </span>
            <span>
              <strong>{formatINR(earnings.pending)}</strong>
              <small>On accepted jobs</small>
            </span>
            <span>
              <strong>{earnings.jobs}</strong>
              <small>Jobs completed</small>
            </span>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">
            You collect the job price from the customer directly (cash or UPI). SaaraKaam takes no
            commission on it. The visit charge reaches your wallet when the job is finished.
          </p>
          {requests.filter((r) => r.status === "Completed").length === 0 ? (
            <EmptyState
              title="No completed jobs yet."
              text="Accept a request and mark it done to see your earnings here."
            />
          ) : (
            <div className="activity-list">
              {requests
                .filter((r) => r.status === "Completed")
                .map((r) => (
                  <article key={r.id} className="earn-row">
                    <span className="activity-entry-icon activity-booking">
                      <Wallet size={17} />
                    </span>
                    <span className="earn-main">
                      <strong>{r.customer}</strong>
                      <small>
                        {r.area} · <Time iso={r.createdAt} mode="date" />
                      </small>
                    </span>
                    <strong className="earn-amount">{formatINR(r.payout)}</strong>
                    {r.feedback && (
                      <small className="earn-feedback">Customer feedback: “{r.feedback}”</small>
                    )}
                  </article>
                ))}
            </div>
          )}
        </section>
      )}
    </PageFrame>
  );
}

function RequestCard({ r }: { r: WorkRequest }) {
  const { state, dispatch, busyFor } = useDemoState();
  const [notHomeOpen, setNotHomeOpen] = useState(false);
  const busy = busyFor(r.id);
  const now = useNow(1000);
  const me = state.workers.find((w) => w.id === r.workerId);
  const credits = me ? leadsLeft(state, me) : 0;
  const [code, setCode] = useState("");
  const paid = ["Accepted", "Quote sent", "In progress", "Awaiting confirmation"].includes(
    r.status,
  );
  const visited = r.visitedAt !== "";
  const payLeft = r.status === "Awaiting payment" && r.payBy && now ? Date.parse(r.payBy) - now : 0;
  const left = r.status === "New" && now ? Date.parse(r.expiresAt) - now : 0;
  const confirmLeft =
    r.status === "Awaiting confirmation" && r.confirmBy && now ? Date.parse(r.confirmBy) - now : 0;
  const demo = isDemoPhone(r.phone);
  const visit = r.kind === "visit";
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState({ amount: "", days: "1", note: "" });
  const [done, setDone] = useState({ amount: String(r.budget), received: "0", note: "" });
  const [before, setBefore] = useState<string[]>([]);
  const [after, setAfter] = useState<string[]>([]);
  const [error, setError] = useState("");
  const act = (response: "accept" | "decline") => {
    dispatch({ type: "respondRequest", id: r.id, response, at: nowIso() });
    toast(
      response === "accept"
        ? `Accepted. The customer has ${state.adminSettings.payWindowMins} minutes to pay.`
        : "Declined.",
    );
  };
  const sendQuote = () => {
    const amount = Number(quote.amount.replace(/,/g, ""));
    const days = Number(quote.days);
    const problem =
      quoteProblem(amount, days) ??
      (containsPhoneNumber(quote.note) ? "Do not write phone numbers in the note." : null);
    if (problem) return setError(problem);
    setError("");
    dispatch({ type: "workerQuote", id: r.id, at: nowIso(), amount, days, note: quote.note });
    toast.success("Price sent to the customer");
  };
  const finish = () => {
    const amount = Number(done.amount.replace(/,/g, ""));
    const received = Number(done.received.replace(/,/g, "")) || 0;
    const problem = visit ? null : (quoteProblem(amount, 1) ?? null);
    if (problem) return setError(problem);
    if (after.length === 0) return setError("Add at least one photo of the finished work.");
    if (containsPhoneNumber(done.note)) return setError("Do not write phone numbers in the note.");
    setError("");
    dispatch({
      type: "markDone",
      id: r.id,
      at: nowIso(),
      finalAmount: visit ? r.quoteAmount : amount,
      receivedAmount: received,
      note: done.note,
      photos: after,
    });
    toast.success("Sent to the customer to confirm");
  };
  const canStart = r.status === "Accepted" && visited && (!visit || r.quoteStatus === "Accepted");
  const working = r.status === "In progress" || (r.status === "Accepted" && visited && !visit);
  const checkCode = () => {
    if (!/^\d{4}$/.test(code)) return setError("Enter the 4-digit code the customer shows you.");
    // With the server, the code is never sent to the worker's phone, so only the server can check it.
    if (!apiEnabled && code !== r.visitCode)
      return setError("That code does not match. Ask the customer again.");
    setError("");
    dispatch({ type: "verifyVisit", id: r.id, code, at: nowIso() });
    if (!apiEnabled)
      toast.success("Visit confirmed", {
        description: "Your visit charge moves to your wallet when the job is finished.",
      });
  };
  const money = r.finalAmount || (visit ? r.quoteAmount : r.budget);
  return (
    <article id={`req-${r.id}`} className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{r.customer}</h3>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <CalendarDays size={13} /> {formatDay(r.date)},{" "}
            {r.time === "ASAP" ? "as soon as possible" : r.time}
          </p>
          <p className="mt-1 flex flex-wrap gap-1.5">
            {r.urgent && <span className="new-mark">Urgent</span>}
            {visit && <span className="new-mark">Visit first, then price</span>}
            {r.sizeLabel && <span className="skill-chip">{r.sizeLabel}</span>}
          </p>
        </div>
        <div className="text-right">
          <StatusChip status={r.status} />
          {r.status === "New" && now > 0 && (
            <p className="mt-1 text-xs font-medium text-amber-700">
              {left > 0 ? `Answer in ${formatCountdown(left)}` : "Expiring…"}
            </p>
          )}
        </div>
      </div>
      <p className="mt-2 flex items-start gap-1.5 text-sm">
        <MapPin size={14} className="mt-0.5 shrink-0" />{" "}
        {paid || r.status === "Completed"
          ? r.address
          : `${r.area}, ${r.city} (full address after the customer pays)`}
      </p>
      {r.note && <p className="mt-1 rounded-md bg-muted/60 p-2 text-sm">“{r.note}”</p>}
      <dl className="mt-3 grid grid-cols-2 gap-2 text-center text-xs">
        <div className="rounded-lg bg-muted/50 p-2">
          <dt className="text-muted-foreground">Visit charge</dt>
          <dd className="font-semibold">
            {r.advancePaid === 0 ? "Free visit (new workman)" : formatINR(r.advancePaid)}
          </dd>
        </div>
        <div className="rounded-lg bg-muted/50 p-2">
          <dt className="text-muted-foreground">
            {visit && !r.quoteAmount ? "Job price" : "Job value"}
          </dt>
          <dd className="font-semibold">
            {visit && !r.quoteAmount ? "After the visit" : formatINR(money)}
          </dd>
        </div>
      </dl>
      {(paid || r.status === "Completed") && (
        <div className="mt-3">
          {r.contactName && (
            <p className="mb-2 rounded-lg bg-sky-50 p-2 text-sm text-sky-900">
              Booked for someone else. Go to the address below and ask for{" "}
              <strong>{r.contactName}</strong>.
            </p>
          )}
          <MapLinks mapsUrl={r.mapsUrl} address={r.address} lat={r.lat} lng={r.lng} showMap />
        </div>
      )}
      {r.status === "Awaiting payment" && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">
          You accepted. Waiting for the customer to pay.{" "}
          {now > 0 && (payLeft > 0 ? `${formatCountdown(payLeft)} left.` : "Checking…")}
        </p>
      )}
      {r.status === "Accepted" && !visited && (
        <div className="mt-3 grid gap-2 rounded-lg border border-border p-3">
          {!r.leftAt && (
            <Button
              size="sm"
              variant="outline"
              loading={busy}
              onClick={() => {
                dispatch({ type: "leftForVisit", id: r.id, at: nowIso() });
                toast.success("Customer told you are on the way");
              }}
            >
              I have left for the visit
            </Button>
          )}
          {r.leftAt && (
            <small className="text-muted-foreground">Customer knows you are on the way.</small>
          )}
          {r.leftAt && state.serverLive && (
            <>
              <Button size="sm" variant="ghost" onClick={() => setNotHomeOpen(true)}>
                I reached but the customer is not at home
              </Button>
              <ConfirmDialog
                open={notHomeOpen}
                onOpenChange={setNotHomeOpen}
                title="Customer not at home?"
                description="Only report this if you are at the address and could not meet the customer. The SaaraKaam team will call the customer. If they confirm, your visit charge is added to your wallet. If they were home, they are refunded."
                confirmLabel="Send report"
                destructive
                onConfirm={() => {
                  dispatch({ type: "reportNotHome", id: r.id, at: nowIso() });
                  toast.success("Reported. The support team will check with the customer.");
                  setNotHomeOpen(false);
                }}
              />
            </>
          )}
          <strong className="text-sm">When you reach, ask for the 4-digit visit code</strong>
          <p className="text-xs text-muted-foreground">
            Enter it to release your visit charge
            {r.advancePaid === 0 ? " (free visit: it confirms you came)" : ""}. No code, no payment.
          </p>
          <div className="flex gap-2">
            <Input
              inputMode="numeric"
              aria-label="Visit code"
              placeholder="0000"
              maxLength={4}
              className="w-28 text-center tracking-widest"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
            />
            <Button size="sm" onClick={checkCode} disabled={code.length !== 4} loading={busy}>
              Confirm visit
            </Button>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      {r.status === "New" && r.advancePaid === 0 && (
        <p className="mt-3 rounded-md bg-amber-50 p-2 text-xs text-amber-900" role="note">
          This is a free visit (new-worker offer), so no visit charge will be added to your wallet
          for it. Your job price is still yours.
        </p>
      )}
      {r.status === "New" && (
        <div className="mt-3 flex gap-2">
          <Button onClick={() => act("accept")} disabled={credits < 1} loading={busy}>
            {!busy && <Check size={14} />} {busy ? "Please wait…" : "Accept"}
          </Button>
          <Button variant="outline" onClick={() => act("decline")} disabled={busy}>
            <X size={14} /> Decline
          </Button>
          {credits < 1 && (
            <Link to="/worker" search={{ tab: "pro" }} className="self-center text-xs underline">
              No customers left. Add more
            </Link>
          )}
        </div>
      )}
      {["Accepted", "Quote sent", "In progress", "Awaiting confirmation"].includes(r.status) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {demo ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                toast("Sample customer", {
                  description: "Calling is switched off for sample customers.",
                })
              }
            >
              <Phone size={14} /> Call customer
            </Button>
          ) : (
            <Button asChild variant="outline" size="sm">
              <a href={`tel:+91${r.contactPhone || r.phone}`}>
                <Phone size={14} />{" "}
                {r.contactName ? `Call ${r.contactName.split(" ")[0]}` : "Call customer"}
              </a>
            </Button>
          )}
          {!demo && (
            <Button asChild variant="outline" size="sm">
              <a
                href={whatsappUrl(
                  r.contactPhone || r.phone,
                  `Hi ${(r.contactName || r.customer).split(" ")[0]}, I am on my way for your SaaraKaam booking.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageSquareText size={14} /> WhatsApp
              </a>
            </Button>
          )}
        </div>
      )}

      {r.status === "Accepted" && visited && visit && r.quoteStatus !== "Accepted" && (
        <div className="mt-3 grid gap-2 rounded-lg border border-border p-3">
          <strong className="text-sm">After you have seen the work, send your price</strong>
          <div className="grid grid-cols-2 gap-2">
            <Input
              inputMode="numeric"
              aria-label="Total price in rupees"
              placeholder="Total price ₹"
              value={quote.amount}
              onChange={(e) =>
                setQuote({ ...quote, amount: e.target.value.replace(/[^\d,]/g, "").slice(0, 9) })
              }
            />
            <Input
              inputMode="numeric"
              aria-label="Days needed"
              placeholder="Days needed"
              value={quote.days}
              onChange={(e) =>
                setQuote({ ...quote, days: e.target.value.replace(/\D/g, "").slice(0, 3) })
              }
            />
          </div>
          <Textarea
            rows={2}
            maxLength={300}
            aria-label="What the price includes"
            placeholder="What is included: material, labour, polish…"
            value={quote.note}
            onChange={(e) => setQuote({ ...quote, note: e.target.value })}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button size="sm" onClick={sendQuote}>
            <Send size={14} /> Send price
          </Button>
        </div>
      )}
      {r.status === "Quote sent" && (
        <p className="mt-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-900">
          You sent {formatINR(r.quoteAmount)} for {r.quoteDays} day{r.quoteDays > 1 ? "s" : ""}.
          Waiting for the customer to say yes.
        </p>
      )}

      {canStart && (
        <div className="mt-3 grid gap-2 rounded-lg border border-border p-3">
          <strong className="text-sm">Starting the work?</strong>
          <p className="text-xs text-muted-foreground">
            A photo of how it looks before you start protects you if there is a dispute later.
          </p>
          <ProofPicker value={before} onChange={setBefore} label="Before" />
          <div>
            <Button
              size="sm"
              loading={busy}
              onClick={() => {
                dispatch({ type: "startWork", id: r.id, at: nowIso(), photos: before });
                toast("Work started");
              }}
            >
              Start work
            </Button>
          </div>
        </div>
      )}
      {working && (
        <div className="mt-3">
          {!open ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Check size={14} /> Work is done
            </Button>
          ) : (
            <div className="grid gap-2 rounded-lg border border-border p-3">
              <strong className="text-sm">Finish the job</strong>
              {!visit && (
                <label className="grid gap-1 text-xs font-medium">
                  Final price ₹
                  <Input
                    inputMode="numeric"
                    value={done.amount}
                    onChange={(e) =>
                      setDone({
                        ...done,
                        amount: e.target.value.replace(/[^\d,]/g, "").slice(0, 9),
                      })
                    }
                  />
                </label>
              )}
              <label className="grid gap-1 text-xs font-medium">
                Already received from the customer ₹ (cash or UPI)
                <Input
                  inputMode="numeric"
                  value={done.received}
                  onChange={(e) =>
                    setDone({
                      ...done,
                      received: e.target.value.replace(/[^\d,]/g, "").slice(0, 9),
                    })
                  }
                />
              </label>
              <Textarea
                rows={2}
                maxLength={300}
                aria-label="Note about the work"
                placeholder="What you did (optional)"
                value={done.note}
                onChange={(e) => setDone({ ...done, note: e.target.value })}
              />
              <div>
                <p className="mb-1 text-xs font-medium">Photos of the finished work</p>
                <ProofPicker value={after} onChange={setAfter} label="After" />
              </div>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <Button size="sm" onClick={finish}>
                  Send to customer
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                The customer checks it. If they say nothing, it counts as accepted after a day.
              </p>
            </div>
          )}
        </div>
      )}
      {r.status === "Awaiting confirmation" && (
        <div className="mt-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-900">
          Waiting for the customer to confirm.{" "}
          {now && confirmLeft > 0
            ? `Accepted automatically in ${formatCountdown(confirmLeft)} if they say nothing.`
            : ""}
        </div>
      )}
      {r.status === "Disputed" && (
        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          The customer reported a problem: “{r.issueReason}”. The SaaraKaam team is checking the
          photos and will decide within 2 working days.
        </div>
      )}
      {(r.status === "Completed" || r.status === "Awaiting confirmation") && r.doneAt && (
        <div className="mt-3 grid gap-2">
          <ProofGallery title="Before" photos={r.proofBefore} />
          <ProofGallery title="After" photos={r.proofAfter} />
          <p className="text-xs text-muted-foreground">
            {r.daysTaken} day{r.daysTaken > 1 ? "s" : ""} · no commission, settled directly with the
            customer
          </p>
        </div>
      )}
      {r.events.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-muted-foreground">History</summary>
          <div className="mt-2">
            <Timeline events={r.events} />
          </div>
        </details>
      )}
      {!state.serverLive &&
        [
          "Awaiting payment",
          "Accepted",
          "Quote sent",
          "In progress",
          "Awaiting confirmation",
        ].includes(r.status) && (
          <details className="mt-3 rounded-lg border border-dashed border-border p-2.5 text-xs">
            <summary className="cursor-pointer font-medium">
              Demo controls (stand in for the customer)
            </summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {r.status === "Awaiting payment" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => dispatch({ type: "customerPaid", id: r.id, at: nowIso() })}
                >
                  Customer pays
                </Button>
              )}
              {r.status === "Accepted" && !visited && !state.serverLive && (
                <Button size="sm" variant="outline" onClick={() => setCode(r.visitCode)}>
                  Customer tells the code
                </Button>
              )}
              {r.status === "Quote sent" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    dispatch({ type: "respondQuote", id: r.id, at: nowIso(), accept: true })
                  }
                >
                  Customer accepts price
                </Button>
              )}
              {r.status === "Awaiting confirmation" && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      dispatch({ type: "confirmDone", id: r.id, at: nowIso(), actor: "customer" })
                    }
                  >
                    Customer confirms
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      dispatch({
                        type: "raiseIssue",
                        id: r.id,
                        at: nowIso(),
                        reason: "The finish is not what we agreed.",
                      })
                    }
                  >
                    Customer reports a problem
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      dispatch({
                        type: "expireStale",
                        at: new Date(Date.parse(r.confirmBy || nowIso()) + 1000).toISOString(),
                      })
                    }
                  >
                    Skip the wait
                  </Button>
                </>
              )}
              {r.status === "In progress" && (
                <span className="text-muted-foreground">Use “Work is done” above.</span>
              )}
              {r.status === "Accepted" && (
                <Button size="sm" variant="outline" onClick={() => setBefore([SAMPLE_PHOTO])}>
                  Add sample photo
                </Button>
              )}
              {open && (
                <Button size="sm" variant="outline" onClick={() => setAfter([SAMPLE_PHOTO])}>
                  Add sample “after” photo
                </Button>
              )}
            </div>
          </details>
        )}
    </article>
  );
}

function AlertsTab() {
  const { me } = useDemoState();
  const [push, setPush] = useState<PushState>("default");
  const [installEvent, setInstallEvent] = useState<
    (Event & { prompt: () => Promise<void> }) | null
  >(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setPush(pushState());
    setInstalled(isStandalone());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as Event & { prompt: () => Promise<void> });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", () => setInstalled(true));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  if (!me) return null;
  const sample = `*New SaaraKaam booking*\nAnjali · Dharampeth\nTomorrow 10:00 AM · ₹500\nMap: https://maps.app.goo.gl/…\nReply 1 to ACCEPT or 2 to DECLINE`;

  return (
    <section className="grid gap-3">
      <SectionHeading title="How you hear about a booking, even when the app is closed" />
      <p className="text-sm text-muted-foreground">
        Customers book on the website, but you should not have to keep it open. SaaraKaam tries
        these in order until you answer. The first three cost you nothing.
      </p>
      <ol className="grid gap-3">
        <li className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
                1
              </span>{" "}
              Phone alert{" "}
              <StatusChip
                status={push === "granted" ? "Active" : push === "denied" ? "Rejected" : "Pending"}
                label={
                  push === "granted"
                    ? "On"
                    : push === "denied"
                      ? "Blocked"
                      : push === "unsupported"
                        ? "Not supported"
                        : "Off"
                }
              />
            </h3>
            <span className="text-xs text-muted-foreground">Free · instant</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Add SaaraKaam to your home screen and allow alerts. You get a sound and vibration like
            any app. Works on Android Chrome with the browser closed.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!installed && installEvent && (
              <Button
                size="sm"
                onClick={async () => {
                  await installEvent.prompt();
                  setInstallEvent(null);
                }}
              >
                <Download size={14} /> Add to home screen
              </Button>
            )}
            {installed && (
              <span className="inline-flex items-center gap-1 text-sm text-emerald-700">
                <Check size={14} /> Installed
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={push === "unsupported" || push === "denied"}
              onClick={async () => {
                const result = push === "granted" ? "granted" : await askForPush();
                setPush(result);
                if (result === "granted") {
                  const ok = await showTestAlert();
                  toast[ok ? "success" : "error"](
                    ok
                      ? "Test alert sent. Check your notifications."
                      : "Could not show an alert on this device.",
                  );
                } else if (result === "denied")
                  toast.error("Alerts are blocked. Allow them in your browser's site settings.");
              }}
            >
              <BellRing size={14} /> {push === "granted" ? "Send a test alert" : "Allow alerts"}
            </Button>
          </div>
          {!installed && !installEvent && (
            <p className="mt-2 text-xs text-muted-foreground">
              {isIos()
                ? "On iPhone: tap Share, then “Add to Home Screen”. Alerts need iOS 16.4 or newer."
                : "On Android Chrome: open the ⋮ menu and choose “Add to Home screen” or “Install app”."}
            </p>
          )}
        </li>
        <li className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
                2
              </span>{" "}
              WhatsApp message
            </h3>
            <span className="text-xs text-muted-foreground">
              Free for you · sent to +91 {me.contact.whatsapp || me.contact.phone}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            If you have not opened the alert in 2 minutes, we message your WhatsApp with the booking
            and map link.
          </p>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-emerald-50 p-3 text-xs text-emerald-950">
            {sample}
          </pre>
        </li>
        <li className="rounded-xl border border-border bg-card p-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
              3
            </span>{" "}
            The customer can nudge you
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            After paying, the customer sees a “Send details on WhatsApp” button. It opens their
            WhatsApp with the job, address and map link already typed for you. No server needed.
          </p>
        </li>
        <li className="rounded-xl border border-border bg-card p-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-muted text-xs">4</span>{" "}
            SMS and a call from our team{" "}
            <span className="text-xs font-normal text-muted-foreground">
              backup, after 5–10 minutes
            </span>
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Only if you still have not answered. SMS costs the platform a few paise each, so it is
            the last step. If you never reply, the customer is refunded and offered someone else.
          </p>
        </li>
      </ol>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Smartphone size={13} /> These alerts begin when SaaraKaam goes live with its server. Phone
        alert permission and the install button already work today.
      </p>
    </section>
  );
}
