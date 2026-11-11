import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, CalendarDays, Check, ShieldCheck, Zap } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { LocationPinPicker, type Pin } from "@/components/location-pin-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDemoState } from "@/lib/demo-state";
import { zoneDecision, zoneMessage } from "@/lib/zones";
import { areasOf, CITY_NAMES } from "@/lib/geo";
import { pinLink, validPin } from "@/lib/place";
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
  workerDistanceKm,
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
  const [pin, setPin] = useState<Pin | null>(
    previous?.lat !== undefined && previous.lng !== undefined
      ? { lat: previous.lat, lng: previous.lng }
      : null,
  );
  const [forOther, setForOther] = useState(Boolean(previous?.contactName));
  const [forName, setForName] = useState(previous?.contactName ?? "");
  const [forPhone, setForPhone] = useState(previous?.contactPhone ?? "");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const size = sizes[sizeIdx];
  const visit = Boolean(size?.visit);
  // The visit charge grows with the distance. Before the pin is placed, the person's live location is used.
  const from =
    pin ??
    (state.profile.lat !== undefined && state.profile.lng !== undefined
      ? { lat: state.profile.lat, lng: state.profile.lng }
      : null);
  const km = from ? workerDistanceKm(worker, { city, area, lat: from.lat, lng: from.lng }) : null;
  // Customer-facing work estimates come only from SaaraKaam's service-and-size price catalog.
  // A worker's personal starting price must never change the platform estimate.
  const platformWorkEstimate = size ? sizeEstimate(size) : 0;
  const estimate = visit ? visitCharge(worker, km) : platformWorkEstimate;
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

  const freeVisit = visitFor(worker, state.adminSettings.newWorkerVisits, km) === 0;
  const quote = useMemo(
    () =>
      visitQuote(
        visitFor(worker, state.adminSettings.newWorkerVisits, km),
        state.adminSettings.platformCharge,
      ),
    [worker, state.adminSettings, km],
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

  const validate = () => {
    const next: Record<string, string> = {};
    if (address.trim().length < 8)
      next["address"] = "Add the full address: house/shop, street, landmark.";
    if (!normalizeIndianMobile(phone))
      next["phone"] = "Enter your 10-digit mobile number. The worker sees it only after you pay.";
    if (!validPin(pin))
      next["pin"] = "Place the pin on the exact spot where the worker should come.";
    if (forOther) {
      if (forName.trim().length < 2)
        next["forName"] = "Add the name of the person at this address.";
      if (!normalizeIndianMobile(forPhone))
        next["forPhone"] = "Enter their 10-digit mobile number.";
    }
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
      mapsUrl: pinLink(pin!),
      lat: pin!.lat,
      lng: pin!.lng,
      ...(forOther
        ? { forName: forName.trim(), forPhone: normalizeIndianMobile(forPhone) ?? "" }
        : {}),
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
              <small className="mt-1 font-semibold text-primary">
                Starts from {formatINR(s.from)}
              </small>
            </button>
          ))}
        </div>
        {visit ? (
          <p className="rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900" role="status">
            {first} will inspect the work and share the final price and timeline. The visit charge is a
            separate inspection/connection charge. It is not added to or deducted from the final work
            price. You and {first} agree on the work price directly before work starts.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {size ? `Starts from ${formatINR(size.from)}. ` : ""}
            This is an indicative starting price, not a fixed quote. {first} must confirm the final
            amount with you before any work starts. SaaraKaam only connects you; work payment is made
            directly to the worker.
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

        <p className="field-label">Who is this booking for?</p>
        <div className="flex gap-2" role="radiogroup" aria-label="Who is this booking for?">
          <Button
            type="button"
            variant={forOther ? "outline" : "default"}
            size="sm"
            role="radio"
            aria-checked={!forOther}
            onClick={() => setForOther(false)}
          >
            Me
          </Button>
          <Button
            type="button"
            variant={forOther ? "default" : "outline"}
            size="sm"
            role="radio"
            aria-checked={forOther}
            onClick={() => setForOther(true)}
          >
            Someone else
          </Button>
        </div>
        {forOther && (
          <>
            <p className="text-xs text-muted-foreground">
              Booking for family or a friend? Enter the address where {first} should go, and the
              name and number of the person {first} will meet there.
            </p>
            <Input
              aria-label="Name of the person at the address"
              placeholder="Their name"
              value={forName}
              maxLength={60}
              onChange={(e) => setForName(e.target.value)}
              aria-invalid={Boolean(errors["forName"])}
            />
            {err("forName")}
            <Input
              aria-label="Their mobile number"
              inputMode="numeric"
              placeholder="Their 10-digit number"
              value={forPhone}
              maxLength={10}
              onChange={(e) => setForPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              aria-invalid={Boolean(errors["forPhone"])}
            />
            {err("forPhone")}
          </>
        )}
        <label className="field-label" htmlFor="bk-address">
          Full address{forOther ? " of that place" : ""}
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
        <p className="field-label">Pin the exact spot</p>
        <p className="text-xs text-muted-foreground">
          {first} is sent to this pin, so place it on the exact door or gate
          {forOther ? " of the other person's address" : ""}. Search the address, use your live
          location, or drag the pin.
        </p>
        <LocationPinPicker
          value={pin}
          city={city}
          onPick={(p, line) => {
            setPin(p);
            if (line && address.trim().length < 8) setAddress(line);
          }}
        />
        {err("pin")}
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
          {forOther
            ? `Only ${first} sees the other person's number, and only after you pay. Your own number is not shown to ${first}.`
            : `Only ${first} sees it, and only after you pay, so they can reach you at the address.`}
        </p>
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
        <fieldset className="rounded-md border p-2.5">
          <legend className="px-1 text-xs font-semibold">
            Also ask other workers (optional, up to 2)
          </legend>
          <p className="mb-1.5 text-xs text-muted-foreground">
            The first worker who says yes gets the job. The others are told it is taken. You pay
            only once, after someone accepts.
          </p>
          {others.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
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
          ) : (
            <p className="text-xs text-muted-foreground">
              Only one eligible {trade.toLowerCase()} is available for this location and work size
              right now. You can continue with {first}; more workers will appear here when they become
              available.
            </p>
          )}
        </fieldset>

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
            <strong>
              {visit
                ? "Final quote after inspection"
                : size
                  ? `Starts from ${formatINR(size.from)}`
                  : "To be confirmed before work"}
            </strong>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {freeVisit
            ? `${first} is new, so the visit is ₹0. `
            : `The visit charge (${formatINR(quote.advance)}) is a separate inspection/connection charge. It is not part of the final work bill and is not adjusted against the worker's price. Agree the work price directly with ${first} before work starts and pay the worker directly.`}
          {visit
            ? "The final work quote is shared after inspection. You and the worker agree on the work price directly before work begins. The visit charge is separate and is not adjusted against that price. Pay the worker directly for the work."
            : `The starting price is indicative. Agree on the final work price with ${first} before work begins. SaaraKaam only connects you; pay the work amount directly to the worker.`}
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
