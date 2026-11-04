// Rule-based fraud scoring. Pure: give it facts about one person, get a score and the reasons.
// Each rule adds points; the total decides: under 40 is fine, 40-69 is flagged for staff, 70+ is blocked until staff clear it.
// The same shape (facts in, score out) lets a trained model replace or add to these rules later.

export type FraudFacts = {
  now: number;
  /** The person's recent bookings as a customer, newest first. */
  bookings: { status: string; createdAt: string; workerId: string; metOnly: boolean }[];
  /** How many accounts use the same phone number (including this one). */
  accountsOnPhone: number;
  /** Chat messages blocked for sharing contact details in the last day. */
  leakStrikes: number;
};
export type FraudResult = { score: number; level: "ok" | "medium" | "high"; reasons: string[] };

export const FRAUD_MEDIUM = 40;
export const FRAUD_HIGH = 70;

export function scoreFraud(f: FraudFacts): FraudResult {
  let score = 0;
  const reasons: string[] = [];
  const add = (points: number, why: string) => {
    score += points;
    reasons.push(`${why} (+${points})`);
  };
  const hourAgo = f.now - 3_600_000;
  const lastHour = f.bookings.filter((b) => Date.parse(b.createdAt) > hourAgo).length;
  if (lastHour >= 6) add(40, `${lastHour} bookings in the last hour`);
  else if (lastHour >= 4) add(20, `${lastHour} bookings in the last hour`);
  const recent = f.bookings.slice(0, 10);
  const churn = recent.filter((b) => b.status === "Cancelled" || b.status === "Expired").length;
  if (recent.length >= 5 && churn >= 5) add(30, `${churn} of the last ${recent.length} bookings cancelled or expired`);
  const metByWorker = new Map<string, number>();
  for (const b of f.bookings) if (b.metOnly) metByWorker.set(b.workerId, (metByWorker.get(b.workerId) ?? 0) + 1);
  const worst = Math.max(0, ...metByWorker.values());
  if (worst >= 3) add(50, `rejected after the visit ${worst} times with the same worker`);
  if (f.accountsOnPhone >= 3) add(40, `${f.accountsOnPhone} accounts share one phone number`);
  else if (f.accountsOnPhone === 2) add(10, "phone number also used by another account");
  if (f.leakStrikes >= 3) add(20, `${f.leakStrikes} blocked attempts to share contact details`);
  const level = score >= FRAUD_HIGH ? "high" : score >= FRAUD_MEDIUM ? "medium" : "ok";
  return { score, level, reasons };
}
