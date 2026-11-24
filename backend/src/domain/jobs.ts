// Rules for job posts, work posts and applications. Pure: no database in here.
import { cleanText, containsPhoneNumber } from "../shared/contact.js";
import type { AdminSettings, ListingStatus } from "../shared/admin-data.js";
import { type JobPlan, planQuote } from "../shared/payments.js";

export type JobType = "Full-time" | "Part-time" | "Temporary";
export type PostedJob = {
  address: string;
  mapsUrl: string;
  hrName: string;
  hrPhone: string;
  shift: string;
  vacancies: number;
  perks: string[];
  experience: string;
  interviewDays: string;
  interviewTime: string;
  bring: string[];
  jobType: JobType;
  salary: string;
  planId: string;
  expiresAt: string;
  paymentId: string;
};
export type ListingDoc = {
  /** The employer's business ID was checked by staff. Shown as a "Verified business" tag. */
  employerVerified?: boolean | undefined;
  /** Applications received so far, checked against the plan's limit. */
  applicantCount?: number | undefined;
  /** Paid local promotion, active only until this timestamp. 1 = Pro, 2 = Premium. */
  promotionTier?: number | undefined;
  promotionUntil?: string | undefined;
  id: string;
  kind: "Job" | "Work post";
  title: string;
  /** Name shown as the poster. */
  owner: string;
  ownerId: string;
  city: string;
  locality: string;
  category: string;
  price: string;
  createdAt: string;
  updatedAt: string;
  status: ListingStatus;
  reason: string;
  source: "user";
  people: number;
  when: string;
  budget: string;
  skills: string[];
  workKind: string;
  description: string;
  job?: PostedJob;
  /** Empty for work posts and unpaid listings; watched by the sweep. */
  expiresAt: string;
  /** Idempotency marker for a declined employer post compensation. */
  rejectionCompensationAt?: string;
  rejectionCompensation?: "credit-restored" | "credit-already-available" | "refund-pending" | "refund-complete" | "no-payment-record";
};

export type ApplicationStatus =
  | "Application sent" | "Under review" | "Shortlisted" | "Interview scheduled" | "Hired" | "Not selected" | "Withdrawn";
export const APPLICATION_FLOW: ApplicationStatus[] = [
  "Application sent", "Under review", "Shortlisted", "Interview scheduled", "Hired",
];
export type InterviewDoc = {
  date: string; time: string; address: string; mapsUrl: string; hrName: string; hrPhone: string;
  bring: string[]; message: string; response: "Pending" | "Confirmed" | "Cannot attend";
};
export type ApplicationDoc = {
  id: string;
  applicantId: string;
  applicantName: string;
  jobId: string;
  /** The poster. Empty for the built-in sample jobs, which have no real employer. */
  ownerId: string;
  title: string;
  employer: string;
  at: string;
  updatedAt: string;
  status: ApplicationStatus;
  note: string;
  phone: string;
  availability: string;
  expectedPay: string;
  decision: "" | "Shortlisted" | "Declined";
  interview?: InterviewDoc;
  /** A copy of the applicant's basic resume at the time they applied. */
  resume?: import("../shared/resume.js").Resume;
  /** Name of the uploaded resume file the employer can download. */
  resumeFileName?: string;
};
export type BusinessDoc = {
  id: string; name: string; category: string; city: string; locality: string; about: string;
  address: string; mapsUrl: string; hrName: string; hrPhone: string; hours: string; photos: string[];
  /** True only after the business identity is manually checked by staff. */
  verified?: boolean;
};

export const keywordHit = (text: string, keywords: string): string | null =>
  keywords.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean).find((w) => text.toLowerCase().includes(w)) ?? null;

export const statusForNewPost = (text: string, s: AdminSettings): { status: ListingStatus; reason: string } => {
  const hit = keywordHit(text, s.autoFlagKeywords);
  if (hit) return { status: "Flagged", reason: `Matched a safety keyword: “${hit}”.` };
  // Job posts by businesses go live straight away. Only flagged words hold a post (handled above).
  void s;
  return { status: "Live", reason: "" };
};

/** The price for a paid job post, worked out here and never taken from the app. */
export function jobPostQuote(planId: string, s: AdminSettings, firstListing: boolean) {
  const plan: JobPlan | undefined = s.jobPlans.find((p) => p.id === planId);
  if (!plan) return null;
  return { plan, quote: planQuote(plan, firstListing, s.firstListingOffPct) };
}

/** What anyone may see of a job: the shop address and HR number wait for an interview invite. */
export function publicListing(l: ListingDoc): ListingDoc {
  const { rejectionCompensationAt: _compensatedAt, rejectionCompensation: _compensation, ...safe } = l;
  if (!l.job) return safe as ListingDoc;
  return { ...safe, job: { ...l.job, address: "", mapsUrl: "", hrName: "", hrPhone: "" } };
}


/** Most applications a job may receive: set by the plan it was posted under (40 when unknown, such as a free first post). */
export const jobApplicantCap = (s: AdminSettings, l: ListingDoc): number =>
  s.jobPlans.find((p) => p.id === l.job?.planId)?.applicantsPerJob ?? 40;

/** Job posts have stricter employer-safety checks than ordinary work requests. */
export const statusForNewJob = (text: string, s: AdminSettings, businessVerified: boolean): { status: ListingStatus; reason: string } => {
  const base = statusForNewPost(text, s);
  if (base.status === "Flagged") return base;
  const value = text.toLowerCase();
  const asksForMoney = /\b(?:registration|application|interview|joining|security|training|placement|processing|document|uniform)\s+(?:fee|deposit|charge|payment)\b/i.test(value)
    || /\bpay\s+(?:to|for)\s+(?:apply|register|interview|get|secure)\b/i.test(value)
    || /\b(?:deposit|fee)\s+(?:is\s+)?(?:required|mandatory|compulsory)\b/i.test(value);
  if (asksForMoney) return { status: "Flagged", reason: "Job posts must never ask candidates for fees, deposits, training charges or payments." };
  if (/\b(?:male|female|boys|girls)\s+only\b|\bonly\s+(?:male|female|boys|girls)\b/i.test(value))
    return { status: "Flagged", reason: "The role includes a potentially discriminatory eligibility condition and needs staff review." };
  if (s.requireListingReview) return { status: "Pending review", reason: "Waiting for moderation review." };
  if (s.requireBusinessVerification && !businessVerified) return { status: "Pending review", reason: "Business identity verification is pending before this job can go live." };
  return { status: "Live", reason: "" };
};

export const nextStatus = (s: ApplicationStatus): ApplicationStatus => {
  const i = APPLICATION_FLOW.indexOf(s);
  return i < 0 || i === APPLICATION_FLOW.length - 1 ? s : (APPLICATION_FLOW[i + 1] as ApplicationStatus);
};

export function cleanInterview(i: { [K in keyof InterviewDoc]?: InterviewDoc[K] | undefined }, today: string): InterviewDoc | string {
  const date = String(i.date ?? "");
  const time = String(i.time ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return "Choose today or a future date.";
  if (!/^\d{2}:\d{2}$/.test(time)) return "Choose a time.";
  const hrPhone = String(i.hrPhone ?? "").replace(/\D/g, "").slice(-10);
  if (!/^[6-9]\d{9}$/.test(hrPhone)) return "Add a 10-digit HR number first.";
  if (String(i.address ?? "").trim().length < 5) return "Add the shop address first.";
  const message = cleanText(String(i.message ?? ""), 200);
  if (containsPhoneNumber(message)) return "Do not write phone numbers in the message.";
  return {
    date, time,
    address: cleanText(String(i.address), 200),
    mapsUrl: String(i.mapsUrl ?? "").slice(0, 300),
    hrName: cleanText(String(i.hrName ?? ""), 60),
    hrPhone,
    bring: (i.bring ?? []).map((b) => cleanText(String(b), 40)).slice(0, 8),
    message,
    response: "Pending",
  };
}
