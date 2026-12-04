// Money rules and payment helpers for the Razorpay-style checkout. Pure functions only.
// Nothing here talks to a payment gateway: the checkout screen simulates one, and `lib/gateway.ts`
// documents the single place to plug the real Razorpay Checkout in later.

export const GST_ENABLED = false;
export const GST_RATE = 0.18;
const establishedPriceUplift = (amount: number) => Math.round(amount * GST_RATE);
export const gstOn = (amount: number) => GST_ENABLED ? establishedPriceUplift(amount) : 0;
/**
 * Keeps the established customer charge while GST is disabled. The historical uplift is
 * retained only as part of the published price basis; it is not recorded or displayed as tax.
 * Turning GST_ENABLED on restores the previous base + GST breakdown exactly.
 */
export function withGst(base: number) {
  const uplift = establishedPriceUplift(base);
  const gst = GST_ENABLED ? uplift : 0;
  const total = base + uplift;
  return { base: GST_ENABLED ? base : total, gst, total };
}

// ---------- Booking quote ----------
export type PricingSettings = {
  /** Platform fee charged to the customer, as a % of the estimate. */
  platformFeePct: number;
  /** Share of the estimate collected online as a booking advance. */
  advancePct: number;
  /** The advance is never lower than this (so a ₹250 visit still locks the worker). */
  minAdvance: number;
  /** Commission kept from the worker's earnings, as a %. */
  commissionPct: number;
};
export const DEFAULT_PRICING: PricingSettings = {
  platformFeePct: 5,
  advancePct: 20,
  minAdvance: 99,
  commissionPct: 10,
};

export type BookingQuote = {
  estimate: number;
  advance: number;
  fee: number;
  /** Charged online now. */
  payNow: number;
  /** Paid to the worker after the work (cash or UPI). */
  balance: number;
  /** What the worker keeps from the estimate after commission. */
  workerPayout: number;
};
export function bookingQuote(
  estimate: number,
  pricing: PricingSettings = DEFAULT_PRICING,
): BookingQuote {
  const safe = Math.max(0, Math.round(estimate));
  const advance = Math.min(
    safe,
    Math.max(pricing.minAdvance, Math.round((safe * pricing.advancePct) / 100)),
  );
  const fee =
    pricing.platformFeePct > 0
      ? Math.max(10, Math.round((safe * pricing.platformFeePct) / 100))
      : 0;
  return {
    estimate: safe,
    advance,
    fee,
    payNow: advance + fee,
    balance: safe - advance,
    workerPayout: Math.round(safe * (1 - pricing.commissionPct / 100)),
  };
}

/** What the customer pays after a worker accepts: the visit charge (held until the visit) plus the platform charge. */
export function visitQuote(visitCharge: number, platformCharge: number, credit = 0) {
  const visit = Math.max(0, Math.round(visitCharge));
  const fee = Math.max(0, Math.round(platformCharge));
  const credited = Math.min(Math.max(0, credit), fee);
  return { advance: visit, fee, credit: credited, payNow: visit + fee - credited };
}

/** Platform-charge allocation. Gateway processing costs are unchanged when tax collection is off. */
export function platformChargeBreakdown(charge: number, gatewayPct = 2) {
  const gross = Math.max(0, charge);
  const gst = GST_ENABLED ? Math.round((gross * GST_RATE) / (1 + GST_RATE)) : 0;
  const gateway = Math.round(gross * (gatewayPct / 100) * (1 + GST_RATE));
  return { gross, gst, gateway, left: Math.max(0, gross - gst - gateway) };
}

// ---------- Job listing plans ----------
export type JobPlan = {
  id: string;
  name: string;
  /** Internal price basis used to preserve the established customer-facing total. */
  price: number;
  /** List price shown struck through next to the launch price. Display only. */
  mrp?: number | undefined;
  days: number;
  /** How many job posts the plan covers. */
  posts: number;
  /** Most applications one job can receive. Keeps storage and review work in check. */
  applicantsPerJob?: number | undefined;
  tagline: string;
  features: string[];
  highlight: boolean;
};
/**
 * Starting prices for a new local market: low enough for a single shop owner to say yes without
 * asking anyone, high enough that fake and spam posts stop. Editable by admin.
 */
export const DEFAULT_JOB_PLANS: JobPlan[] = [
  {
    id: "basic",
    name: "Basic",
    price: 423, // Established customer-facing total: Rs 499 a month
    days: 30,
    posts: 2,
    applicantsPerJob: 40,
    tagline: "For one shop with a small need.",
    features: [
      "2 job posts for 30 days",
      "Up to 40 applications on each job",
      "“Verified business” tag once your ID is checked",
      "Interview invite with your shop's map pin",
    ],
    highlight: false,
  },
  {
    id: "pro",
    name: "Pro",
    price: 847, // Established customer-facing total: Rs 999 a month
    days: 30,
    posts: 5,
    applicantsPerJob: 100,
    tagline: "For shops hiring a small team.",
    features: [
      "5 job posts for 30 days",
      "Up to 100 applications on each job",
      "“Hiring now” tag and top of your area for 7 days",
      "“Verified business” tag once your ID is checked",
      "WhatsApp alert to matching candidates nearby",
    ],
    highlight: true,
  },
  {
    id: "premium",
    name: "Premium",
    price: 1694, // Established customer-facing total: Rs 1999 a month
    days: 30,
    posts: 12,
    applicantsPerJob: 250,
    tagline: "For busy shops and several roles.",
    features: [
      "12 job posts for 30 days",
      "Up to 250 applications on each job",
      "“Urgent hiring” tag and top of your area for 30 days",
      "“Verified business” tag once your ID is checked",
      "Priority help from the SaaraKaam team",
    ],
    highlight: false,
  },
];

// ---------- Worker plans (customers, not time) ----------
export type WorkerPlanId = "mistri" | "karigar" | "ustaad";
export type WorkerPlan = {
  id: WorkerPlanId;
  name: string;
  /** Customers the plan brings. Its perks last until these are used. */
  customers: number;
  tagline: string;
  features: string[];
  highlight: boolean;
};
/** Published customer prices: Mistri Rs 129, Karigar Rs 199, Ustaad Rs 499. */
export const WORKER_PLANS: WorkerPlan[] = [
  {
    id: "mistri",
    name: "Mistri",
    customers: 3,
    tagline: "Start getting bookings.",
    features: ["3 customers", "5 work photos on your profile", "No commission on your work price"],
    highlight: false,
  },
  {
    id: "karigar",
    name: "Karigar",
    customers: 5,
    tagline: "Show your full work and get noticed.",
    features: [
      "5 customers",
      "Instagram and Facebook on your profile",
      "10 work photos",
      "Karigar badge",
      "Priority support when you send a request from the Support page",
    ],
    highlight: true,
  },
  {
    id: "ustaad",
    name: "Ustaad",
    customers: 10,
    tagline: "Be seen first. Get booked first.",
    features: [
      "10 customers",
      "Premium Ustaad tag, with priority placement at the top of the list",
      "Priority for booking requests",
      "Instagram and Facebook, 10 work photos",
      "Priority support: we reply within the target time when you send a request from the Support page",
      "Perks last until your 10 customers are done",
    ],
    highlight: false,
  },
];
export const workerPlanById = (id: string): WorkerPlan | undefined => WORKER_PLANS.find((p) => p.id === id);
/** Customer-facing worker-plan prices; these are the exact rupee amounts charged. */
export type WorkerPlanPricingEntry = {
  actualPrice: number;
  offerPrice: number | null;
  offerActive: boolean;
  offerEndsAt?: string | null;
};
export type WorkerPlanPricingConfig = Record<WorkerPlanId, WorkerPlanPricingEntry>;
export const DEFAULT_WORKER_PLAN_PRICING: WorkerPlanPricingConfig = {
  mistri: { actualPrice: 129, offerPrice: null, offerActive: false, offerEndsAt: null },
  karigar: { actualPrice: 199, offerPrice: null, offerActive: false, offerEndsAt: null },
  ustaad: { actualPrice: 499, offerPrice: null, offerActive: false, offerEndsAt: null },
};
/** Compatibility split for stored payment records. Existing records retain their saved values. */
export function gstIncludedBreakdown(total: number) {
  if (!GST_ENABLED) return { base: total, gst: 0, total };
  const gst = Math.round((total * GST_RATE / (1 + GST_RATE)) * 100) / 100;
  return { base: Math.round((total - gst) * 100) / 100, gst, total };
}

export const DEFAULT_FIRST_LISTING_OFF_PCT = 50;

export type JobPostCredits = {
  planId: string;
  total: number;
  remaining: number;
  purchasedAt: string;
  expiresAt: string;
  orderId: string;
};
export const jobPostCreditsId = (userId: string) => `job-post-credits_${userId}`;

/** Quote for a plan: the historical price uplift preserves the established customer total. */
export function planQuote(plan: JobPlan, firstListing: boolean, offPct: number) {
  // The launch offer applies to the first individual post in a bundle, not the whole package.
  const discount = firstListing
    ? Math.round(((plan.price / Math.max(1, plan.posts)) * Math.min(100, Math.max(0, offPct))) / 100)
    : 0;
  const net = plan.price - discount;
  return { price: plan.price, discount, ...withGst(net) };
}

// ---------- Payment records ----------
export type PaymentMethod = "UPI" | "Card" | "Netbanking" | "Wallet";
export type PaymentKind = "booking" | "job-listing" | "worker-pro" | "lead-pack" | "worker-plan" | "refund";
export type PaymentStatus = "Paid" | "Failed" | "Refunded" | "Refund pending";
export type Payment = {
  id: string;
  kind: PaymentKind;
  /** Booking id or listing id this payment belongs to. */
  ref: string;
  label: string;
  /** Total charged (positive) or refunded (positive, kind "refund"). */
  amount: number;
  /** Original charged amount on new GST-disabled records; absent on older records. */
  baseAmount?: number;
  /** Legacy GST amount retained only for historical-record compatibility. */
  gst?: number;
  method: PaymentMethod | "";
  status: PaymentStatus;
  at: string;
  /** Razorpay-style identifiers, so reconciliation works the same when the real gateway is live. */
  orderId: string;
  paymentId: string;
  note: string;
};

const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export function randomId(prefix: string, length = 14, rand: () => number = Math.random) {
  let out = "";
  for (let i = 0; i < length; i += 1)
    out += ID_ALPHABET[Math.floor(rand() * ID_ALPHABET.length)] ?? "x";
  return `${prefix}_${out}`;
}
export const makeOrderId = () => randomId("order");
export const makePaymentId = () => randomId("pay");

// ---------- Input validation (UPI, cards) ----------
export const UPI_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,255}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
export const isValidUpiId = (value: string) => UPI_ID.test(value.trim());

export const cardDigits = (value: string) => value.replace(/\D/g, "").slice(0, 19);
export const formatCardNumber = (value: string) =>
  cardDigits(value)
    .replace(/(.{4})/g, "$1 ")
    .trim();
export function luhnValid(number: string): boolean {
  const digits = cardDigits(number);
  if (digits.length < 12) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}
export type CardBrand = "Visa" | "Mastercard" | "RuPay" | "Amex" | "Card";
export function cardBrand(number: string): CardBrand {
  const d = cardDigits(number);
  if (/^3[47]/.test(d)) return "Amex";
  if (/^4/.test(d)) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(d)) return "Mastercard";
  if (/^(60|65|81|82|508)/.test(d)) return "RuPay";
  return "Card";
}
export const formatExpiry = (value: string) => {
  const d = value.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};
export function validExpiry(value: string, now = new Date()): boolean {
  const m = /^(\d{2})\/(\d{2})$/.exec(value);
  if (!m) return false;
  const month = Number(m[1]);
  const year = 2000 + Number(m[2]);
  if (month < 1 || month > 12) return false;
  // A card is valid through the last day of its expiry month.
  return new Date(year, month, 0, 23, 59, 59).getTime() >= now.getTime();
}
export const validCvv = (value: string, brand: CardBrand) =>
  new RegExp(`^\\d{${brand === "Amex" ? 4 : 3}}$`).test(value);

export const BANKS = [
  "State Bank of India",
  "HDFC Bank",
  "ICICI Bank",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Bank of Maharashtra",
  "Punjab National Bank",
  "Bank of Baroda",
] as const;
export const WALLETS = ["Paytm", "PhonePe", "Amazon Pay", "Mobikwik"] as const;
export const UPI_APPS = ["Google Pay", "PhonePe", "Paytm", "BHIM"] as const;

/** Razorpay's documented test values, reused so the same numbers work when the real gateway is plugged in. */
export const TEST_HINTS = {
  upiSuccess: "success@razorpay",
  upiFail: "failure@razorpay",
  cardSuccess: "4111 1111 1111 1111",
  cardFail: "4000 0000 0000 0002",
} as const;
export const isTestFailure = (method: PaymentMethod, value: string) =>
  method === "UPI"
    ? value.trim().toLowerCase() === TEST_HINTS.upiFail
    : method === "Card"
      ? cardDigits(value) === cardDigits(TEST_HINTS.cardFail)
      : false;
