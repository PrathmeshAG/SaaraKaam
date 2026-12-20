// The life of one booking after it is accepted: visit and quote, work, proof, customer check, dispute.
// The same fields sit on a customer's booking and on the worker's copy of the request, so both sides read one story.
// Pure helpers only.

export type FlowEvent = { at: string; label: string };
export type JobKind = "fixed" | "visit";
export type QuoteStatus = "" | "Sent" | "Accepted" | "Declined";
export type IssueStatus = "" | "Open" | "Resolved" | "Refunded";

export type Flow = {
  /** "fixed": the price is agreed up front. "visit": the worker comes, sees the work, then sends a price. */
  kind: JobKind;
  /** Booked as "Abhi chahiye": short reply window, worker must be on duty. */
  urgent: boolean;
  /** What the customer said the job is, for example "Bed or wardrobe". */
  sizeLabel: string;
  acceptedAt: string;
  quoteAmount: number;
  quoteDays: number;
  quoteNote: string;
  quoteAt: string;
  quoteStatus: QuoteStatus;
  startedAt: string;
  doneAt: string;
  confirmedAt: string;
  /** If the customer says nothing by this time the work counts as accepted. */
  confirmBy: string;
  /** Small compressed photos (data URLs). */
  proofBefore: string[];
  proofAfter: string[];
  /** Total price of the job, set by the quote or the worker at the end. */
  finalAmount: number;
  /** What the worker says the customer has already paid them directly. */
  receivedAmount: number;
  daysTaken: number;
  workerNote: string;
  issueReason: string;
  /** "worker" when the worker reached the address and nobody was there. Missing means the customer reported it. */
  issueBy?: "customer" | "worker" | undefined;
  /** "taken" when the customer asked three workers and another worker answered first. */
  closedReason?: "taken" | "no-show" | "group-cancelled" | "worker-cancelled" | undefined;
  /** The fraud check, for the team only. */
  risk?:
    | {
        score: number;
        level: "low" | "medium" | "high";
        reasons: string[];
        cleared?: boolean | undefined;
      }
    | undefined;
  issueAt: string;
  issueStatus: IssueStatus;
  /** Platform commission on the final amount and what is released to the worker from the advance. */
  commission: number;
  released: number;
  /** Commission the worker still owes SaaraKaam when the advance did not cover it. */
  owed: number;
  /** Four digits the customer shows when the worker arrives. The worker types it in to release the visit charge. */
  visitCode: string;
  /** When the worker entered the code. Empty until the visit has happened. */
  visitedAt: string;
  /** Last time the customer can pay after the worker accepted. */
  payBy: string;
  /** The customer's written feedback with the star rating. */
  feedback: string;
  /** When the worker said "I have left for your place". Empty until then. */
  leftAt: string;
  /** The visit happened but the customer did not hire the worker. The visit charge went to the worker. */
  metOnly: boolean;
  /** When the server should send the "visit in one hour" reminder. Empty when none is due. */
  remindAt: string;
  /** Bookings sent together to up to three workers share a group id. The first to accept wins. */
  groupId: string;
  events: FlowEvent[];
};

export const emptyFlow = (over: Partial<Flow> = {}): Flow => ({
  kind: "fixed",
  urgent: false,
  sizeLabel: "",
  acceptedAt: "",
  quoteAmount: 0,
  quoteDays: 0,
  quoteNote: "",
  quoteAt: "",
  quoteStatus: "",
  startedAt: "",
  doneAt: "",
  confirmedAt: "",
  confirmBy: "",
  proofBefore: [],
  proofAfter: [],
  finalAmount: 0,
  receivedAmount: 0,
  daysTaken: 0,
  workerNote: "",
  issueReason: "",
  issueAt: "",
  issueStatus: "",
  commission: 0,
  released: 0,
  owed: 0,
  visitCode: "",
  visitedAt: "",
  payBy: "",
  feedback: "",
  leftAt: "",
  metOnly: false,
  remindAt: "",
  groupId: "",
  events: [],
  ...over,
});

export const MAX_EVENTS = 40;
export const addEvent = <T extends { events: FlowEvent[] }>(
  flow: T,
  at: string,
  label: string,
): T => ({
  ...flow,
  events: [...flow.events, { at, label }].slice(-MAX_EVENTS),
});

const DAY = 86_400_000;
/** Whole days between two ISO times, at least 1 (work done the same day counts as 1 day). */
export const daysBetween = (fromIso: string, toIso: string) => {
  const a = Date.parse(fromIso);
  const b = Date.parse(toIso);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 1;
  return Math.max(1, Math.ceil((b - a) / DAY));
};
export const plusHours = (iso: string, hours: number) =>
  new Date(Date.parse(iso) + hours * 3_600_000).toISOString();

/** Who gets what when a job is finished and confirmed. The customer pays the balance to the worker directly. */
export function settle(finalAmount: number, advance: number, commissionPct: number) {
  const final = Math.max(0, Math.round(finalAmount));
  const commission = Math.round((final * Math.max(0, commissionPct)) / 100);
  return {
    commission,
    /** Released by SaaraKaam to the worker from the advance after commission. */
    released: Math.max(0, advance - commission),
    /** Commission the worker still owes when the advance did not cover it. */
    owed: Math.max(0, commission - advance),
    /** Paid by the customer straight to the worker. */
    balance: Math.max(0, final - advance),
  };
}

export const QUOTE_LIMITS = { min: 100, max: 1_000_000, maxDays: 365 } as const;
export function quoteProblem(amount: number, days: number): string | null {
  if (!Number.isFinite(amount) || amount < QUOTE_LIMITS.min)
    return `The price must be at least ₹${QUOTE_LIMITS.min}.`;
  if (amount > QUOTE_LIMITS.max)
    return "That price is too high for one job. Please check the number.";
  if (!Number.isInteger(days) || days < 1 || days > QUOTE_LIMITS.maxDays)
    return "Days needed must be between 1 and 365.";
  return null;
}
export const MAX_PROOF_PHOTOS = 4;
