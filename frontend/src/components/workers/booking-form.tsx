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
import { CITIES } from "@/lib/geo";
import { locate, pinLink, validPin } from "@/lib/place";
import { readBrowseCity } from "@/lib/browse-location";
import { addressLabelFields, addressLabelProblem, type AddressLabel } from "@/lib/booking-location";
import { nearestCity } from "@/lib/ranking";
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
  sizeEstimate,
  sizesOf,
  tradeOf,
  visitCharge,
  visitFor,
  workerDistanceKm,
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
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const first: string = anonymous ? "the worker" : (worker.name.split(" ")[0] ?? "the worker");
  const First = first.charAt(0).toUpperCase() + first.slice(1);
  const serviceCategory = categories.find((item) => item.slug === worker.trade);
  const pricingSlug = serviceCategory?.pricingLike ?? worker.trade;
  const trade = tradeOf(pricingSlug);
  const sizes = sizesOf(pricingSlug);
  const previous = again ? state.bookings.find((b) => b.id === again) : undefined;

  // Time depends on the viewer's clock: filled in after mount so server and browser HTML match.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const [city, setCity] = useState(previous?.city ?? readBrowseCity(state.profile.city));
  const [area, setArea] = useState("");
  const [locationTextConfirmed, setLocationTextConfirmed] = useState(false);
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
      : !previous?.contactName && state.profile.lat !== undefined && state.profile.lng !== undefined
        ? { lat: state.profile.lat, lng: state.profile.lng }
        : null,
  );
  const [suggestedCity, setSuggestedCity] = useState<string | null>(null);
  const [pinCityUnknown, setPinCityUnknown] = useState(false);
  const [forName, setForName] = useState(previous?.contactName ?? "");
  const [forPhone, setForPhone] = useState(previous?.contactPhone ?? "");
  const [note, setNote] = useState("");
  const [addressLabel, setAddressLabel] = useState<AddressLabel | undefined>(undefined);
  const [addressLabelNote, setAddressLabelNote] = useState("");
  const pinCityPrompted = useRef(false);
  const autoLocateStarted = useRef(false);
  const hasInitialPin = useRef(Boolean(pin));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const size = sizes[sizeIdx];
  const visit = Boolean(size?.visit);
  // Only the booking pin is used for distance; it never writes to browse or profile location.
  const from = pin;
  const km = from ? workerDistanceKm(worker, { city, area, lat: from.lat, lng: from.lng }) : null;
  // Customer-facing work estimates come only from SaaraKaam's service-and-size price catalog.
  // A worker's personal starting price must never change the platform estimate.
  const platformWorkEstimate = size ? sizeEstimate(size) : 0;
  const estimate = visit ? visitCharge(worker, km) : platformWorkEstimate;

  const zone = zoneDecision(
    state.adminSettings.zones ?? [],
    state.adminSettings.openByDefault ?? true,
    { city, area },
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

  // Start the map at the live location for Me bookings. This only sets the booking pin.
  useEffect(() => {
    if (forOther || previous?.id || hasInitialPin.current || autoLocateStarted.current) return;
    autoLocateStarted.current = true;
    let cancelled = false;
    void locate().then((position) => {
      if (cancelled) return;
      // GPS contributes coordinates only. City, area and the exact address are user-entered.
      setPin(position);
    }).catch(() => {
      // GPS is optional; the customer can search or move the map manually.
    });
    return () => { cancelled = true; };
  }, [forOther, previous?.id]);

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
    if (!city.trim()) next["city"] = "Enter the city where the work is needed.";
    if (!locationTextConfirmed) next["locationText"] = "Confirm the city and area text.";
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

      {suggestedCity && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950" role="status">
          <p>Ye pin {suggestedCity} ke paas hai. City badal dein?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => { setCity(suggestedCity); setLocationTextConfirmed(true); setSuggestedCity(null); }}>City {suggestedCity} kar dein</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setSuggestedCity(null)}>Nahi, rehne do</Button>
          </div>
        </div>
      )}
      {pinCityUnknown && pin && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950" role="status">
          Ye pin suggested city list ke paas nahi hai. Apna city/town type karein; distance matching exact pin se hoga.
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
              <small className="mt-1 font-semibold text-primary">
                Starts from {formatINR(s.from)}
              </small>
            </button>
          ))}
        </div>
        {visit ? (
          <p className="rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900" role="status">
            {First} will inspect the work and share the final price and timeline. The visit charge is a
            separate inspection/connection charge. It is not added to or deducted from the final work
            price. You and {first} agree on the work price directly before work starts.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {size ? `Starts from ${formatINR(size.from)}. ` : ""}
            This is an indicative starting price, not a fixed quote. {First} must confirm the final
            amount with you before any work starts. SaaraKaam only connects you; work payment is made
            directly to the workman.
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
        <h3 className="text-base font-semibold">Confirm service address</h3>
        <p className="rounded-md bg-sky-50 px-2.5 py-2 text-xs text-sky-900" role="status">
          {anonymous
            ? `We ask suitable workers near ${area || city}.`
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
          {First} is sent to this pin. Search the address or move the map to place the pin at the door or gate.
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-card px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold">Booking for:</span>
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5" role="radiogroup" aria-label="Booking for">
              <Button type="button" variant={!forOther ? "default" : "ghost"} size="sm" className="h-7 px-2 text-xs" role="radio" aria-checked={!forOther} onClick={() => { setForOther(false); if (state.profile.lat !== undefined && state.profile.lng !== undefined) setPin({ lat: state.profile.lat, lng: state.profile.lng }); }}>Me</Button>
              <Button type="button" variant={forOther ? "default" : "ghost"} size="sm" className="h-7 px-2 text-xs" role="radio" aria-checked={forOther} onClick={() => { setForOther(true); setCity(""); setArea(""); setLocationTextConfirmed(false); setPin(null); setSuggestedCity(null); setPinCityUnknown(false); }}>Someone else</Button>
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
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium">
              City / town <span className="text-destructive">*</span>
              <Input
                value={city}
                maxLength={80}
                onChange={(e) => { setCity(e.target.value); setLocationTextConfirmed(false); }}
                placeholder="Type your city or town"
                aria-invalid={Boolean(errors["city"])}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Area / locality <span className="text-xs font-normal text-muted-foreground">optional</span>
              <Input
                value={area}
                maxLength={60}
                onChange={(e) => { setArea(e.target.value); setLocationTextConfirmed(false); }}
                placeholder="Type your area or locality"
              />
            </label>
          </div>
          {err("city")}
          <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={locationTextConfirmed} onChange={(e) => setLocationTextConfirmed(e.target.checked)} />
            <span>I confirm this city and area. Google search results only move the map and are not saved as location text or coordinates.</span>
          </label>
          {err("locationText")}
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
          onPick={(p) => {
            setPin(p);
            if (!pinCityPrompted.current) {
              pinCityPrompted.current = true;
              const closest = nearestCity(p, CITIES, 35);
              setSuggestedCity(closest && closest.name.toLocaleLowerCase() !== city.trim().toLocaleLowerCase() ? closest.name : null);
              setPinCityUnknown(!closest);
            }
          }}
        />
        {err("pin")}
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
              {anonymous
                ? "Shown when a worker accepts"
                : freeVisit
                  ? "₹0 · new worker"
                  : `${formatINR(quote.advance)} / visit`}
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
            <strong>{anonymous ? "Visit + platform charge" : formatINR(quote.payNow - credit)}</strong>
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
          {anonymous
            ? "The visit charge depends on the worker who accepts and is shown before you pay. It is a separate inspection/connection charge and is not adjusted against the work price. "
            : freeVisit
            ? `${first} is new, so the visit is ₹0. `
            : `The visit charge (${formatINR(quote.advance)}) is a separate inspection/connection charge. It is not part of the final work bill and is not adjusted against the workman's price. Agree the work price directly with ${first} before work starts and pay the workman directly.`}
          {visit
            ? "The final work quote is shared after inspection. You and the worker agree on the work price directly before work begins. The visit charge is separate and is not adjusted against that price. Pay the worker directly for the work."
            : `The starting price is indicative. Agree on the final work price with ${first} before work begins. SaaraKaam only connects you; pay the work amount directly to the workman.`}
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
