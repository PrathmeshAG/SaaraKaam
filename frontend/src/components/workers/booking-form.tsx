import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, CalendarDays, Check, LocateFixed, ShieldCheck, Zap } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDemoState } from "@/lib/demo-state";
import { zoneDecision, zoneMessage } from "@/lib/zones";
import { areasOf, bestMapsLink, CITY_NAMES, isSafeMapsUrl, mapsPinUrl } from "@/lib/geo";
import { visitQuote } from "@/lib/payments";
import { formatINR, normalizeIndianMobile } from "@/lib/sabkaam";
import {
  appointmentDate,
  dayChips,
  isReachableNow,
  nextFreeDay,
  replyPlan,
  slotsFor,
} from "@/lib/schedule";
import { bookingProblem } from "@/lib/store";
import {
  type Worker,
  serveability,
  sizeEstimate,
  sizesOf,
  tradeOf,
  visitCharge,
  visitFor,
} from "@/lib/workers";

/** The whole "book this worker" form: where, what size, when (today / tomorrow / any date), address. */
export function BookingForm({ worker, again }: { worker: Worker; again?: string | undefined }) {
  const { state, createBooking, blocked } = useDemoState();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const first = worker.name.split(" ")[0];
  const trade = tradeOf(worker.trade);
  const sizes = sizesOf(worker.trade);
  const previous = again ? state.bookings.find((b) => b.id === again) : undefined;

  // Time depends on the viewer's clock: filled in after mount so server and browser HTML match.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const [city, setCity] = useState(previous?.city ?? state.profile.city);
  const [area, setArea] = useState(previous?.area ?? state.profile.locality);
  const [sizeIdx, setSizeIdx] = useState(0);
  const [urgent, setUrgent] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [address, setAddress] = useState(previous?.address ?? "");
  const [phone, setPhone] = useState(state.profile.phone ?? "");
  const [pasted, setPasted] = useState("");
  const [pin, setPin] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const size = sizes[sizeIdx];
  const visit = Boolean(size?.visit);
  const estimate = visit
    ? visitCharge(worker)
    : Math.max(worker.price, size ? sizeEstimate(size) : 0);
  const fit = serveability(worker, city, estimate, area);
  const zone = zoneDecision(
    state.adminSettings.zones ?? [],
    state.adminSettings.openByDefault ?? true,
    { city, area },
    worker.trade,
  );
  const chips = useMemo(() => (now ? dayChips(worker, now, 14) : []), [worker, now]);
  const slots = useMemo(
    () => (now && date ? slotsFor(worker, date, now) : []),
    [worker, now, date],
  );
  const canUrgent = Boolean(now && worker.acceptsUrgent && isReachableNow(worker, now));

  // Pick the first free day once the chips exist.
  useEffect(() => {
    if (date || !chips.length) return;
    const free = nextFreeDay(chips);
    if (free) setDate(free.iso);
  }, [chips, date]);
  // Keep the time slot valid when the day changes.
  useEffect(() => {
    if (!slots.length) {
      setTime("");
      return;
    }
    if (!slots.includes(time)) setTime(slots.includes("10:00 AM") ? "10:00 AM" : (slots[0] ?? ""));
  }, [slots, time]);
  useEffect(() => {
    if (!canUrgent && urgent) setUrgent(false);
  }, [canUrgent, urgent]);

  const freeVisit = visitFor(worker, state.adminSettings.newWorkerVisits) === 0;
  const quote = useMemo(
    () =>
      visitQuote(
        visitFor(worker, state.adminSettings.newWorkerVisits),
        state.adminSettings.platformCharge,
      ),
    [worker, state.adminSettings],
  );
  const credit = Math.min(state.referral.credit, quote.fee);
  // Other workers of the same trade who could take this job. Asking up to 3 together gets a faster yes.
  const [also, setAlso] = useState<string[]>([]);
  const others = useMemo(
    () =>
      state.workers
        .filter(
          (w) =>
            w.id !== worker.id &&
            w.trade === worker.trade &&
            !bookingProblem(state, {
              workerId: w.id,
              city,
              estimate,
              address: address || "address placeholder",
              at: new Date().toISOString(),
            }),
        )
        .slice(0, 6),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.workers, worker.id, worker.trade, city, estimate],
  );
  const plan = useMemo(
    () =>
      now
        ? replyPlan(worker, now, {
            urgent,
            urgentMins: state.adminSettings.workerResponseMins,
            plannedMins: state.adminSettings.scheduledResponseMins,
            appointment: urgent ? null : appointmentDate(date, time),
            typicalMins: worker.responseMins,
          })
        : null,
    [worker, now, urgent, date, time, state.adminSettings],
  );

  const locate = () => {
    if (!("geolocation" in navigator)) {
      toast.error("Location is not available on this device", {
        description: "Type your address or paste a Google Maps link instead.",
      });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setPin({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          acc: Math.round(pos.coords.accuracy),
        });
        toast.success("Location pinned", {
          description: "The worker gets a Google Maps link to this spot.",
        });
      },
      (err) => {
        setLocating(false);
        toast.error(
          err.code === 1 ? "Location permission was denied" : "Could not get your location",
          {
            description: "Type your address or paste a Google Maps link instead.",
          },
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (address.trim().length < 8)
      next["address"] = "Add the full address: house/shop, street, landmark.";
    if (!normalizeIndianMobile(phone))
      next["phone"] = "Enter your 10-digit mobile number. The worker sees it only after you pay.";
    if (pasted.trim() && !isSafeMapsUrl(pasted))
      next["pasted"] =
        "That is not a Google Maps link. Paste one from the Share button in Google Maps.";
    if (!fit.ok || fit.needsBudget) next["travel"] = fit.message;
    if (!urgent && (!date || !time)) next["when"] = "Pick a day and a time that suits both of you.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const book = () => {
    if (!validate()) {
      toast.error("Please fix the highlighted fields");
      return;
    }
    const id = createBooking({
      workerId: worker.id,
      phone: normalizeIndianMobile(phone) ?? "",
      city,
      area,
      address,
      mapsUrl: bestMapsLink({
        ...(pin ? { lat: pin.lat, lng: pin.lng } : {}),
        pasted,
        address: `${address}, ${area}, ${city}`,
      }),
      date,
      time,
      estimate,
      kind: visit ? "visit" : "fixed",
      urgent,
      sizeLabel: size ? `${size.label} (${size.hint})` : "",
      problem: size ? size.label : "",
      note: note.trim().slice(0, 300),
      alsoWorkerIds: also.filter((x) => others.some((o) => o.id === x)).slice(0, 2),
    });
    if (id) {
      setSubmitting(true);
      navigate({ to: "/bookings/$bookingId", params: { bookingId: id } });
    }
  };

  const [step, setStep] = useState(0);
  const err = (k: string) =>
    errors[k] ? (
      <p className="form-error" role="alert">
        {errors[k]}
      </p>
    ) : null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        book();
      }}
      noValidate
      className="grid gap-1"
    >
      <div className="booking-divider" />
      {previous && (
        <p className="rounded-md bg-sky-50 px-2.5 py-2 text-xs text-sky-900" role="status">
          Booking {first} again. Your address is filled in from last time.
        </p>
      )}
      <ol className="wizard-steps" aria-label="Booking steps">
        {["Work", "Time", "Review"].map((label, i) => (
          <li key={label} className={i === step ? "is-active" : i < step ? "is-done" : ""}>
            <span>{i < step ? <Check size={12} strokeWidth={3} /> : i + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <div className="wizard-pane" hidden={step !== 0}>
        <span className="field-label">What is the work?</span>
        <div className="size-grid" role="radiogroup" aria-label="Size of the work">
          {sizes.map((s, i) => (
            <button
              key={s.label}
              type="button"
              role="radio"
              aria-checked={sizeIdx === i}
              onClick={() => setSizeIdx(i)}
              className={`size-option ${sizeIdx === i ? "is-active" : ""}`}
            >
              <strong>{s.label}</strong>
              <small>{s.hint}</small>
            </button>
          ))}
        </div>
        {visit ? (
          <p className="rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900" role="status">
            This work is hard to price from here. {first} comes and looks first, then sends you a
            price and the days needed. You pay only the visit charge now (
            {formatINR(visitCharge(worker))}). If you do not like the price, say no and nothing more
            is due.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {first} tells you the work price after seeing the job. You pay it directly after the
            work.
          </p>
        )}

        <label className="field-label" htmlFor="bk-note">
          Note for {first} <span className="optional">optional</span>
        </label>
        <Textarea
          id="bk-note"
          rows={2}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />

        <div className="wizard-nav">
          <Button type="button" className="w-full" size="lg" onClick={() => setStep(1)}>
            Next: when and where <ArrowRight size={15} />
          </Button>
        </div>
      </div>
      <div className="wizard-pane" hidden={step !== 1}>
        <span className="field-label">Where is the work?</span>
        <div className="grid grid-cols-2 gap-2">
          <input
            className="full-select"
            aria-label="City"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setArea(areasOf(e.target.value)[0] ?? "");
            }}
            list="sk-city-list"
            autoComplete="off"
          />
          <input
            className="full-select"
            aria-label="Area"
            value={area}
            onChange={(e) => setArea(e.target.value)}
            list="sk-area-list"
            autoComplete="off"
          />
        </div>
        <p
          className={`rounded-md px-2.5 py-2 text-xs ${fit.ok ? "bg-sky-50 text-sky-900" : "bg-destructive/10 text-destructive"}`}
          role="status"
        >
          {fit.ok
            ? `✓ ${fit.kind === "local" ? `${first} comes to ${area}.` : fit.message}`
            : fit.message}
          {!fit.ok && (
            <>
              {" "}
              <Link to="/workers" search={{ trade: worker.trade }} className="underline">
                See who comes to {area}
              </Link>
            </>
          )}
        </p>
        {err("travel")}

        <span className="field-label">When?</span>
        {canUrgent && (
          <button
            type="button"
            aria-pressed={urgent}
            onClick={() => setUrgent((u) => !u)}
            className={`urgent-toggle ${urgent ? "is-active" : ""}`}
          >
            <Zap size={15} /> Abhi chahiye
            <small>{first} is on duty now and takes urgent jobs</small>
          </button>
        )}
        {!urgent && (
          <>
            <div className="day-strip" role="radiogroup" aria-label="Day of the work">
              {chips.map((c) => (
                <button
                  key={c.iso}
                  type="button"
                  role="radio"
                  aria-checked={date === c.iso}
                  disabled={!c.free}
                  title={c.why}
                  onClick={() => setDate(c.iso)}
                  className={`day-chip ${date === c.iso ? "is-active" : ""}`}
                >
                  <span>{c.weekday}</span>
                  <strong>{c.day}</strong>
                  <small>{c.free ? c.label : c.why}</small>
                </button>
              ))}
            </div>
            {slots.length > 0 ? (
              <div className="slot-row" role="radiogroup" aria-label="Time">
                {slots.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={time === s}
                    onClick={() => setTime(s)}
                    className={`slot-chip ${time === s ? "is-active" : ""}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            ) : (
              date && (
                <p className="text-xs text-muted-foreground">
                  No time left that day. Pick another day.
                </p>
              )
            )}
            {err("when")}
          </>
        )}
        {plan && (
          <p className="text-xs text-muted-foreground" role="status">
            {plan.message}
          </p>
        )}

        <label className="field-label" htmlFor="bk-address">
          Full address
        </label>
        <Textarea
          id="bk-address"
          rows={2}
          maxLength={200}
          placeholder="Flat/house no., street, landmark"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          aria-invalid={Boolean(errors["address"])}
        />
        {err("address")}
        <label className="field-label" htmlFor="bk-phone">
          Your mobile number
        </label>
        <Input
          id="bk-phone"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="10-digit number"
          value={phone}
          maxLength={10}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
          aria-invalid={Boolean(errors["phone"])}
        />
        {err("phone")}
        <p className="text-xs text-muted-foreground">
          Only {first} sees it, and only after you pay, so they can reach you at the address.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={locate} disabled={locating}>
          {locating ? (
            <span className="spinner" />
          ) : pin ? (
            <Check size={14} />
          ) : (
            <LocateFixed size={14} />
          )}{" "}
          {pin ? `Location pinned (±${pin.acc} m)` : "Use my current location"}
        </Button>
        {pin && (
          <a
            className="text-link text-xs"
            href={mapsPinUrl(pin)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Check the pin in Google Maps
          </a>
        )}
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            Or paste a Google Maps link
          </summary>
          <Input
            className="mt-1.5"
            placeholder="https://maps.app.goo.gl/…"
            value={pasted}
            onChange={(e) => setPasted(e.target.value.slice(0, 300))}
            aria-invalid={Boolean(errors["pasted"])}
          />
          {err("pasted")}
        </details>
        <div className="wizard-nav">
          <Button type="button" variant="outline" size="lg" onClick={() => setStep(0)}>
            Back
          </Button>
          <Button
            type="button"
            size="lg"
            className="flex-1"
            onClick={() => {
              if (validate()) setStep(2);
              else toast.error("Please fix the highlighted fields");
            }}
          >
            Next: review <ArrowRight size={15} />
          </Button>
        </div>
      </div>
      <div className="wizard-pane" hidden={step !== 2}>
        {others.length > 0 && (
          <fieldset className="rounded-md border p-2.5">
            <legend className="px-1 text-xs font-semibold">
              Also ask other workers (optional, up to 2)
            </legend>
            <p className="mb-1.5 text-xs text-muted-foreground">
              The first worker who says yes gets the job. The others are told it is taken. You pay
              only once, after someone accepts.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {others.map((o) => {
                const on = also.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setAlso((list) =>
                        on
                          ? list.filter((x) => x !== o.id)
                          : list.length < 2
                            ? [...list, o.id]
                            : list,
                      )
                    }
                    className={`slot-chip ${on ? "is-active" : ""}`}
                  >
                    {on ? "✓ " : ""}
                    {o.name.split(" ")[0]} · ★ {o.rating ? o.rating.toFixed(1) : "New"}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="price-breakdown">
          <div>
            <span>Visit charge to {first}</span>
            <strong>{freeVisit ? "₹0 · new worker" : `${formatINR(quote.advance)} / visit`}</strong>
          </div>
          <div>
            <span>SaaraKaam platform charge</span>
            <strong>{formatINR(quote.fee)}</strong>
          </div>
          {credit > 0 && (
            <div>
              <span>Referral credit</span>
              <strong>− {formatINR(credit)}</strong>
            </div>
          )}
          <div className="price-total">
            <span>You pay after {first} accepts</span>
            <strong>{formatINR(quote.payNow - credit)}</strong>
          </div>
          <div>
            <span>Work price</span>
            <strong>{first} tells you after the visit</strong>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {freeVisit
            ? `${first} is new, so the visit is ₹0. `
            : `The visit charge (${formatINR(quote.advance)}) is adjusted in the final bill and reaches ${first} only after the job is finished. `}
          The work price is agreed after the visit and paid directly to {first}.
        </p>
        {!zone.open && (
          <p className="form-error" role="alert">
            {zoneMessage(zone, area || city)}
          </p>
        )}
        <Button
          className="w-full"
          size="lg"
          type="submit"
          loading={submitting}
          disabled={blocked || !fit.ok || fit.needsBudget || !zone.open}
        >
          {submitting ? (
            "Sending your request…"
          ) : (
            <>
              <CalendarDays size={15} /> Send request (nothing charged now) <ArrowRight size={15} />
            </>
          )}
        </Button>
        <p className="booking-small">
          <ShieldCheck size={12} className="mr-1 inline" />
          You pay only after a worker accepts, and you get {state.adminSettings.payWindowMins}{" "}
          minutes to pay. Your address and phone go to {first} only after you pay. {trade ? "" : ""}
        </p>
        <div className="wizard-nav">
          <Button type="button" variant="ghost" onClick={() => setStep(1)}>
            ← Back
          </Button>
        </div>
      </div>
    </form>
  );
}
