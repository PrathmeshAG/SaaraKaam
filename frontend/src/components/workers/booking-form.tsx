import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, CalendarDays, Check, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { LocationPinPicker, type Pin } from "@/components/location-pin-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDemoState } from "@/lib/demo-state";
import { zoneDecision, zoneMessage } from "@/lib/zones";
import { locate, pinLink, validPin } from "@/lib/place";
import { useBrowseLocation } from "@/lib/browse-location";
import { useServiceCities } from "@/lib/use-service-cities";
import { findServiceCity, insideCity } from "@/lib/service-cities";
import { addressLabelFields, addressLabelProblem, type AddressLabel } from "@/lib/booking-location";
import { visitQuote } from "@/lib/payments";
import { formatINR, normalizeIndianMobile } from "@/lib/sabkaam";
import { useCategories } from "@/lib/use-categories";
import {
  BOOKING_DAYS,
  addDays,
  appointmentDate,
  dayChips,
  earliestMinutes,
  isoDate,
  latestMinutes,
  nextFreeDay,
  parseHours,
  replyPlan,
  timeProblem,
  to12h,
  to24h,
} from "@/lib/schedule";
import { scheduleProblem } from "@/lib/store";
import {
  type Worker,
  serveabilityAtPoint,
  sizesOf,
  workerSizes,
  workerJobPrice,
  startFrom,
  tradeOf,
  visitCharge,
  isFreeVisit,
} from "@/lib/workers";

/** The whole "book this worker" form: where, what size, when (today / tomorrow / any date), address. */
export function BookingForm({
  worker,
  again,
  urgentMode = false,
  anonymous = false,
}: {
  worker: Worker;
  again?: string | undefined;
  urgentMode?: boolean;
  /** Urgent booking opened without a worker profile: nobody is named, the worker is only the form's starting point. */
  anonymous?: boolean;
}) {
  const { state, createBooking, blocked } = useDemoState();
  const { categories } = useCategories();
  useServiceCities(); // keeps the city rules fresh on this screen
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const first: string = anonymous ? "the worker" : (worker.name.split(" ")[0] ?? "the worker");
  const serviceCategory = categories.find((item) => item.slug === worker.trade);
  const pricingSlug = serviceCategory?.pricingLike ?? worker.trade;
  const trade = tradeOf(pricingSlug);
  // An urgent request has no chosen worker yet, so it offers every kind of work.
  const sizes = anonymous ? sizesOf(pricingSlug) : workerSizes(pricingSlug, worker);
  const previous = again ? state.bookings.find((b) => b.id === again) : undefined;

  // Time depends on the viewer's clock: filled in after mount so server and browser HTML match.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const browseLocation = useBrowseLocation();
  const city = browseLocation?.city ?? "";
  const [sizeIdx, setSizeIdx] = useState(0);
  const urgent = urgentMode;
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState(state.profile.phone ?? "");
  const [forOther, setForOther] = useState(Boolean(previous?.contactName));
  const [pin, setPin] = useState<Pin | null>(
    previous?.lat !== undefined && previous.lng !== undefined
      ? { lat: previous.lat, lng: previous.lng }
      : null,
  );
  const [forName, setForName] = useState(previous?.contactName ?? "");
  const [forPhone, setForPhone] = useState(previous?.contactPhone ?? "");
  const [note, setNote] = useState("");
  const [outstationMinimumAccepted, setOutstationMinimumAccepted] = useState(false);
  const [addressLabel, setAddressLabel] = useState<AddressLabel | undefined>(undefined);
  const [addressLabelNote, setAddressLabelNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const size = sizes[sizeIdx];
  const visit = Boolean(size?.visit);
  // Only a price explicitly saved by this worker may be shown or sent as the work estimate.
  const workerPrice = size ? workerJobPrice(worker, size) : null;
  const hasAnyStartingPrice = startFrom(worker) !== null;
  const estimate = visit ? visitCharge(worker) : (workerPrice ?? 0);
  // Is this worker able to come to the chosen address? Checked again on the server when the request is sent.
  const fit = validPin(pin) ? serveabilityAtPoint(worker, pin, 0, city, "") : null;
  const fitKind = fit?.kind;
  const fitMinimumOrder = fit?.minOrder ?? 0;
  const needsOutstationConsent = fitKind === "outstation" && fitMinimumOrder > 0;
  useEffect(() => {
    setOutstationMinimumAccepted(false);
  }, [city, fitKind, fitMinimumOrder]);

  const zone = zoneDecision(
    state.adminSettings.zones ?? [],
    state.adminSettings.openByDefault ?? true,
    { city, area: "" },
    worker.trade,
  );
  const chips = useMemo(() => (now ? dayChips(worker, now, BOOKING_DAYS) : []), [worker, now]);
  const dayInfo = chips.find((c) => c.iso === date);
  // Time is any minute inside the worker's working hours (an hour ahead when the day is today).
  const window24 = useMemo(() => {
    if (!now || !date) return null;
    const lo = earliestMinutes(worker, date, now);
    const hi = latestMinutes(worker);
    const pad = (n: number) => String(n).padStart(2, "0");
    const hm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
    return lo <= hi ? { min: hm(lo), max: hm(hi), open: to12h(hm(lo)), close: to12h(hm(hi)) } : null;
  }, [worker, now, date]);
  const hoursText = (() => {
    const h = parseHours(worker.hours);
    return h.start === 0 && h.end === 24 ? "any time of day" : worker.hours;
  })();

  // GPS is requested only after the customer presses "Use my current location" in the visible pin picker.
  // Pick the first free day once the chips exist.
  useEffect(() => {
    if (date || !chips.length) return;
    const free = nextFreeDay(chips);
    if (free) setDate(free.iso);
  }, [chips, date]);
  // Keep the time valid when the day changes: keep it if it still fits, else start from 10 AM (or the earliest time left).
  useEffect(() => {
    if (!now || !date) return;
    if (!window24) {
      setTime("");
      return;
    }
    if (time && !timeProblem(worker, date, time, now)) return;
    setTime(!timeProblem(worker, date, "10:00 AM", now) ? "10:00 AM" : to12h(window24.min));
  }, [window24, date, time, worker, now]);

  // Same rule as the server: free for a new worker's first visits, otherwise the automatic visit charge.
  const visitAmount = isFreeVisit(worker, state.adminSettings.newWorkerVisits) ? 0 : visitCharge(worker);
  const quote = useMemo(
    () => visitQuote(visitAmount, state.adminSettings.platformCharge),
    [visitAmount, state.adminSettings.platformCharge],
  );
  const credit = Math.min(state.referral.credit, quote.fee);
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
    if (!findServiceCity(city)?.live) {
      next["city"] = "Choose the city where the work is needed.";
      window.dispatchEvent(new Event("saarakaam:open-location-picker"));
    }
    if (address.trim().length < 8)
      next["address"] = "Add the full address: house/shop, street, landmark.";
    if (!normalizeIndianMobile(phone))
      next["phone"] = "Enter your 10-digit mobile number. The worker sees it only after you pay.";
    if (!validPin(pin))
      next["pin"] = "Place the pin on the exact spot where the worker should come.";
    else {
      const chosen = findServiceCity(city);
      if (chosen && !insideCity(pin, chosen)) next["pin"] = `This spot is outside ${chosen.name}. Move the pin inside ${chosen.name}.`;
      else if (fit && !fit.ok && !anonymous) next["pin"] = fit.message;
    }
    if (needsOutstationConsent && !outstationMinimumAccepted)
      next["outstationMinimumAccepted"] = "Please accept the worker's outstation minimum order to continue.";
    if (forOther) {
      if (forName.trim().length < 2)
        next["forName"] = "Add the name of the person at this address.";
      if (!normalizeIndianMobile(forPhone))
        next["forPhone"] = "Enter their 10-digit mobile number.";
    }
    const labelProblem = addressLabelProblem(addressLabel, addressLabelNote);
    if (labelProblem) next["addressLabelNote"] = labelProblem;
    // An urgent request goes to every suitable worker, so one worker's service area must not block it.
    if (!urgent) {
      if (!date || !time) next["when"] = "Pick a day and a time that suits both of you.";
      else {
        const problem = now ? scheduleProblem(worker, { date, time, urgent: false, at: now.toISOString() }) : null;
        if (problem) next["when"] = problem;
      }
    }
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
      area: "",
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
      outstationMinimumAccepted,
      outstationMinimumOrder: needsOutstationConsent ? fit?.minOrder ?? 0 : 0,
      ...addressLabelFields(addressLabel, addressLabelNote),
    });
    if (id) {
      setSubmitting(true);
      navigate({ to: "/bookings/$bookingId", params: { bookingId: id } });
    }
  };

  const [step, setStep] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const previousStep = useRef(0);
  useEffect(() => {
    if (previousStep.current !== step) {
      previousStep.current = step;
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [step]);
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
      className="booking-form-shell grid gap-1 notranslate"
      translate="no"
      ref={formRef}
    >
      <div className="booking-divider" />
      {urgent && <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950" role="status"><strong>Urgent booking selected.</strong> We will notify the priority worker group now. If nobody accepts within 5 minutes, the next group will be notified automatically.</p>}
      {previous && (
        <p className="rounded-md bg-sky-50 px-2.5 py-2 text-xs text-sky-900" role="status">
          Booking {first} again. Your address is filled in from last time.
        </p>
      )}

      <ol className="wizard-steps" aria-label="Booking steps">
        {["Work", "Address & time", "Review"].map((label, i) => (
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
              {workerJobPrice(worker, s) !== null && <small className="mt-1 font-semibold text-primary">Starts from {formatINR(workerJobPrice(worker, s)!)}</small>}
            </button>
          ))}
        </div>
        <p className={visit ? "rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900" : "text-xs text-muted-foreground"} role={visit ? "status" : undefined}>
          {visit
            ? workerPrice !== null
              ? `Indicative starting price ${formatINR(workerPrice)}. The worker will inspect the work and confirm the final amount; payment goes directly to the worker. The visit charge is separate.`
              : "The worker will inspect the work. Final price worker confirm karega; the visit charge is separate."
            : hasAnyStartingPrice
              ? workerPrice !== null
                ? `Indicative starting price ${formatINR(workerPrice)}; the worker will confirm the final amount before work starts. Payment for the work goes directly to the worker.`
                : "Indicative starting prices are shown for selected work types. The worker will confirm the final amount; payment goes directly to the worker."
              : "Final price worker confirm karega."}
        </p>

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
        <h3 className="text-base font-semibold">Confirm service address</h3>
        <p className="rounded-md bg-sky-50 px-2.5 py-2 text-xs text-sky-900" role="status">
          {anonymous
            ? `We ask suitable workers in ${city}.`
            : "We re-check this worker's distance and minimum order using the exact booking pin before sending your request."}
        </p>

        <span className="field-label">When?</span>
        {urgent ? <p className="rounded-md bg-sky-50 px-2.5 py-2 text-xs text-sky-900">As soon as a suitable worker accepts. No date or time slot is needed.</p> : (
          <>
            <label className="grid gap-1 text-sm font-medium">
              Day (any day in the next {BOOKING_DAYS} days)
              <Input
                type="date"
                value={date}
                min={now ? isoDate(now) : undefined}
                max={now ? isoDate(addDays(now, BOOKING_DAYS - 1)) : undefined}
                onChange={(e) => setDate(e.target.value)}
                aria-invalid={Boolean(errors["when"])}
              />
              {dayInfo && !dayInfo.free && (
                <span className="text-xs text-red-700" role="status">
                  {first} is not free on that day ({dayInfo.why.toLowerCase()}). Pick another day.
                </span>
              )}
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Time ({first} works {hoursText})
              {window24 ? (
                <Input
                  type="time"
                  step={300}
                  value={to24h(time)}
                  min={window24.min}
                  max={window24.max}
                  onChange={(e) => setTime(to12h(e.target.value))}
                  aria-invalid={Boolean(errors["when"])}
                />
              ) : (
                date && <span className="text-xs text-muted-foreground">No time left that day. Pick another day.</span>
              )}
              {window24 && (
                <span className="text-xs font-normal text-muted-foreground">
                  Pick any time from {window24.open} to {window24.close}.
                </span>
              )}
            </label>
            {err("when")}
          </>
        )}
        {plan && (
          <p className="text-xs text-muted-foreground" role="status">
            {plan.message}
          </p>
        )}

        {forOther && (
          <>
            <p className="text-xs text-muted-foreground">
              Jahan kaam karwana hai wahan ka address daalein. Enter the name and number of the person {first} will meet there.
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
        <p className="field-label">Pin the exact spot</p>
        <p className="text-xs text-muted-foreground">
          {first} is sent to this pin. Search the address or move the map to place the pin at the door or gate.
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-card px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold">Booking for:</span>
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5" role="radiogroup" aria-label="Booking for">
              <Button type="button" variant={!forOther ? "default" : "ghost"} size="sm" className="h-7 px-2 text-xs" role="radio" aria-checked={!forOther} onClick={() => { setForOther(false); if (previous?.lat !== undefined && previous.lng !== undefined) setPin({ lat: previous.lat, lng: previous.lng }); }}>Me</Button>
              <Button type="button" variant={forOther ? "default" : "ghost"} size="sm" className="h-7 px-2 text-xs" role="radio" aria-checked={forOther} onClick={() => { setForOther(true); setPin(null); }}>Someone else</Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs font-semibold">Save as:</span>
            {(["home", "office", "other"] as const).map((label) => (
              <Button key={label} type="button" size="sm" className="h-7 px-2 text-xs" variant={addressLabel === label ? "default" : "outline"} aria-pressed={addressLabel === label} onClick={() => { setAddressLabel(label); if (label !== "other") { setAddressLabelNote(""); setErrors((current) => ({ ...current, addressLabelNote: "" })); } }}>
                {label === "home" ? "Home" : label === "office" ? "Office" : "Other"}
              </Button>
            ))}
          </div>
          <div className="grid w-full gap-2">
            <p className="text-xs text-muted-foreground">Service city: <strong>{city}</strong></p>
          </div>
          {addressLabel === "other" && (
            <div className="w-full">
              <Input aria-label="Custom address label" placeholder="Name this address (max 30 characters)" value={addressLabelNote} maxLength={30} onChange={(e) => setAddressLabelNote(e.target.value.slice(0, 30))} aria-invalid={Boolean(errors["addressLabelNote"])} />
              {err("addressLabelNote")}
            </div>
          )}
        </div>
        <LocationPinPicker
          value={pin}
          city={city}
          showCurrentLocation={!forOther}
          onPick={(p) => setPin(p)}
          onOutside={() => {
            toast.error(`This spot is outside ${city}. Move the pin inside ${city}.`);
          }}
        />
        {err("pin")}
        {fit && !fit.ok && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950" role="alert">
            {fit.message} Change the address, or choose another worker.
          </p>
        )}
        {needsOutstationConsent && (
          <div className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
            <p>
              <strong>{anonymous ? "The selected worker" : worker.name}</strong> accepts orders of {formatINR(fit!.minOrder)} or more for {city}.
            </p>
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                checked={outstationMinimumAccepted}
                onChange={(event) => setOutstationMinimumAccepted(event.target.checked)}
              />
              <span>I accept this minimum order</span>
            </label>
            {err("outstationMinimumAccepted")}
          </div>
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
        {!forOther && <p className="text-xs text-muted-foreground">Your number is prefilled.</p>}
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
        <div className="price-breakdown">
          <div>
            <span>Visit charge to {first}</span>
            <strong>
              {anonymous ? "Shown when a worker accepts" : visitAmount === 0 ? "₹0 (free first visit)" : formatINR(visitAmount)}
            </strong>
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
            <strong>{anonymous ? "Visit + platform charge" : formatINR(quote.advance + quote.fee - credit)}</strong>
          </div>
          {workerPrice !== null && <div><span>Work price</span><strong>Starts from {formatINR(workerPrice)}</strong></div>}
        </div>
        <p className="text-xs text-muted-foreground">
          {anonymous
            ? "The visit charge depends on the worker who accepts and is shown before you pay. It is a separate visit and assessment charge and is not adjusted against the work price. "
            : "The exact amount is shown again before you pay. The visit charge is based on the worker's experience, ratings and reliability, not distance. "}
          {hasAnyStartingPrice
            ? `The starting price is indicative. Agree on the final work price with ${first} before work begins. SaaraKaam only connects you; pay the work amount directly to the workman.`
            : "Final price worker confirm karega."}
        </p>
        {!zone.open && (
          <p className="form-error" role="alert">
            {zoneMessage(zone, city)}
          </p>
        )}
        <Button
          className="w-full"
          size="lg"
          type="submit"
          loading={submitting}
          disabled={blocked || !zone.open}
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
          You pay only after a workman accepts, and you get {state.adminSettings.payWindowMins}{" "}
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
