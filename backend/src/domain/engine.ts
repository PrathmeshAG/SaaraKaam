// The booking rules, as pure functions. Nothing here reads or writes a database.
import type { Risk } from "./risk.js";
import { cancelBlockReason } from "../shared/schedule.js";
import { containsPhoneNumber, cleanText, findContactLeak } from "../shared/contact.js";
import { type AdminSettings } from "../shared/admin-data.js";
import {
  addEvent,
  daysBetween,
  emptyFlow,
  MAX_PROOF_PHOTOS,
  plusHours,
  quoteProblem,
} from "../shared/flow.js";
import { visitQuote } from "../shared/payments.js";
import { zoneDecision, zoneMessage } from "../shared/zones.js";
import {
  appointmentDate,
  isReachableNow,
  isoDate,
  parseIsoDate,
  replyPlan,
  BOOKING_DAYS,
  NOT_HOME_FROM_MIN,
  addDays,
  notHomeOpensAt,
  timeProblem,
  worksOn, urgentBlock } from "../shared/schedule.js";
import {
  type Worker,
  isFreeVisit,
  serveability,
  serveabilityAtPoint,
  tradeOf,
  visitCharge,
} from "../shared/workers.js";
import type { BookingDoc, BookingStatus } from "./docs.js";

export const addMinutes = (iso: string, minutes: number) =>
  new Date(Date.parse(iso) + minutes * 60000).toISOString();
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// ---------- effects the caller must apply together with the new booking ----------
export type Notice = {
  userId: string;
  kind: "booking" | "payment" | "worker" | "system" | "job" | "admin" | "message";
  title: string;
  text: string;
  to: string;
  /** A request the worker can answer straight from the phone alert (Accept / Reject buttons). */
  respondable?: boolean;
  bookingId?: string;
  /** When the request lapses (ISO). The alert's buttons stop working then. */
  expiresAt?: string;
};
export type Effects = {
  notices: Notice[];
  /** Money back to the customer. */
  refunds: { amount: number; why: string }[];
  /** Referral credit given back to the customer. */
  creditBack: number;
  /** Changes to the worker's counters. */
  worker: {
    jobsDone?: number;
    failedJobs?: number;
    leadCredits?: number;
    rating?: { value: number };
    responseMins?: number;
    /** The worker did not turn up for a paid booking. */
    noShow?: number;
    /** The worker cancelled a booking they had accepted (any time before the visit code). */
    cancelled?: number;
  };
  /** Other bookings sent together that are now closed. */
  closeSiblings: string;
};
export const noEffects = (): Effects => ({
  notices: [],
  refunds: [],
  creditBack: 0,
  worker: {},
  closeSiblings: "",
});
export type Outcome =
  | { ok: true; booking: BookingDoc; effects: Effects }
  | { ok: false; error: string; status?: number };
const fail = (error: string, status = 400): Outcome => ({ ok: false, error, status });

const withEvent = (b: BookingDoc, at: string, label: string, patch: Partial<BookingDoc> = {}) =>
  addEvent({ ...b, ...patch, updatedAt: at }, at, label);

const toCustomer = (b: BookingDoc, title: string, text: string): Notice => ({
  userId: b.customerId,
  kind: "booking",
  title,
  text,
  to: `/bookings/${b.id}`,
});
const toWorker = (b: BookingDoc, title: string, text: string): Notice => ({
  userId: b.workerOwnerId,
  kind: "worker",
  title,
  text,
  to: "/worker?tab=requests",
});

/** A worker who has not entered the visit code this long after the booked time has missed the booking. */
export const NO_SHOW_GRACE_MIN = 60;
/** Urgent ("abhi chahiye") bookings have no fixed time: the worker has this long after the booking is paid. */
export const URGENT_ARRIVAL_MIN = 120;
/** Worker cancellations within this many hours of the visit are late. */
export const WORKER_LATE_CANCEL_HOURS = 3;
/** When a paid booking counts as missed (ISO time), or "" when it has no deadline. */
export function noShowDeadline(b: BookingDoc): string {
  // In normal flow "In progress" always has visitedAt. Keep a defensive no-show
  // deadline for legacy/corrupt records that entered this state without code verification.
  if (!(b.status === "Confirmed" || b.status === "In progress") || b.visitedAt) return "";
  const when = b.urgent ? undefined : appointmentDate(b.date, b.time)?.getTime();
  if (when) return new Date(when + NO_SHOW_GRACE_MIN * 60000).toISOString();
  const from = b.acceptedAt || b.createdAt;
  return from ? new Date(Date.parse(from) + URGENT_ARRIVAL_MIN * 60000).toISOString() : "";
}

/** Time the sweep must look at this booking again: the earliest deadline that applies to its status. */
export function watchTime(b: BookingDoc): string {
  switch (b.status) {
    case "Requested":
      return b.expiresAt;
    case "Awaiting payment":
      return b.payBy;
    case "Awaiting confirmation":
      return b.confirmBy;
    case "Quote sent":
      return b.quoteAt ? plusHours(b.quoteAt, 72) : "";
    case "Confirmed": {
      const miss = noShowDeadline(b);
      return b.remindAt && (!miss || b.remindAt < miss) ? b.remindAt : miss;
    }
    case "In progress":
      // Normally empty because the visit code has been verified. This catches
      // inconsistent records that were marked in progress without a visit.
      return noShowDeadline(b);
    default:
      return "";
  }
}
const settled = (b: BookingDoc): BookingDoc => ({ ...b, watchAt: watchTime(b) });

// ---------- creating ----------
/** Why this day and time cannot be booked with this worker, or null. */
export function scheduleProblem(
  w: Worker,
  i: { date: string; time: string; urgent: boolean; at: string },
): string | null {
  const first = w.name.split(" ")[0];
  const now = new Date(i.at);
  if (i.urgent) {
    const block = urgentBlock(w, now);
    if (block === "off") return `${first} is not taking bookings right now.`;
    if (block === "closed") return "Urgent booking is closed from 1 AM to 5 AM. Choose a day and time instead.";
    if (block === "night") return `${first} does not take late night jobs.`;
    if (block === "urgent-off") return `${first} does not take urgent jobs.`;
    if (block) return `${first} is not on duty right now. Choose a day and time instead.`;
    return null;
  }
  const day = parseIsoDate(i.date);
  if (!day) return "Pick a date for the work.";
  if (i.date < isoDate(now)) return "That date has already passed.";
  if (i.date > isoDate(addDays(now, BOOKING_DAYS - 1)))
    return `Bookings open for the next ${BOOKING_DAYS} days.`;
  if (!worksOn(w, day) || w.busyDates.includes(i.date)) return `${first} is not free on that day.`;
  if (i.date === isoDate(now) && !w.availableToday) return `${first} is not free today.`;
  return timeProblem(w, i.date, i.time, now);
}

export type CreateInput = {
  id: string;
  at: string;
  city: string;
  area: string;
  address: string;
  addressLabel?: "home" | "office" | "other" | undefined;
  addressLabelNote?: string | undefined;
  /** The exact pinned spot. A booking cannot be made without it. */
  lat: number;
  lng: number;
  /** Booking for someone else: the person the worker will meet at this address. */
  forName?: string | undefined;
  forPhone?: string | undefined;
  /** The fraud check for this booking, made by the server. */
  risk?: Risk | undefined;
  /** The customer's own mobile number (the worker sees it only after payment). */
  phone?: string;
  date: string;
  time: string;
  estimate: number;
  /** The customer explicitly accepted this worker's outstation minimum order. */
  outstationMinimumAccepted?: boolean | undefined;
  outstationMinimumOrder?: number | undefined;
  kind: "fixed" | "visit";
  urgent: boolean;
  sizeLabel: string;
  problem: string;
  note: string;
};
/** A Google Maps link for the pin. Made here, never taken from the browser, so it can only ever point at the pinned spot. */
export const mapsLink = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
/** True for a real position inside India. Keeps empty (0,0) and typing mistakes out. */
export const validPin = (lat: unknown, lng: unknown) =>
  typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98;
export type Customer = { id: string; name: string; phone: string };

/** Why this one worker cannot be booked, or null. `freeVisitUsed` is true if the customer already has a free-visit booking this week. */
export function bookingProblem(
  worker: Worker | undefined,
  customerId: string,
  input: Pick<CreateInput, "city" | "estimate" | "address" | "area" | "lat" | "lng">,
  settings: AdminSettings,
  freeVisitUsed: boolean,
  allowUrgentWithoutLeadCredit = false,
): string | null {
  if (!worker || worker.status !== "Live") return "This worker is not available right now.";
  if (worker.ownerId === customerId) return "You cannot book your own profile.";
  if (worker.leadCredits < 1 && !allowUrgentWithoutLeadCredit) return "This worker is not taking new customers right now.";
  if (!worker.accepting) return `${worker.name.split(" ")[0]} is not taking bookings right now.`;
  if (input.address.trim().length < 5) return "Add the address where the work is needed.";
  const fit = serveabilityAtPoint(worker, { lat: input.lat, lng: input.lng }, 0, input.city, input.area);
  if (!fit.ok) return fit.message;
  // A customer can make as many bookings as they like. They pay the platform charge on each.
  void freeVisitUsed;
  return null;
}

/** One booking for one worker, or an error. The first worker's error stops everything; extra workers that do not fit are skipped. */
export function buildBooking(
  worker: Worker,
  customer: Customer,
  input: CreateInput,
  settings: AdminSettings,
  bookingId: string,
  groupId: string,
  freeVisitAvailable = isFreeVisit(worker, settings.newWorkerVisits),
): { booking: BookingDoc; notice: Notice } | { error: string } {
  const schedule = scheduleProblem(worker, input);
  if (schedule) return { error: schedule };
  if (containsPhoneNumber(`${input.problem} ${input.note}`))
    return { error: "Please do not write phone numbers. Use the app to talk to the worker." };
  for (const [where, place] of [
    [input.area || input.city, { city: input.city, area: input.area }],
    [worker.area || worker.city, { city: worker.city, area: worker.area }],
  ] as const) {
    const zone = zoneDecision(settings.zones ?? [], settings.openByDefault ?? true, place, worker.trade);
    if (!zone.open) return { error: zoneMessage(zone, where) };
  }
  const visit = input.kind === "visit";
  const estimate = visit ? visitCharge(worker) : Math.max(Math.round(input.estimate), 0);
  const fit = serveabilityAtPoint(
    worker,
    { lat: input.lat, lng: input.lng },
    0,
    input.city,
    input.area,
  );
  if (!fit.ok || (visit && fit.kind === "outstation"))
    return { error: fit.ok ? "Visit-first jobs are for the same city only." : fit.message };
  if (fit.kind === "outstation" && fit.minOrder > 0 &&
    (input.outstationMinimumAccepted !== true || !Number.isFinite(input.outstationMinimumOrder) || (input.outstationMinimumOrder ?? 0) < fit.minOrder))
    return { error: "Please accept this worker's outstation minimum order before sending the request." };
  const quote = visitQuote(freeVisitAvailable ? 0 : visitCharge(worker), settings.platformCharge);
  const plan = replyPlan(worker, new Date(input.at), {
    urgent: input.urgent,
    urgentMins: settings.workerResponseMins,
    plannedMins: settings.scheduledResponseMins,
    appointment: appointmentDate(input.date, input.time),
    typicalMins: worker.responseMins,
  });
  const booking: BookingDoc = settled({
    ...emptyFlow({
      kind: input.kind,
      urgent: input.urgent,
      sizeLabel: cleanText(input.sizeLabel, 60),
      groupId,
      events: [{ at: input.at, label: "Request sent. Nothing is charged yet." }],
    }),
    id: bookingId,
    customerId: customer.id,
    customerName: customer.name,
    customerPhone: customer.phone,
    workerId: worker.id,
    workerOwnerId: worker.ownerId,
    trade: worker.trade,
    service: tradeOf(worker.trade)?.label ?? "Worker",
    provider: worker.name,
    date: input.urgent ? isoDate(new Date(input.at)) : input.date,
    time: input.urgent ? "ASAP" : input.time,
    servicePrice: estimate,
    fee: quote.fee,
    advance: quote.advance,
    total: quote.payNow,
    balance: 0,
    status: "Requested",
    createdAt: input.at,
    updatedAt: input.at,
    txn: "",
    orderId: "",
    method: "",
    rating: 0,
    problem: cleanText(input.problem, 400),
    note: cleanText(input.note, 300),
    city: input.city,
    area: input.area,
    address: input.address.trim(),
    ...(input.addressLabel ? { addressLabel: input.addressLabel } : {}),
    ...(input.addressLabelNote ? { addressLabelNote: input.addressLabelNote } : {}),
    mapsUrl: mapsLink(input.lat, input.lng),
    lat: input.lat,
    lng: input.lng,
    ...(input.forName && input.forPhone ? { contactName: input.forName, contactPhone: input.forPhone } : {}),
    ...(input.risk && input.risk.level !== "low" ? { risk: input.risk } : {}),
    outstation: fit.kind === "outstation",
    outstationMinimumAccepted: fit.kind === "outstation" && fit.minOrder > 0 && input.outstationMinimumAccepted === true,
    outstationMinimumOrder: fit.kind === "outstation" ? fit.minOrder : 0,
    expiresAt: plan.deadline.toISOString(),
    creditUsed: 0,
    proofBeforeCount: 0,
    proofAfterCount: 0,
    watchAt: "",
  });
  return {
    booking: settled(booking),
    notice: {
      ...toWorker(
        booking,
        booking.urgent ? "Urgent booking request" : "New booking request",
        [
          booking.service,
          booking.area || booking.city,
          booking.time === "ASAP" ? "as soon as possible" : `${booking.date} ${booking.time}`,
          booking.servicePrice > 0 ? `about ₹${booking.servicePrice}` : "",
          booking.outstation ? "Outstation order" : "",
          booking.outstation && booking.outstationMinimumAccepted && (booking.outstationMinimumOrder ?? 0) > 0
            ? `customer accepted minimum order ₹${booking.outstationMinimumOrder!.toLocaleString("en-IN")}`
            : "",
        ]
          .filter(Boolean)
          .join(" · ") + ". Accept or reject within the time shown.",
      ),
      respondable: true,
      bookingId: booking.id,
      expiresAt: booking.expiresAt,
    },
  };
}

/** The four digits the customer shows when the worker arrives. */
export function visitCodeFor(id: string, at: string): string {
  let h = 17;
  for (const ch of `${id}|${at}`) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  return String(1000 + (h % 9000));
}

// ---------- the worker answers ----------
export function respond(
  b: BookingDoc,
  response: "accept" | "decline",
  worker: Worker,
  openLeads: number,
  customerCredit: number,
  settings: AdminSettings,
  at: string,
): Outcome {
  // Like a train seat: when two workers press Accept together, one gets it and the other is told at once, never both.
  if (b.status === "Expired" && b.closedReason === "taken")
    return fail("Another worker was faster. The customer picked someone else a moment ago.", 409);
  if (b.status !== "Requested") return fail("This request is no longer open.");
  if (b.expiresAt && b.expiresAt <= at) return fail("The time to answer has passed.");
  const fx = noEffects();
  // Learn how fast this worker really answers (a moving average), so the next customer sees an honest wait.
  const took = Math.max(1, Math.round((Date.parse(at) - Date.parse(b.createdAt)) / 60000));
  fx.worker.responseMins = Math.min(60, Math.max(1, Math.round(worker.responseMins * 0.7 + took * 0.3)));
  if (response === "decline") {
    // One request goes to several workers at once. The customer is not told about each "no": only the worker who says yes is shown.
    if (!b.groupId)
      fx.notices.push(
        toCustomer(b, `${b.provider} could not take this job`, "Nothing was charged. Pick another worker for the same time."),
      );
    return { ok: true, booking: settled(withEvent(b, at, "Worker declined", { status: "Declined" })), effects: fx };
  }
  // Urgent requests may reach workers with no customers left, so they can accept too. The count never goes below zero.
  if (!b.urgent && Math.max(0, worker.leadCredits - openLeads) < 1)
    return fail("You have no customers left. Add a pack to accept new requests.");
  const payBy = addMinutes(at, settings.payWindowMins);
  const creditUsed = Math.min(customerCredit, b.fee, Math.max(0, b.fee + b.advance - 1));
  fx.closeSiblings = b.groupId;
  fx.notices.push(
    toCustomer(b, `${b.provider} accepted`, `Pay within ${settings.payWindowMins} minutes to confirm the booking.`),
  );
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, "Worker accepted. Waiting for your payment", {
        status: "Awaiting payment",
        acceptedAt: at,
        payBy,
        expiresAt: payBy,
        creditUsed,
        total: b.fee + b.advance - creditUsed,
      }),
    ),
    effects: { ...fx, creditBack: -creditUsed },
  };
}

/** Closes a sibling that lost the race. */
export const closeSibling = (b: BookingDoc, at: string, reason: "taken" | "group-cancelled" = "taken"): BookingDoc =>
  settled(
    withEvent(b, at, reason === "taken" ? "Taken by another worker" : "Customer cancelled the request", {
      status: "Expired",
      closedReason: reason,
    }),
  );

/** One hour before the appointment, if that is still ahead. Empty for urgent jobs (the worker is already coming). */
export function reminderTime(b: BookingDoc, at: string): string {
  if (b.urgent) return "";
  const when = appointmentDate(b.date, b.time)?.getTime();
  if (!when) return "";
  const t = when - 3_600_000;
  return t > Date.parse(at) ? new Date(t).toISOString() : "";
}

/** The one-hour reminder, sent to both sides. Safe to run twice: it clears itself. */
export function remind(b: BookingDoc, at: string): Outcome | null {
  if (!b.remindAt || b.remindAt > at) return null;
  const fx = noEffects();
  if (b.status === "Confirmed" && !b.visitedAt) {
    fx.notices.push(
      toCustomer(b, "Visit in about an hour", `${b.provider} is due at ${b.time}. Keep the visit code ${b.visitCode} ready.`),
      toWorker(b, "Visit in about an hour", `${b.customerName || "Your customer"} · ${b.date} ${b.time}. Tap "I have left" when you start.`),
    );
  }
  return { ok: true, booking: settled({ ...b, remindAt: "" }), effects: fx };
}

/**
 * The worker reached the address and nobody was there. The booking goes to the support team, who check with the customer:
 * if the customer agrees, the worker gets the visit charge; if not, the customer is refunded.
 */
export function reportNotHome(b: BookingDoc, at: string): Outcome {
  if (b.status !== "Confirmed" || b.visitedAt) return fail("This visit is not waiting for you.");
  if (!b.leftAt) return fail("Tap “I have left for the visit” first. Report only after you have reached the address.");
  if (Date.parse(at) < notHomeOpensAt(b))
    return fail(`You can report this from ${NOT_HOME_FROM_MIN} minutes before the booked time.`);
  const fx = noEffects();
  fx.notices.push(
    toCustomer(b, "The worker says nobody was at home", `${b.provider} reached your address and could not meet you. The SaaraKaam team will call you to check. If you were home, tell them.`),
    toWorker(b, "Report received", "The SaaraKaam team will check with the customer. If they confirm, your visit charge is added to your wallet."),
  );
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, "Worker reports: reached the address, customer not available", {
        status: "Disputed",
        issueReason: "The worker reached the address but the customer was not available.",
        issueAt: at,
        issueStatus: "Open",
        issueBy: "worker",
      }),
    ),
    effects: fx,
  };
}

/**
 * Staff looked at a booking the fraud check flagged and found it fine. If the job is already done and the visit charge
 * was held back, it is released to the worker now.
 */
export function clearRisk(b: BookingDoc, at: string): Outcome {
  if (!b.risk || b.risk.level === "low" || b.risk.cleared) return fail("There is nothing to clear on this booking.");
  const release = b.status === "Completed" && b.released === 0 && b.advance > 0 && b.issueStatus !== "Refunded";
  const fx = noEffects();
  if (release) fx.notices.push(toWorker(b, "Visit charge released", `The team checked this booking. Your visit charge of ₹${b.advance} is now in your wallet.`));
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, release ? "Team checked: visit charge released" : "Team checked: looks fine", {
        risk: { ...b.risk, cleared: true },
        ...(release ? { released: b.advance } : {}),
      }),
    ),
    effects: fx,
  };
}

/** The worker taps "I have left": the customer is told, with the map and the visit code reminder. */
export function leftForVisit(b: BookingDoc, at: string): Outcome {
  if (b.status !== "Confirmed" || b.visitedAt) return fail("This visit is not waiting for you.");
  if (b.leftAt) return fail("You already told the customer you are on the way.");
  const fx = noEffects();
  fx.notices.push(
    toCustomer(b, `${b.provider.split(" ")[0]} has left for your place`, "Keep the 4-digit visit code ready and tell it only when they reach."),
  );
  return { ok: true, booking: settled(withEvent(b, at, "Worker is on the way", { leftAt: at })), effects: fx };
}

// ---------- the customer pays ----------
/**
 * Minutes of grace after the payment window once the customer has opened the bank's payment page (an order exists).
 * Someone who is typing an OTP at minute 9:59 must not lose the booking, and must never pay and be refunded.
 */
export const payGrace = (b: Pick<BookingDoc, "orderId">) => (b.orderId.startsWith("order_") ? 3 : 0);

export function pay(
  b: BookingDoc,
  payment: { method: BookingDoc["method"]; orderId: string; paymentId: string },
  at: string,
): Outcome {
  if (b.status !== "Awaiting payment") return fail("There is nothing to pay for on this booking.");
  if (b.payBy && addMinutes(b.payBy, payGrace(b)) <= at) return fail("The payment time has passed. Please book again.");
  const code = visitCodeFor(b.id, at);
  const fx = noEffects();
  fx.notices.push(
    toCustomer(b, "Booking confirmed", `Show the visit code ${code} to ${b.provider.split(" ")[0]} when they arrive.`),
    toWorker(b, "Customer paid", `${b.customerName || "The customer"} paid. Ask for their 4-digit visit code when you reach.`),
  );
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, "Paid. Booking confirmed. Visit code created", {
        status: "Confirmed",
        txn: payment.paymentId,
        orderId: payment.orderId,
        method: payment.method,
        expiresAt: "",
        payBy: "",
        visitCode: code,
        remindAt: reminderTime(b, at),
      }),
    ),
    effects: fx,
  };
}

// ---------- the sweep: deadlines that passed ----------
export function expire(b: BookingDoc, at: string): Outcome | null {
  const fx = noEffects();
  if (b.status === "Requested" && b.expiresAt && b.expiresAt <= at) {
    if (!b.groupId) fx.notices.push(toCustomer(b, `${b.provider} did not respond`, "Nothing was charged. Try another worker."));
    // A request nobody answered is not a failed job: the worker may simply not want it.
    return { ok: true, booking: settled(withEvent(b, at, "No reply from the worker", { status: "Expired" })), effects: fx };
  }
  if (b.status === "Awaiting payment" && b.payBy && addMinutes(b.payBy, payGrace(b)) <= at) {
    fx.creditBack = b.creditUsed;
    fx.notices.push(
      toCustomer(b, "Booking expired", "You did not pay in time, so the worker was released. Nothing was charged."),
    );
    return { ok: true, booking: settled(withEvent(b, at, "Not paid in time. The slot was released", { status: "Expired" })), effects: fx };
  }
  // The worker never came: one hour after the booked time the booking is cancelled and everything is refunded.
  const missed = noShowDeadline(b);
  if (missed && missed <= at) {
    fx.creditBack = b.creditUsed;
    fx.refunds.push({
      amount: b.total,
      why: "The worker did not arrive. We refunded the visit charge and the platform charge in full.",
    });
    fx.worker.failedJobs = 1;
    fx.worker.noShow = 1;
    fx.worker.leadCredits = -1; // the worker loses one customer
    fx.notices.push(
      {
        ...toCustomer(
          b,
          `${b.provider} did not arrive`,
          `Worker didn't arrive. Refund started. Rebook: saarakaam.in/workers`,
        ),
        to: "/workers",
      },
      toWorker(
        b,
        "You missed a booking",
        "You did not reach the customer within an hour of the booked time, so the booking was cancelled and fully refunded. You lost 1 customer and received 1 strike. Three strikes suspend your profile until support reviews it.",
      ),
    );
    return {
      ok: true,
      booking: settled(withEvent(b, at, "Worker did not arrive. Cancelled and fully refunded", { status: "Cancelled", closedReason: "no-show" })),
      effects: fx,
    };
  }
  if (b.status === "Quote sent" && b.quoteStatus === "Sent" && b.quoteAt && plusHours(b.quoteAt, 72) <= at)
    return respondQuote(b, false, at);
  if (b.status === "Awaiting confirmation" && b.confirmBy && b.confirmBy <= at)
    return finish(b, at, "Confirmed automatically: no reply in time");
  return null;
}

// ---------- worker cancellation ----------
export function cancelByWorker(b: BookingDoc, settings: AdminSettings, at: string): Outcome {
  void settings; // Kept alongside the other engine actions for a consistent cancellation contract.
  if (b.status === "Requested") return fail("Use Decline for a request you have not accepted.");
  if (b.visitedAt || (b.kind === "visit" && b.quoteStatus === "Accepted"))
    return fail("The visit code was entered, so this booking can no longer be cancelled by the worker. Use Report a problem.");
  if (!(b.status === "Awaiting payment" || b.status === "Confirmed")) return fail("This booking can no longer be cancelled by the worker.");
  const fx = noEffects();
  fx.creditBack = b.creditUsed;
  fx.worker.cancelled = 1;
  if (b.status === "Awaiting payment") {
    fx.notices.push(
      toCustomer(b, `${b.provider} cannot come`, "Nothing was charged. Try another worker."),
      toWorker(b, "Booking cancelled", "You cancelled this booking. Nothing was charged to the customer."),
    );
  } else {
    fx.refunds.push({ amount: b.total, why: "The worker cancelled. We refunded the visit charge and the platform charge in full." });
    fx.worker.failedJobs = 1;
    const appointment = appointmentDate(b.date, b.time)?.getTime();
    const late = b.urgent || (appointment !== undefined && appointment - Date.parse(at) <= WORKER_LATE_CANCEL_HOURS * 3_600_000);
    if (late) fx.worker.leadCredits = -1;
    fx.notices.push(
      { ...toCustomer(b, `${b.provider} cannot come`, "Refund started. Rebook: saarakaam.in/workers"), to: "/workers" },
      toWorker(b, "Booking cancelled", "You cancelled this booking. The customer has been fully refunded."),
    );
  }
  return { ok: true, booking: settled(withEvent(b, at, "Cancelled by the worker", { status: "Cancelled", closedReason: "worker-cancelled" })), effects: fx };
}

// ---------- cancel ----------
export function cancel(
  b: BookingDoc,
  actor: "customer" | "admin",
  settings: AdminSettings,
  at: string,
): Outcome {
  const open: BookingStatus[] = ["Awaiting payment", "Requested", "Confirmed"];
  if (actor === "admin") {
    if (["Cancelled", "Declined", "Expired", "Completed", "Disputed"].includes(b.status))
      return fail("This booking is already closed.");
  } else {
    if (!open.includes(b.status)) return fail("This booking can no longer be cancelled.");
    if (b.visitedAt || (b.kind === "visit" && b.quoteStatus === "Accepted"))
      return fail("The visit code was entered, so this booking can no longer be cancelled and the visit charge is not refunded. Use “Report a problem” if the work has an issue.");
    const closed = cancelBlockReason(b, Date.parse(at));
    if (closed) return fail(closed);
  }
  const fx = noEffects();
  if (b.status === "Awaiting payment") fx.creditBack = b.creditUsed;
  if (b.status === "Confirmed" || (actor === "admin" && b.txn)) {
    const hours = settings.freeCancelHours;
    const early = b.urgent
      ? Date.parse(at) - Date.parse(b.acceptedAt || b.createdAt) <= 10 * 60000
      : (appointmentDate(b.date, b.time)?.getTime() ?? 0) - Date.parse(at) >= hours * 3_600_000;
    const back = actor === "admin" ? b.total : early ? b.advance : 0;
    if (back > 0)
      fx.refunds.push({
        amount: back,
        why:
          actor === "admin"
            ? "The SaaraKaam team cancelled this booking."
            : "You cancelled in time. The platform charge is not refunded.",
      });
    else if (actor !== "admin")
      fx.notices.push({
        userId: b.customerId,
        kind: "payment",
        title: "No refund on this cancel",
        text:
          b.advance > 0
            ? `Cancels less than ${hours} hours before the visit keep the visit charge for the worker.`
            : "The platform charge is not refunded after payment.",
        to: "/payments",
      });
  }
  if (actor === "admin")
    fx.notices.push(toCustomer(b, "Booking cancelled", `${b.service} was cancelled by the SaaraKaam team.`));
  else
    fx.notices.push(toWorker(b, "Booking cancelled", `${b.customerName || "The customer"} cancelled.`));
  return {
    ok: true,
    booking: settled(withEvent(b, at, "Booking cancelled", { status: "Cancelled" })),
    effects: fx,
  };
}

export function reschedule(
  b: BookingDoc,
  worker: Worker,
  date: string,
  time: string,
  at: string,
): Outcome {
  if (!(["Awaiting payment", "Requested", "Confirmed"] as BookingStatus[]).includes(b.status))
    return fail("This booking can no longer be moved.");
  if (b.visitedAt) return fail("The worker has already visited.");
  const problem = scheduleProblem(worker, { date, time, urgent: false, at });
  if (problem) return fail(problem);
  return {
    ok: true,
    booking: settled(withEvent(b, at, "Time changed", { date, time, urgent: false })),
    effects: noEffects(),
  };
}

// ---------- the visit ----------
export function verifyVisit(b: BookingDoc, code: string, at: string): Outcome {
  if (b.status !== "Confirmed" || b.visitedAt) return fail("This visit cannot be confirmed.");
  if (!/^\d{4}$/.test(code) || code !== b.visitCode) return fail("That code does not match. Ask the customer again.");
  const fx = noEffects();
  fx.worker.leadCredits = -1;
  // No notification here: both people are standing at the door, and the screens update by themselves.
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, "Visit confirmed with the code. The visit charge is held until the job is finished", {
        visitedAt: at,
      }),
    ),
    effects: fx,
  };
}

// ---------- quote, work, proof, confirmation ----------
export function sendQuote(
  b: BookingDoc,
  amount: number,
  days: number,
  note: string,
  at: string,
): Outcome {
  if (b.kind !== "visit" || !b.visitedAt || b.quoteStatus === "Accepted")
    return fail("A price can be sent only after the visit of a visit-first job.");
  if (!(b.status === "Confirmed" || b.status === "Quote sent")) return fail("This booking is not open.");
  amount = Math.round(amount);
  const problem = quoteProblem(amount, days);
  if (problem) return fail(problem);
  if (containsPhoneNumber(note)) return fail("Do not write phone numbers in the note.");
  const fx = noEffects();
  fx.notices.push(
    toCustomer(b, "Quote received", `${rupees(amount)} for ${days} day${days > 1 ? "s" : ""}. Accept it to start the work.`),
  );
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, `Quote sent: ${rupees(amount)}, ${days} day${days > 1 ? "s" : ""}`, {
        status: "Quote sent",
        quoteAmount: amount,
        quoteDays: days,
        quoteNote: cleanText(note, 300),
        quoteAt: at,
        quoteStatus: "Sent",
      }),
    ),
    effects: fx,
  };
}

export function respondQuote(b: BookingDoc, accept: boolean, at: string): Outcome {
  if (b.status !== "Quote sent" || b.quoteStatus !== "Sent") return fail("There is no price waiting.");
  const fx = noEffects();
  if (accept) {
    fx.notices.push(toWorker(b, "Quote accepted", `${rupees(b.quoteAmount)} agreed. You can start the work.`));
    return {
      ok: true,
      booking: settled(
        withEvent(b, at, `Quote accepted: ${rupees(b.quoteAmount)}`, {
          status: "Confirmed",
          quoteStatus: "Accepted",
          finalAmount: b.quoteAmount,
        }),
      ),
      effects: fx,
    };
  }
  return closeAfterVisit({ ...b, quoteStatus: "Declined" }, at, "The customer did not take the quote");
}

/**
 * The worker came, the meeting happened, but the customer does not want to go ahead.
 * This is not a cancellation: SaaraKaam only brings the two people together. The customer keeps no refund
 * (visit charge and platform charge), and the visit charge goes to the worker's wallet.
 */
export function closeAfterVisit(b: BookingDoc, at: string, why: string): Outcome {
  if (!b.visitedAt) return fail("The worker has not visited yet.");
  if (!(["Confirmed", "Quote sent"] as BookingStatus[]).includes(b.status)) return fail("This booking cannot be closed this way now.");
  if (b.startedAt) return fail("The work has already started. Report a problem instead.");
  const fx = noEffects();
  fx.notices.push(
    toWorker(b, "Meeting done, customer did not hire", `${why}. Your visit charge${b.advance > 0 ? ` of ₹${b.advance}` : ""} is added to your wallet.`),
    toCustomer(b, "Booking closed", "The visit is done and the booking is closed. The visit and platform charges are not refunded."),
  );
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, `Meeting done. ${why}. The visit charge goes to the worker`, {
        status: "Completed",
        metOnly: true,
        confirmedAt: at,
        released: b.advance,
        commission: 0,
        owed: 0,
      }),
    ),
    effects: fx,
  };
}

export function startWork(b: BookingDoc, photoCount: number, at: string): Outcome {
  if (b.status !== "Confirmed" || !b.visitedAt) return fail("Confirm the visit with the code first.");
  if (b.kind === "visit" && b.quoteStatus !== "Accepted") return fail("The customer has not accepted a price yet.");
  const fx = noEffects();
  fx.notices.push(toCustomer(b, "Work started", "The worker has started."));
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, "Work started", {
        status: "In progress",
        startedAt: at,
        proofBeforeCount: Math.min(MAX_PROOF_PHOTOS, Math.max(0, photoCount)),
      }),
    ),
    effects: fx,
  };
}

export function markDone(
  b: BookingDoc,
  input: { finalAmount?: number; receivedAmount?: number; note?: string; photoCount?: number },
  settings: AdminSettings,
  at: string,
): Outcome {
  // Simple flow: the worker met the customer (visit code entered) and taps "Work is done". No price, amounts or photos are asked:
  // the job price is settled directly between the two. The customer then confirms (or stays silent for 3 hours), which completes
  // the booking and pays the visit charge to the worker. Rating is separate and comes after.
  if (!(b.status === "In progress" || b.status === "Confirmed") || !b.visitedAt)
    return fail("This job is not ready to be marked done.");
  const note = input.note ?? "";
  if (containsPhoneNumber(note)) return fail("Do not write phone numbers in the note.");
  const final = b.quoteAmount || b.servicePrice;
  const received = 0;
  const photoCount = Math.max(0, input.photoCount ?? 0);
  const days = daysBetween(b.startedAt || b.acceptedAt || b.createdAt, at);
  const fx = noEffects();
  fx.notices.push(
    toCustomer(b, `${b.provider} says the work is done`, `Please check the work. If it is fine, tap Confirm. If you do nothing, it is accepted in ${settings.confirmHours} hours and the visit charge goes to ${b.provider}. Report a problem within that time if something is wrong. You can rate the work after.`),
  );
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, `Worker marked the work done (${days} day${days > 1 ? "s" : ""}, ${rupees(final)})`, {
        status: "Awaiting confirmation",
        doneAt: at,
        confirmBy: plusHours(at, settings.confirmHours),
        proofAfterCount: Math.min(MAX_PROOF_PHOTOS, photoCount),
        finalAmount: final,
        receivedAmount: received,
        daysTaken: days,
        workerNote: cleanText(note, 300),
      }),
    ),
    effects: fx,
  };
}

/** The job is finished and accepted: by the customer, by silence, or by the team. */
/** A booking the fraud check marked "high" keeps the worker's visit charge back until a person on the team clears it. */
export const payoutHeld = (b: Pick<BookingDoc, "risk" | "advance">) => b.risk?.level === "high" && !b.risk.cleared && b.advance > 0;

export function finish(b: BookingDoc, at: string, how: string): Outcome {
  const final = b.finalAmount || b.servicePrice;
  const fx = noEffects();
  fx.worker.jobsDone = 1;
  const held = payoutHeld(b);
  fx.notices.push(
    toCustomer(b, "Job completed", `${b.provider}. The work is accepted. Please rate it.`),
    toWorker(b, "Job completed", `${b.customerName || "Customer"} · the work price is settled directly with the customer.${b.advance > 0 ? (held ? ` Your visit charge of ₹${b.advance} is on a short check by the team and will reach your wallet soon.` : ` Your visit charge of ₹${b.advance} is now in your wallet.`) : ""}`),
  );
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, how, {
        status: "Completed",
        confirmedAt: at,
        finalAmount: final,
        released: held ? 0 : b.advance,
        commission: 0,
        owed: 0,
        issueStatus: b.issueStatus === "Open" ? "Resolved" : b.issueStatus,
      }),
    ),
    effects: fx,
  };
}

export function confirmDone(b: BookingDoc, actor: "customer" | "admin", at: string): Outcome {
  if (b.status !== "Awaiting confirmation") return fail("There is nothing to confirm.");
  return finish(b, at, actor === "customer" ? "Customer confirmed the work" : "Confirmed by the SaaraKaam team");
}

export function raiseIssue(b: BookingDoc, reason: string, at: string): Outcome {
  reason = cleanText(reason, 400);
  if (reason.length < 10) return fail("Please write a little more (at least 10 letters).");
  if (containsPhoneNumber(reason)) return fail("Do not write phone numbers.");
  if (!(["Confirmed", "In progress", "Awaiting confirmation"] as BookingStatus[]).includes(b.status))
    return fail("A problem can be reported only on a confirmed booking.");
  const fx = noEffects();
  fx.notices.push(toWorker(b, "Problem reported", "The SaaraKaam team will look at the photos and both sides."));
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, "Problem reported", {
        status: "Disputed",
        issueReason: reason,
        issueAt: at,
        issueStatus: "Open",
      }),
    ),
    effects: { ...fx, notices: [...fx.notices, toCustomer(b, "Problem reported", "The SaaraKaam team will reply within 2 working days.")] },
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The team's decision on a complaint.
 *  - "release": the work is accepted; the worker gets the visit charge.
 *  - "refund": everything the customer paid goes back; the worker gets nothing.
 *  - "split": the team picks both numbers, e.g. refund the platform charge and still pay the worker for the visit.
 *    The worker can get at most the visit charge, and the two together can never be more than the customer paid.
 */
export function resolveDispute(
  b: BookingDoc,
  outcome: "refund" | "release" | "split",
  note: string,
  at: string,
  split?: { refund: number; worker: number },
): Outcome {
  if (b.status !== "Disputed" || b.issueStatus !== "Open") return fail("There is no open complaint.");
  if (outcome === "release" && b.issueBy === "worker") return releaseNotHome(b, at, note);
  if (outcome === "release") {
    // The team has just looked at this booking, so a fraud hold is cleared by the same decision.
    const done = finish(b.risk ? { ...b, risk: { ...b.risk, cleared: true } } : b, at, "Team decision: work accepted");
    if (!done.ok) return done;
    return {
      ...done,
      booking: settled(withEvent({ ...done.booking, issueStatus: "Resolved" }, at, cleanText(note, 200) || "Dispute closed")),
    };
  }
  const fx = noEffects();
  if (outcome === "split") {
    const refund = round2(split?.refund ?? 0);
    const pay = round2(split?.worker ?? 0);
    if (!(refund >= 0) || !(pay >= 0)) return fail("Enter amounts of ₹0 or more.");
    if (refund + pay <= 0) return fail("Refund the customer or pay the worker something.");
    if (pay > b.advance) return fail(`The worker's visit charge is ₹${b.advance}. You cannot pay more than that.`);
    if (refund + pay > b.total) return fail(`The customer paid ₹${b.total}. Refund and payment together cannot be more.`);
    if (refund > 0) fx.refunds.push({ amount: refund, why: "The team refunded part of this booking after a complaint." });
    const said = `${refund > 0 ? `₹${refund} goes back to the customer` : "No refund"}${pay > 0 ? `; ₹${pay} goes to the worker's wallet` : ""}.`;
    fx.notices.push(
      toCustomer(b, "Complaint decided", refund > 0 ? `The team decided: ₹${refund} is refunded to you.` : "The team looked at your complaint and decided to keep the booking as done."),
      toWorker(b, "Complaint decided", pay > 0 ? `The team decided: ₹${pay} of your visit charge is added to your wallet.` : "The team decided this booking pays no visit charge."),
    );
    return {
      ok: true,
      booking: settled(
        withEvent(b, at, `Team decision: ${said} ${cleanText(note, 200)}`.trim(), {
          status: refund >= b.total ? "Cancelled" : "Completed",
          issueStatus: refund > 0 ? "Refunded" : "Resolved",
          confirmedAt: at,
          released: pay,
        }),
      ),
      effects: fx,
    };
  }
  fx.refunds.push({ amount: b.total, why: "The team refunded this booking after a complaint." });
  fx.worker.failedJobs = 1; // decided for the customer
  // The worker said nobody was home but the customer was: it counts as a missed booking (1 customer lost and 1 strike).
  const falseReport = b.issueBy === "worker";
  if (falseReport) {
    fx.worker.noShow = 1;
    fx.worker.leadCredits = -1;
  }
  fx.notices.push(
    toCustomer(b, "Complaint decided", "The team decided in favour of a full refund, including the platform charge."),
    toWorker(
      b,
      "Complaint decided",
      falseReport
        ? "The team checked with the customer and the customer was home, so the booking was refunded. This counts as a missed booking: you lost 1 customer and received 1 strike. Three strikes suspend your profile."
        : "The team decided in favour of a refund.",
    ),
  );
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, `Team decision: refund. ${cleanText(note, 200)}`.trim(), {
        status: "Cancelled",
        issueStatus: "Refunded",
        released: 0,
      }),
    ),
    effects: fx,
  };
}

/**
 * The worker reached the address and the customer was not available (the customer confirmed it, or the team did).
 * The visit charge goes to the worker; the platform charge is not refunded. This is not a finished job: no rating is asked.
 */
export function releaseNotHome(b: BookingDoc, at: string, note: string): Outcome {
  const fx = noEffects();
  // The worker made the trip and the customer was not there: the visit counts as a used customer, but it is no fault of the worker,
  // so there is no strike.
  fx.worker.leadCredits = -1;
  fx.notices.push(
    toWorker(b, "Visit charge released", b.advance > 0 ? `The customer was not available. Your visit charge of ₹${b.advance} is now in your wallet.` : "The customer was not available. This visit had no visit charge."),
    toCustomer(b, "Booking closed", "The worker reached your address and you were not available. The visit charge goes to the worker and the platform charge is not refunded."),
  );
  return {
    ok: true,
    booking: settled(
      withEvent(b, at, `Customer was not available. ${cleanText(note, 200)} The visit charge goes to the worker`.replace(/\s+/g, " ").trim(), {
        status: "Completed",
        metOnly: true,
        issueStatus: "Resolved",
        confirmedAt: at,
        released: b.advance,
        commission: 0,
        owed: 0,
        ...(b.risk ? { risk: { ...b.risk, cleared: true } } : {}),
      }),
    ),
    effects: fx,
  };
}

/**
 * The customer's answer to "the worker says nobody was home". "Not available" confirms it, so it closes at once.
 * "I was home" keeps it open and the team checks with both sides before anyone is paid.
 */
export function answerNotHome(b: BookingDoc, wasHome: boolean, at: string): Outcome {
  if (b.status !== "Disputed" || b.issueBy !== "worker" || b.issueStatus !== "Open") return fail("There is nothing to answer on this booking.");
  if (!wasHome) return releaseNotHome(b, at, "The customer confirmed it.");
  return {
    ok: true,
    booking: settled(withEvent(b, at, "Customer says they were home. The team will check with both sides")),
    effects: noEffects(),
  };
}

export function rate(b: BookingDoc, rating: number, feedback = ""): Outcome {
  if (b.status === "Awaiting confirmation") return fail("Please confirm the work first. You can rate it right after.");
  if (b.status !== "Completed" || b.rating) return fail("You can rate a completed job once.");
  const value = Math.min(5, Math.max(1, Math.round(rating)));
  const note = cleanText(feedback, 300);
  if (note && findContactLeak(note)) return fail("Please do not write phone numbers, links or social handles in feedback.");
  const fx = noEffects();
  fx.worker.rating = { value };
  fx.notices.push(toWorker(b, `New ${value}★ rating`, note ? `“${note}”` : `${b.customerName || "A customer"} rated your work.`));
  return { ok: true, booking: { ...b, rating: value, feedback: note, updatedAt: new Date().toISOString() }, effects: fx };
}
