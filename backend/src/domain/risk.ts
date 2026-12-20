import { sizesOf } from "../shared/workers.js";

/**
 * A fraud check on a new booking. It never decides alone: a high score only holds the worker's visit charge until a
 * person on the team has looked, and a medium score alerts the team. Every reason is written in plain words,
 * so staff see why. Weights add up, capped at 100.
 */
export type Risk = { score: number; level: "low" | "medium" | "high"; reasons: string[]; cleared?: boolean | undefined };

export type RiskInput = {
  estimate: number;
  kind: "fixed" | "visit";
  trade: string;
  now: string;
  /** The customer's account, and the number they gave for this booking. */
  customerCreatedAt: string;
  customerPhone: string;
  /** The customer's own recent bookings (newest first). */
  recent: { createdAt: string; status: string }[];
  /** How many OTHER accounts used this same number for a booking in the last 30 days. */
  otherAccountsOnPhone: number;
  /** Numbers the worker is reachable on. A customer who is the worker is self-dealing. */
  workerPhones: string[];
};

const MIN = 60_000;
export const RISK_MEDIUM = 35;
export const RISK_HIGH = 70;

/** What a job of this kind usually costs: the lowest and highest "usual price" among the trade's non-visit job sizes. */
export function usualBand(trade: string): { low: number; high: number } | null {
  const sizes = sizesOf(trade).filter((s) => !s.visit && s.to > 0);
  if (sizes.length === 0) return null;
  return { low: Math.min(...sizes.map((s) => s.from)), high: Math.max(...sizes.map((s) => s.to)) };
}

export function assessRisk(i: RiskInput): Risk {
  const reasons: string[] = [];
  let score = 0;
  const add = (n: number, why: string) => {
    score += n;
    reasons.push(why);
  };
  const now = Date.parse(i.now);

  // 1. Price far from what this kind of job usually costs (only for jobs priced up front).
  // A booking with no price (₹0) means the worker has not set one and will quote after inspecting, so there is nothing to judge.
  if (i.kind === "fixed" && i.estimate > 0) {
    const band = usualBand(i.trade);
    if (band) {
      if (i.estimate < band.low * 0.4)
        add(30, `Unusually cheap: ₹${i.estimate} for a job that usually costs ₹${band.low} to ₹${band.high}.`);
      else if (i.estimate > band.high * 2)
        add(30, `Unusually expensive: ₹${i.estimate} for a job that usually costs ₹${band.low} to ₹${band.high}.`);
    }
    if (i.estimate > 100_000) add(20, `Very large amount: ₹${i.estimate}.`);
  }

  // 2. A brand-new account with a big amount.
  const ageMin = (now - Date.parse(i.customerCreatedAt)) / MIN;
  if (ageMin < 24 * 60 && i.estimate >= 20_000) add(25, "A new account (under a day old) with a large booking.");

  // 3. Bursts of bookings.
  const within = (mins: number) => i.recent.filter((b) => now - Date.parse(b.createdAt) < mins * MIN).length;
  if (within(60) >= 6) add(30, `${within(60)} bookings in the last hour.`);
  else if (within(10) >= 3) add(20, `${within(10)} bookings in the last 10 minutes.`);

  // 4. Many requests left unpaid, or many cancelled.
  const unpaid = i.recent.filter((b) => b.status === "Awaiting payment" || (b.status === "Expired" && now - Date.parse(b.createdAt) < 86_400_000)).length;
  if (unpaid >= 4) add(15, `${unpaid} bookings left unpaid.`);
  const cancelled = i.recent.filter((b) => b.status === "Cancelled" && now - Date.parse(b.createdAt) < 7 * 86_400_000).length;
  if (cancelled >= 3) add(15, `${cancelled} bookings cancelled this week.`);

  // 5. The same phone number on several accounts.
  if (i.otherAccountsOnPhone >= 3) add(35, `This number is used by ${i.otherAccountsOnPhone + 1} different accounts.`);
  else if (i.otherAccountsOnPhone >= 1) add(20, "This number is also used by another account.");

  // 6. The customer is the worker (refund and wallet cycling).
  if (i.workerPhones.includes(i.customerPhone)) add(70, "The customer's number is the worker's own number.");

  score = Math.min(100, score);
  return { score, level: score >= RISK_HIGH ? "high" : score >= RISK_MEDIUM ? "medium" : "low", reasons };
}
