import { Mic, Plus, Square, Trash2, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PurchaseCheckout } from "@/components/checkout/purchase-checkout";
import { SectionHeading } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { type Action, leadsLeft } from "@/lib/store";
import { areasOf } from "@/lib/geo";
import { WORKER_PLANS, type WorkerPlan } from "@/lib/payments";
import { formatWorkerPlanOfferEnd, useWorkerPlanPricing } from "@/lib/worker-plan-pricing";
import { formatINR } from "@/lib/sabkaam";
import { supportReplyTargetLongLabel } from "@/lib/support-priority";
import { availabilityText, formatDay, isoDate, isReachableNow, parseIsoDate } from "@/lib/schedule";
import { HOURS_OPTIONS, WEEKDAY_OPTIONS, type Worker, planTier } from "@/lib/workers";

type SchedulePatch = Extract<Action, { type: "setWorkerSchedule" }>["patch"];
const MAX_VOICE_BYTES = 500_000;
const MAX_VOICE_SECONDS = 30;

/** Record a short spoken introduction. Falls back to picking an audio file when the browser cannot record. */
export function VoiceRecorder({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const canRecord =
    typeof window !== "undefined" &&
    "MediaRecorder" in window &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  const cleanup = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => cleanup, []);

  const toData = (blob: Blob) => {
    if (blob.size > MAX_VOICE_BYTES) {
      toast.error("That recording is too long. Keep it under 30 seconds.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string" && reader.result.startsWith("data:audio/"))
        onChange(reader.result);
      else toast.error("That file is not an audio recording.");
    };
    reader.readAsDataURL(blob);
  };

  const start = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const r = new MediaRecorder(s);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        cleanup();
        setRecording(false);
        toData(new Blob(chunks, { type: r.mimeType || "audio/webm" }));
      };
      recorder.current = r;
      r.start();
      setSeconds(0);
      setRecording(true);
      timer.current = window.setInterval(() => {
        setSeconds((n) => {
          if (n + 1 >= MAX_VOICE_SECONDS && r.state === "recording") r.stop();
          return n + 1;
        });
      }, 1000);
    } catch {
      cleanup();
      toast.error("Could not use the microphone", {
        description: "Allow the microphone in your browser, or choose an audio file instead.",
      });
    }
  };
  const stop = () => recorder.current?.state === "recording" && recorder.current.stop();

  return (
    <div className="grid gap-2">
      {value && (
        <div className="flex flex-wrap items-center gap-2">
          <audio controls src={value} className="max-w-full">
            <track kind="captions" />
          </audio>
          <Button type="button" variant="outline" size="sm" onClick={() => onChange("")}>
            <Trash2 size={14} /> Delete
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canRecord &&
          (recording ? (
            <Button type="button" size="sm" variant="destructive" onClick={stop}>
              <Square size={14} /> Stop ({seconds}s)
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => void start()}>
              <Mic size={14} /> {value ? "Record again" : "Record introduction"}
            </Button>
          ))}
        <label className="text-xs text-muted-foreground">
          <span className="mr-1">{canRecord ? "or" : "Choose"} an audio file:</span>
          <input
            type="file"
            accept="audio/*"
            aria-label="Choose an audio file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) toData(file);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Say your name, your work, how long you have done it and where you go. Up to 30 seconds. No
        phone number.
      </p>
    </div>
  );
}

/** Hours, days, busy dates, "I am out for an hour", service areas, urgent and voice. */
export function ScheduleTab({ me }: { me: Worker }) {
  const { dispatch, state } = useDemoState();
  const [now, setNow] = useState<Date | null>(null);
  const [newDate, setNewDate] = useState("");
  useEffect(() => {
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);
  const set = (patch: SchedulePatch) => dispatch({ type: "setWorkerSchedule", id: me.id, patch });
  const snooze = (minutes: number | "tomorrow" | "clear") => {
    const t = new Date();
    if (minutes === "clear") set({ busyUntil: "" });
    else if (minutes === "tomorrow") {
      t.setDate(t.getDate() + 1);
      t.setHours(8, 0, 0, 0);
      set({ busyUntil: t.toISOString() });
    } else set({ busyUntil: new Date(t.getTime() + minutes * 60000).toISOString() });
  };
  const snoozed = Boolean(me.busyUntil && now && Date.parse(me.busyUntil) > now.getTime());
  const today = isoDate(now ?? new Date(0));
  const futureBusy = me.busyDates.filter((d) => d >= today);
  const allAreas = areasOf(me.city);

  return (
    <section className="grid gap-4">
      <SectionHeading title="My time and area" />
      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm">
          Customers see you as: <strong>{now ? availabilityText(me, now) : "…"}</strong>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {now && isReachableNow(me, now)
            ? "You are on duty. New requests wait for you up to the usual reply time."
            : "You are off duty or snoozed. Planned bookings wait until you are back, so nobody loses a job because you were asleep, eating or on a ladder."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {snoozed ? (
            <Button size="sm" onClick={() => snooze("clear")}>
              I am back
            </Button>
          ) : (
            <>
              <span className="self-center text-xs text-muted-foreground">I am busy for:</span>
              {[30, 60, 120].map((m) => (
                <Button key={m} size="sm" variant="outline" onClick={() => snooze(m)}>
                  {m < 60 ? `${m} min` : `${m / 60} hour${m > 60 ? "s" : ""}`}
                </Button>
              ))}
              <Button size="sm" variant="outline" onClick={() => snooze("tomorrow")}>
                Till tomorrow 8 AM
              </Button>
            </>
          )}
        </div>
        {snoozed && (
          <p className="mt-2 text-xs text-muted-foreground">
            Snoozed until{" "}
            {new Date(me.busyUntil).toLocaleTimeString("en-IN", {
              hour: "numeric",
              minute: "2-digit",
            })}
            .
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
          <span>
            <strong className="block">Free today</strong>
            <small className="text-muted-foreground">
              Off means customers can book you from tomorrow.
            </small>
          </span>
          <Switch
            checked={me.availableToday}
            onCheckedChange={(v) => set({ availableToday: v })}
            aria-label="Free today"
          />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
          <span>
            <strong className="flex items-center gap-1">
              <Zap size={14} /> Take “Abhi chahiye” jobs
            </strong>
            <small className="text-muted-foreground">
              Urgent jobs need a quick reply. You get them while you are on duty, or whenever Free today is on.
            </small>
          </span>
          <Switch
            checked={me.acceptsUrgent}
            onCheckedChange={(v) => set({ acceptsUrgent: v })}
            aria-label="Take urgent jobs"
          />
        </label>
        <UrgentChecklist me={me} now={now} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-sm font-medium">
          Working days
          <select
            className="full-select"
            value={me.workingDays}
            onChange={(e) => set({ workingDays: e.target.value })}
          >
            {WEEKDAY_OPTIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Hours
          <select
            className="full-select"
            value={me.hours}
            onChange={(e) => set({ hours: e.target.value })}
          >
            {HOURS_OPTIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <h3 className="text-sm font-semibold">Days I am not available</h3>
        <p className="text-xs text-muted-foreground">
          A wedding, a trip, a festival. Customers cannot pick these days.
        </p>
        <div className="mt-2 flex gap-2">
          <Input
            type="date"
            aria-label="Date to block"
            min={today}
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="max-w-48"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!parseIsoDate(newDate) || newDate < today}
            onClick={() => {
              set({ busyDates: [...me.busyDates, newDate] });
              setNewDate("");
            }}
          >
            <Plus size={14} /> Block this day
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {futureBusy.length === 0 && (
            <span className="text-xs text-muted-foreground">No blocked days.</span>
          )}
          {futureBusy.map((d) => (
            <span key={d} className="skill-chip inline-flex items-center gap-1">
              {formatDay(d, now ?? new Date())}
              <button
                type="button"
                aria-label={`Unblock ${d}`}
                onClick={() => set({ busyDates: me.busyDates.filter((x) => x !== d) })}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold">Mohallas I go to in {me.city}</h3>
        <p className="text-xs text-muted-foreground">
          Choose none to go anywhere in the city. Customers outside your list will not see you as an
          option.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Neighbourhoods">
          {allAreas.map((a) => {
            const on = me.serviceAreas.includes(a);
            return (
              <button
                key={a}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  set({
                    serviceAreas: on
                      ? me.serviceAreas.filter((x) => x !== a)
                      : [...me.serviceAreas, a],
                  })
                }
                className={`slot-chip ${on ? "is-active" : ""}`}
              >
                {a}
              </button>
            );
          })}
        </div>
        {me.serviceAreas.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-1"
            onClick={() => set({ serviceAreas: [] })}
          >
            Go anywhere in {me.city}
          </Button>
        )}
      </div>

      <div>
        <h3 className="text-sm font-semibold">Voice introduction</h3>
        <VoiceRecorder value={me.voiceIntro} onChange={(v) => set({ voiceIntro: v })} />
      </div>
      <p className="text-xs text-muted-foreground">
        Every booking request gives you {Math.min(10, state.adminSettings.scheduledResponseMins)} minutes
        or less to accept, planned or urgent. Urgent ones only reach you while you are on duty.
      </p>
    </section>
  );
}

/** Paid "Pro" listing: shown in a Featured strip, with a badge. */
export function ProTab({ me }: { me: Worker }) {
  const { state, dispatch } = useDemoState();
  const [buying, setBuying] = useState<WorkerPlan | null>(null);
  const [buyingPrice, setBuyingPrice] = useState(0);
  const pricing = useWorkerPlanPricing();
  const left = leadsLeft(state, me);
  const tier = planTier(me);
  const running = tier > 0 ? WORKER_PLANS[tier - 1] : undefined;
  return (
    <section className="grid gap-3 worker-plans-section notranslate" translate="no">
      <SectionHeading title="Your plan" />
      <div className="plan-status">
        <p className="text-lg font-semibold">
          {left} customer{left === 1 ? "" : "s"} left
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {running
            ? `${running.name} plan is on. Its perks continue while its plan customers remain.`
            : "Your first customer is free. Pick a plan to get more customers. A customer is used when you reach and enter their visit code."}{" "}
          There is no commission on your work price.
        </p>
      </div>
      <div className="plan-grid is-four worker-plans-grid">
        <article className={`plan-card is-free ${tier === 0 ? "is-active" : ""}`}>
          <span className="plan-flag is-free">Free</span>
          <h3>Free</h3>
          <p className="plan-tag">Join and get your first customer.</p>
          <p className="plan-price">
            <strong>₹0</strong>
            <small>when you join</small>
          </p>
          <p className="plan-customers">
            {state.adminSettings.freeLeads} customer{state.adminSettings.freeLeads === 1 ? "" : "s"}
          </p>
          <ul>
            <li>{state.adminSettings.freeLeads} customer free, used first</li>
            <li>Your profile is listed after approval</li>
            <li>5 work photos</li>
            <li>No commission on your work price</li>
          </ul>
          <p className="plan-note">Included for every new worker.</p>
        </article>
        {pricing.loading && <p role="status" className="text-sm text-muted-foreground">Loading current plan prices…</p>}
        {pricing.error && <div role="alert" className="rounded-lg border p-3 text-sm"><p>{pricing.error}</p><Button type="button" variant="outline" size="sm" onClick={() => void pricing.reload()}>Retry</Button></div>}
        {pricing.plans && WORKER_PLANS.map((plan, i) => {
          const price = pricing.plans?.find((item) => item.id === plan.id);
          if (!price) return null;
          const total = price.price;
          const lower = tier > i + 1; // a higher plan is running
          const current = tier === i + 1; // this is the plan that is on now
          return (
            <article
              key={plan.id}
              className={`plan-card ${plan.id === "ustaad" ? "is-premium" : ""} ${current ? "is-active" : ""}`}
              aria-current={current ? "true" : undefined}
            >
              {plan.id === "ustaad" ? (
                <span className="plan-flag is-gold">★ Premium</span>
              ) : current ? (
                <span className="plan-flag is-free">Current plan</span>
              ) : null}
              <h3>{plan.name}</h3>
              {current && plan.id === "ustaad" && <span className="plan-current-label">Current plan</span>}
              <p className="plan-tag">{plan.tagline}</p>
              <p className="plan-price">
                {price.offerActive && <><small className="plan-launch-offer">Launch offer</small> <s>{formatINR(price.actualPrice ?? total)}</s>{" "}</>}
                <strong>{formatINR(total)}</strong>
                {price.offerActive && price.offerEndsAt && <small>Offer ends {formatWorkerPlanOfferEnd(price.offerEndsAt)}</small>}
              </p>
              <p className="plan-customers">{plan.customers} customers</p>
              <ul>
                {plan.features.map((f) => (
                  <li key={f}>
                    {plan.id === "ustaad" && f.startsWith("Priority support:")
                      ? `Priority support: we reply within ${supportReplyTargetLongLabel()} when you send a request from the Support page`
                      : f}
                  </li>
                ))}
              </ul>
              <Button
                className={`w-full ${lower ? "plan-action-unavailable" : ""}`}
                size="lg"
                variant={plan.highlight || plan.id === "ustaad" ? "default" : "outline"}
                disabled={me.status !== "Live" || lower}
                onClick={() => { setBuying(plan); setBuyingPrice(total); }}
              >
                {lower
                  ? "Not available: a higher plan is on"
                  : running
                    ? tier === i + 1
                      ? `Add ${plan.customers} more customers`
                      : `Upgrade to ${plan.name}`
                    : `Get ${plan.name}`}
              </Button>
            </article>
          );
        })}
      </div>
      {me.status !== "Live" && (
        <p className="text-xs text-muted-foreground">
          Plans are available once your profile is approved.
        </p>
      )}
      {buying && (
        <PurchaseCheckout
          purchase={{ kind: "worker-plan", planId: buying.id }}
          open
          onOpenChange={(o) => !o && setBuying(null)}
          amount={buyingPrice}
          title={`${buying.name} plan · ${buying.customers} customers`}
          lines={[
            { label: `${buying.name} plan`, value: formatINR(buyingPrice) },
          ]}
          onSuccess={(r) => {
            const gst = Math.round((buyingPrice * 18 / 118) * 100) / 100;
            dispatch({
              type: "buyWorkerPlan",
              at: nowIso(),
              planId: buying.id,
              payment: {
                amount: buyingPrice,
                gst,
                method: r.method,
                orderId: r.orderId,
                paymentId: r.paymentId,
                ...(r.signature ? { signature: r.signature } : {}),
              },
            });
            toast.success(`Payment received. Switching on your ${buying.name} plan…`);
            setBuying(null);
          }}
        />
      )}
    </section>
  );
}

/** Why a worker is or is not getting urgent requests, in the same terms the server uses to pick who to ask. */
function UrgentChecklist({ me, now }: { me: Worker; now: Date | null }) {
  const onDuty = Boolean(now && isReachableNow(me, now));
  const checks: { ok: boolean; text: string; fix: string }[] = [
    { ok: me.status === "Live", text: "Your profile is Live", fix: "The team has to approve your profile first." },
    { ok: me.accepting, text: "You are taking bookings", fix: "Turn bookings on in your profile." },
    {
      ok: me.acceptsUrgent || me.availableToday,
      text: "“Abhi chahiye” is on, or Free today is on",
      fix: "Turn on one of the two switches above.",
    },
    {
      ok: me.availableToday || onDuty,
      text: "You are Free today, or on duty right now",
      fix: "Turn on Free today, or set working days and hours so you are on duty now.",
    },
  ];
  const all = checks.every((c) => c.ok);
  return (
    <div
      className={`rounded-lg border p-3 text-sm ${all ? "border-emerald-500 bg-emerald-50 text-emerald-900" : "border-amber-500 bg-amber-50 text-amber-900"}`}
      aria-label="Urgent requests check"
    >
      <strong>{all ? "You can get urgent requests right now." : "You will not get urgent requests yet."}</strong>
      <ul className="mt-2 grid gap-1">
        {checks.map((c) => (
          <li key={c.text}>
            {c.ok ? "✓" : "✗"} {c.text}
            {!c.ok && <small className="block pl-4">{c.fix}</small>}
          </li>
        ))}
      </ul>
      <small className="mt-2 block">
        Testing? A request is never sent to a worker whose number is the customer's own number, so use two different phones.
      </small>
    </div>
  );
}
