// Dates, working hours and reply windows. Pure functions on local time (the app is for India, one time zone).
// `now` is always passed in so everything here can be tested without a real clock.

import type { Worker } from "./workers.js";

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseIsoDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) || isoDate(d) !== value ? null : d;
}
export const addDays = (d: Date, n: number) => {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return out;
};
/** "Today", "Tomorrow", "Tue, 28 Oct". Old free-text values (from earlier saves) are shown as they are. */
export function formatDay(value: string, now: Date = new Date()): string {
  const d = parseIsoDate(value);
  if (!d) return value;
  const today = isoDate(now);
  if (value === today) return "Today";
  if (value === isoDate(addDays(now, 1))) return "Tomorrow";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

// ---------- Working hours ----------
export type Hours = { start: number; end: number };
/** "8 AM – 8 PM" → 8 and 20. "Any time (call first)" → the whole day. */
export function parseHours(text: string): Hours {
  const m = /(\d{1,2})(?::\d{2})?\s*(AM|PM)\s*[–-]\s*(\d{1,2})(?::\d{2})?\s*(AM|PM)/i.exec(text);
  if (!m) return { start: 0, end: 24 };
  const hour = (h: string, ap: string) => (Number(h) % 12) + (ap.toUpperCase() === "PM" ? 12 : 0);
  const start = hour(m[1] ?? "0", m[2] ?? "AM");
  let end = hour(m[3] ?? "0", m[4] ?? "PM");
  if (end <= start) end += 24;
  return { start, end: Math.min(end, 24) };
}
/** "10:00 AM" → 10, "6:00 PM" → 18. */
export function slotHour(slot: string): number | null {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(slot.trim());
  if (!m) return null;
  return (Number(m[1]) % 12) + (m[3]?.toUpperCase() === "PM" ? 12 : 0) + Number(m[2]) / 60;
}
const DAY_SETS: Record<string, number[]> = {
  "Mon – Sat": [1, 2, 3, 4, 5, 6],
  "Every day": [0, 1, 2, 3, 4, 5, 6],
  "Mon – Fri": [1, 2, 3, 4, 5],
  "Weekends only": [0, 6],
};
type Schedule = Pick<Worker, "workingDays" | "hours" | "busyDates" | "busyUntil" | "accepting">;

export const worksOnWeekday = (w: Schedule, day: Date) =>
  (DAY_SETS[w.workingDays] ?? DAY_SETS["Mon – Sat"] ?? []).includes(day.getDay());
/** The worker takes work on this calendar day (weekly days off and marked busy dates both count). */
export const worksOn = (w: Schedule, day: Date) =>
  worksOnWeekday(w, day) && !w.busyDates.includes(isoDate(day));

const atHour = (day: Date, hour: number) =>
  new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    Math.floor(hour),
    Math.round((hour % 1) * 60),
  );

/** True when a message would reach the worker right now: on a working day, inside hours, not snoozed. */
export function isReachableNow(w: Schedule, now: Date): boolean {
  if (!w.accepting) return false;
  if (w.busyUntil && new Date(w.busyUntil).getTime() > now.getTime()) return false;
  if (!worksOn(w, now)) return false;
  const { start, end } = parseHours(w.hours);
  const h = now.getHours() + now.getMinutes() / 60;
  return h >= start && h < end;
}

/** The next moment (not before `from`) when the worker is expected to be reachable, or null within 21 days. */
export function nextOpening(w: Schedule, from: Date): Date | null {
  const { start, end } = parseHours(w.hours);
  let t = from;
  if (w.busyUntil) {
    const until = new Date(w.busyUntil);
    if (until.getTime() > t.getTime()) t = until;
  }
  for (let i = 0; i < 21; i += 1) {
    const day = addDays(t, i);
    if (!worksOn(w, day)) continue;
    const open = atHour(day, start);
    const close = atHour(day, end);
    const candidate = open.getTime() > t.getTime() ? open : t;
    if (candidate.getTime() < close.getTime()) return candidate;
  }
  return null;
}

/** Adds `minutes` of the worker's reachable time to `from`, skipping nights and days off. */
export function addWorkingMinutes(w: Schedule, from: Date, minutes: number): Date {
  let remaining = minutes;
  let cursor = from;
  const { end } = parseHours(w.hours);
  for (let i = 0; i < 30; i += 1) {
    const open = nextOpening(w, cursor);
    if (!open) break;
    const close = atHour(new Date(open.getFullYear(), open.getMonth(), open.getDate()), end);
    const free = (close.getTime() - open.getTime()) / 60000;
    if (free >= remaining) return new Date(open.getTime() + remaining * 60000);
    remaining -= free;
    cursor = close;
  }
  return new Date(from.getTime() + minutes * 60000);
}

export type ReplyPlan = {
  /** When an unanswered request expires and the customer is refunded. */
  deadline: Date;
  /** The worker is reachable right now, so the short window applies. */
  live: boolean;
  /** One plain sentence for the customer. */
  message: string;
};
/**
 * How long a worker gets to answer a booking.
 * - Urgent ("Abhi chahiye"): the short window, and only for workers who are reachable right now.
 * - Planned: a longer window counted in the worker's own working hours, so someone who is asleep,
 *   bathing, on a ladder or off for the day is not penalised and the customer is not left waiting for ever.
 */
/** The most time any worker gets to accept a request. */
export const ACCEPT_WINDOW_MINS = 10;

export function replyPlan(
  w: Schedule,
  now: Date,
  opts: {
    urgent: boolean;
    urgentMins: number;
    plannedMins: number;
    appointment?: Date | null;
    /** How fast this worker usually answers, in minutes (from their past answers). */
    typicalMins?: number;
  },
): ReplyPlan {
  const live = isReachableNow(w, now);
  // Every request gets the same window: ten minutes at most, whoever the worker is, urgent or planned.
  // Staff can only make it shorter (never longer) in the settings. It no longer changes with how fast a worker usually
  // answers or with the appointment time, so a worker never sees a request with only a few seconds left.
  const mins = Math.max(1, Math.min(ACCEPT_WINDOW_MINS, opts.urgent ? opts.urgentMins : opts.plannedMins));
  const deadline = new Date(now.getTime() + mins * 60000);
  const when = deadline.toLocaleString("en-IN", { hour: "numeric", minute: "2-digit" });
  return {
    deadline,
    live,
    message: live
      ? `${mins <= 15 ? "Usually" : "Within"} ${mins} min. Reply expected by ${when}. No reply means nothing is charged.`
      : `Not on duty right now, so the answer may be slower. Reply expected by ${when} (within ${mins} min). No reply means nothing is charged.`,
  };
}

// ---------- Choosing a day ----------
export type DayChip = {
  iso: string;
  label: string;
  weekday: string;
  day: number;
  free: boolean;
  why: string;
};
/** The next `count` days with a reason on each day the worker cannot come. Today needs the worker to be on duty. */
export function dayChips(
  w: Schedule & Pick<Worker, "availableToday">,
  now: Date,
  count = 14,
): DayChip[] {
  const out: DayChip[] = [];
  const { end } = parseHours(w.hours);
  const h = now.getHours() + now.getMinutes() / 60;
  for (let i = 0; i < count; i += 1) {
    const d = addDays(now, i);
    const iso = isoDate(d);
    let why = "";
    if (!worksOnWeekday(w, d)) why = "Day off";
    else if (w.busyDates.includes(iso)) why = "Busy";
    else if (i === 0 && !w.availableToday) why = "Not today";
    else if (i === 0 && h >= end - 1) why = "Closed for today";
    out.push({
      iso,
      label: formatDay(iso, now),
      weekday: d.toLocaleDateString("en-IN", { weekday: "short" }),
      day: d.getDate(),
      free: why === "",
      why,
    });
  }
  return out;
}
export const nextFreeDay = (chips: DayChip[]) => chips.find((c) => c.free) ?? null;

export const SLOTS = ["8:00 AM", "10:00 AM", "12:00 PM", "2:00 PM", "4:00 PM", "6:00 PM"] as const;
/** Slots inside the worker's hours; for today only the ones still ahead. */
export function slotsFor(w: Pick<Worker, "hours">, iso: string, now: Date): string[] {
  const { start, end } = parseHours(w.hours);
  const h = now.getHours() + now.getMinutes() / 60;
  const today = iso === isoDate(now);
  return SLOTS.filter((s) => {
    const sh = slotHour(s) ?? 0;
    return sh >= start && sh < end && (!today || sh >= h + 1);
  });
}
/** How many days ahead a booking can be made, today included. */
export const BOOKING_DAYS = 15;

/** "15:25" (a time picker's value) → "3:25 PM". Anything else comes back unchanged. */
export function to12h(value: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return value;
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h >= 12 ? "PM" : "AM"}`;
}
/** "3:25 PM" → "15:25" for a time picker. Returns "" when it is not a clock time. */
export function to24h(slot: string): string {
  const h = slotHour(slot);
  if (h === null) return "";
  const total = Math.round(h * 60);
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
}
/** The earliest clock time (in minutes) a booking can start on this day: opening time, or an hour from now when it is today. */
export function earliestMinutes(w: Pick<Worker, "hours">, iso: string, now: Date): number {
  const { start } = parseHours(w.hours);
  const today = iso === isoDate(now);
  const ahead = today ? Math.ceil((now.getHours() * 60 + now.getMinutes() + 60) / 5) * 5 : 0;
  return Math.max(Math.round(start * 60), ahead);
}
/** The latest clock time (in minutes) a booking can start: the last 30 minutes before closing. */
export const latestMinutes = (w: Pick<Worker, "hours">) => Math.min(Math.round(parseHours(w.hours).end * 60) - 30, 24 * 60 - 1);
/** Why this clock time cannot be booked with this worker on this day, or null. Any minute inside working hours is fine. */
export function timeProblem(w: Pick<Worker, "hours">, iso: string, time: string, now: Date): string | null {
  const h = slotHour(time);
  if (h === null) return "Pick a time for the work.";
  const minutes = Math.round(h * 60);
  const { start, end } = parseHours(w.hours);
  const fmt = (m: number) => to12h(`${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`);
  if (minutes < Math.round(start * 60) || minutes > latestMinutes(w))
    return `Pick a time between ${fmt(Math.round(start * 60))} and ${fmt(Math.min(latestMinutes(w), Math.round(end * 60)))}, the worker's hours.`;
  if (minutes < earliestMinutes(w, iso, now)) return "Pick a time at least 1 hour from now.";
  return null;
}
/** A worker can report "customer not at home" from this many minutes before the booked time (urgent bookings: at once). */
export const NOT_HOME_FROM_MIN = 15;
/** When "customer not at home" opens for a booking, in ms. 0 means it is open already (urgent, or no clock time). */
export function notHomeOpensAt(b: { date: string; time: string; urgent?: boolean }): number {
  if (b.urgent) return 0;
  const start = appointmentDate(b.date, b.time)?.getTime();
  return start === undefined ? 0 : start - NOT_HOME_FROM_MIN * 60_000;
}

/** Date and time of a booking for deadline maths. Returns null for "ASAP" or old text values. */
export function appointmentDate(iso: string, slot: string): Date | null {
  const d = parseIsoDate(iso);
  const h = slotHour(slot);
  if (!d || h === null) return null;
  // Booking slots are India local time (IST), independent of the server/browser timezone.
  const minutes = Math.round(h * 60);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(minutes / 60), minutes % 60) - 330 * 60_000);
}

/** Worker cancellation inside this window before the appointment costs one customer. */
export const WORKER_LATE_CANCEL_HOURS = 3;
export function isWorkerLateCancel(b: { date: string; time: string; urgent?: boolean }, now: number): boolean {
  if (b.urgent) return true;
  const appointment = appointmentDate(b.date, b.time)?.getTime();
  return appointment !== undefined && appointment - now <= WORKER_LATE_CANCEL_HOURS * 3_600_000;
}

/** A customer can cancel a confirmed booking until this many minutes before the visit. */
export const CANCEL_CLOSES_MIN = 60;
/**
 * Why a customer can no longer cancel a confirmed booking, or "" while they still can.
 * One rule for the server's answer and for whether the Cancel button is shown at all.
 */
export function cancelBlockReason(
  b: {
    status: string;
    date: string;
    time: string;
    urgent: boolean;
    acceptedAt?: string | undefined;
    createdAt: string;
    leftAt: string;
  },
  nowMs: number,
): string {
  if (b.status !== "Confirmed") return "";
  if (b.leftAt)
    return "The worker has already left for your place, so cancelling is closed. If you cannot be there, tell them in the chat or contact support.";
  if (b.urgent) {
    const since = nowMs - Date.parse(b.acceptedAt || b.createdAt);
    return since > 10 * 60_000
      ? "An urgent visit can be cancelled only in the first 10 minutes after the worker accepts."
      : "";
  }
  const at = appointmentDate(b.date, b.time)?.getTime();
  return at !== undefined && at - nowMs < CANCEL_CLOSES_MIN * 60_000
    ? "Cancelling closes 1 hour before the visit, because the worker is getting ready for you. If something came up, tell them in the chat or contact support."
    : "";
}

/** "Free today", "Back at 9 AM", "Next free Tue 28 Oct". Used on cards and profiles. */
export function availabilityText(w: Schedule & Pick<Worker, "availableToday">, now: Date): string {
  if (!w.accepting) return "Not taking bookings";
  if (isReachableNow(w, now) && w.availableToday) return "Free today";
  const open = nextOpening(w, now);
  if (isReachableNow(w, now) && !w.availableToday) {
    const nf = nextFreeDay(dayChips({ ...w, availableToday: false }, now));
    return nf ? `Next free ${nf.label}` : "Busy for now";
  }
  if (!open) return "Busy for now";
  const sameDay = open.toDateString() === now.toDateString();
  const t = open.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return sameDay
    ? `Back at ${t}`
    : `Back ${open.toLocaleDateString("en-IN", { weekday: "short" })} ${t}`;
}

// ---------- urgent ("Abhi chahiye") rules, always in India time ----------
/** Day: 5 AM to 10 PM. Night (emergency only): 10 PM to 1 AM. Closed: 1 AM to 5 AM. */
export const URGENT_DAY_START = 5, URGENT_NIGHT_START = 22, URGENT_NIGHT_END = 1;
const IST_MINS = 330;
/** Only these trades take night requests (power and water emergencies). */
export const NIGHT_TRADES: string[] = ["electrician", "plumber"];
export const NIGHT_MIN_JOBS = 10, NIGHT_MIN_RATING = 4;

export function urgentPhase(now: Date): "day" | "night" | "closed" {
  const hour = new Date(now.getTime() + IST_MINS * 60_000).getUTCHours();
  if (hour >= URGENT_NIGHT_START || hour < URGENT_NIGHT_END) return "night";
  return hour >= URGENT_DAY_START ? "day" : "closed";
}

type UrgentWorker = Schedule & { verified: boolean; acceptsUrgent: boolean; availableToday: boolean; acceptsNight?: boolean | undefined; trade: string; jobsDone: number; rating: number; noShows?: number | undefined };

/** True when the worker's own working time includes this India-time moment, also past midnight. */
function shiftCovers(w: Schedule, ist: Date): boolean {
  const { start } = parseHours(w.hours);
  const last = /[–-]\s*(\d{1,2})\s*(AM|PM)/i.exec(w.hours);
  let end = last ? (Number(last[1]) % 12) + (last[2]!.toUpperCase() === "PM" ? 12 : 0) : 24;
  if (end <= start) end += 24;
  let hour = ist.getHours() + ist.getMinutes() / 60;
  let day = ist;
  // After midnight the worker is still on the shift that began yesterday.
  if (hour < URGENT_NIGHT_END) { hour += 24; day = new Date(ist.getTime() - 86_400_000); }
  // "Any time" has no clock range, so it covers the night too.
  return worksOn(w, day) && (!last || (hour >= start && hour < end));
}

/** Why this worker cannot get an urgent request at this moment, or null. */
export function urgentBlock(w: UrgentWorker, now: Date): "off" | "closed" | "night" | "busy" | "urgent-off" | "off-duty" | null {
  if (!w.accepting) return "off";
  const phase = urgentPhase(now);
  if (phase === "closed") return "closed";
  if (w.busyUntil && new Date(w.busyUntil).getTime() > now.getTime()) return "busy";
  // A Date whose local fields read as India time, whatever zone this machine is in.
  const ist = new Date(now.getTime() + (IST_MINS + now.getTimezoneOffset()) * 60_000);
  // Night: day hours do not apply, but every trust check below must pass.
  if (phase === "night") {
    const trusted = w.verified && w.jobsDone >= NIGHT_MIN_JOBS && w.rating >= NIGHT_MIN_RATING && !w.noShows;
    return trusted && w.acceptsNight && NIGHT_TRADES.includes(w.trade) && !w.busyDates.includes(isoDate(ist)) ? null : "night";
  }
  if (!w.acceptsUrgent && !w.availableToday) return "urgent-off";
  // "Free today" left on no longer reaches a worker outside their working hours.
  return isReachableNow({ ...w, busyUntil: "" }, ist) ? null : "off-duty";
}
