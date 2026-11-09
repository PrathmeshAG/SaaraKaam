import { PriceTag } from "@/components/price-tag";
import { Crown, Mic, Plus, Square, Trash2, X, Zap } from "lucide-react";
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
import { withGst } from "@/lib/payments";
import { formatINR } from "@/lib/sabkaam";
import { availabilityText, formatDay, isoDate, isReachableNow, parseIsoDate } from "@/lib/schedule";
import { HOURS_OPTIONS, WEEKDAY_OPTIONS, type Worker, isPro } from "@/lib/workers";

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
              Urgent jobs are shown only while you are on duty and need a quick reply.
            </small>
          </span>
          <Switch
            checked={me.acceptsUrgent}
            onCheckedChange={(v) => set({ acceptsUrgent: v })}
            aria-label="Take urgent jobs"
          />
        </label>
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
        Planned bookings give you up to {state.adminSettings.scheduledResponseMins} minutes counted
        only inside your working hours. Urgent ones give {state.adminSettings.workerResponseMins}{" "}
        minutes, and only reach you while you are on duty.
      </p>
    </section>
  );
}

/** Paid "Pro" listing: shown in a Featured strip, with a badge. */
export function ProTab({ me }: { me: Worker }) {
  const { state, dispatch } = useDemoState();
  const [pay, setPay] = useState(false);
  const [payPack, setPayPack] = useState(false);
  const [days, setDays] = useState<7 | 30>(30);
  const price = days === 7 ? state.adminSettings.proWeekPrice : state.adminSettings.proPrice;
  const { gst, total } = withGst(price);
  const packPrice = state.adminSettings.leadPackPrice;
  const pack = withGst(packPrice);
  const left = leadsLeft(state, me);
  const active = isPro(me);
  return (
    <section className="grid gap-3">
      <SectionHeading title="Recharge and Pro" />
      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-lg font-semibold">
          {left} customer{left === 1 ? "" : "s"} left
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Your first customer is free. After that,{" "}
          <PriceTag price={packPrice} mrp={state.adminSettings.leadPackMrp} /> + GST adds{" "}
          {state.adminSettings.leadPackCredits} customers. A customer is used when you reach and
          enter their visit code. There is no commission on your work price.
        </p>
        <Button className="mt-3" disabled={me.status !== "Live"} onClick={() => setPayPack(true)}>
          Recharge · add {state.adminSettings.leadPackCredits} customers · {formatINR(pack.total)}
        </Button>
      </div>
      <PurchaseCheckout
        purchase={{ kind: "lead-pack" }}
        open={payPack}
        onOpenChange={setPayPack}
        amount={pack.total}
        title={`${state.adminSettings.leadPackCredits} customers`}
        lines={[
          { label: "Customer pack", value: formatINR(packPrice) },
          { label: "GST 18%", value: formatINR(pack.gst) },
        ]}
        onSuccess={(r) => {
          dispatch({
            type: "buyLeadPack",
            at: nowIso(),
            payment: {
              amount: pack.total,
              gst: pack.gst,
              method: r.method,
              orderId: r.orderId,
              paymentId: r.paymentId,
              ...(r.signature ? { signature: r.signature } : {}),
            },
          });
          toast.success("Customers added");
        }}
      />
      <SectionHeading title="Top spot in your area" />
      <div className="rounded-xl border border-border bg-card p-4">
        <div
          className="mb-3 inline-flex rounded-xl bg-muted p-1"
          role="radiogroup"
          aria-label="Plan length"
        >
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={days === d}
              onClick={() => setDays(d)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${days === d ? "bg-card shadow-sm" : "text-muted-foreground"}`}
            >
              {d === 7 ? "1 week" : "30 days"}
            </button>
          ))}
        </div>
        <p className="flex items-center gap-2 text-lg font-semibold">
          <Crown size={18} />{" "}
          <PriceTag
            price={price}
            mrp={days === 7 ? state.adminSettings.proWeekMrp : state.adminSettings.proMrp}
          />{" "}
          <span className="text-sm font-normal text-muted-foreground">+ GST for {days} days</span>
        </p>
        <ul className="mt-2 grid gap-1 text-sm">
          <li>Your profile is shown first in a “Featured” strip in your area.</li>
          <li>A Pro badge on your card and profile.</li>
          <li>
            Pro shows at most a few cards, so it does not push out other workers. It does not change
            reviews or ratings.
          </li>
        </ul>
        {active ? (
          <p className="mt-3 text-sm font-medium text-emerald-700">
            Pro is on until{" "}
            {new Date(me.proUntil).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
            .
          </p>
        ) : null}
        <Button className="mt-3" disabled={me.status !== "Live"} onClick={() => setPay(true)}>
          {active ? `Add ${days} more days` : `Go Pro for ${days} days`} · {formatINR(total)}
        </Button>
        {me.status !== "Live" && (
          <p className="mt-1 text-xs text-muted-foreground">
            Available once your profile is approved.
          </p>
        )}
      </div>
      <PurchaseCheckout
        purchase={{ kind: "worker-pro", days }}
        open={pay}
        onOpenChange={setPay}
        amount={total}
        title={`SaaraKaam Pro · ${days} days`}
        lines={[
          { label: "Pro listing", value: formatINR(price) },
          { label: "GST 18%", value: formatINR(gst) },
        ]}
        onSuccess={(r) => {
          dispatch({
            type: "subscribePro",
            at: nowIso(),
            days,
            payment: {
              amount: total,
              gst,
              method: r.method,
              orderId: r.orderId,
              paymentId: r.paymentId,
              ...(r.signature ? { signature: r.signature } : {}),
            },
          });
          toast.success("You are a Pro worker");
        }}
      />
    </section>
  );
}
