// Seed records for the admin prototype. All people and numbers are invented.
import { type JobExtras, type JobType, categories, jobs, seededRandom } from "./sabkaam.js";
import {
  DEFAULT_FIRST_LISTING_OFF_PCT,
  DEFAULT_JOB_PLANS,
  DEFAULT_PRICING,
  type JobPlan,
} from "./payments.js";
import type { ZoneRule } from "./zones.js";

export type UserRole = "Job seeker" | "Employer" | "Service provider" | "Business";
export type UserStatus = "Active" | "Pending" | "Suspended";
export type AdminUser = {
  id: string;
  name: string;
  role: UserRole;
  city: string;
  joined: string;
  status: UserStatus;
  verified: boolean;
  listings: number;
  note: string;
};

export const YOU_ID = "u-you";

export const seedUsers: AdminUser[] = [
  {
    id: YOU_ID,
    name: "Ananya Rao",
    role: "Job seeker",
    city: "Nagpur",
    joined: "2026-10-01",
    status: "Active",
    verified: false,
    listings: 0,
    note: "This is the demo account you are using in the app.",
  },
  {
    id: "u-ravi-kumar",
    name: "Ravi Kumar",
    role: "Service provider",
    city: "Nagpur",
    joined: "2026-03-14",
    status: "Active",
    verified: true,
    listings: 1,
    note: "Electrician. Consistently high ratings.",
  },
  {
    id: "u-meena-bai",
    name: "Meena Tai Cleaning Crew",
    role: "Service provider",
    city: "Nagpur",
    joined: "2026-02-02",
    status: "Active",
    verified: true,
    listings: 1,
    note: "Cleaning team of four.",
  },
  {
    id: "u-suresh-nikose",
    name: "Suresh Nikose",
    role: "Service provider",
    city: "Nagpur",
    joined: "2026-05-22",
    status: "Active",
    verified: true,
    listings: 1,
    note: "Plumber. ID checked.",
  },
  {
    id: "u-orange",
    name: "Orange City Fresh Mart",
    role: "Business",
    city: "Nagpur",
    joined: "2026-01-19",
    status: "Active",
    verified: true,
    listings: 1,
    note: "Retail, three open roles.",
  },
  {
    id: "u-sunday",
    name: "Shubh Mangal Events",
    role: "Employer",
    city: "Nagpur",
    joined: "2026-06-30",
    status: "Active",
    verified: false,
    listings: 1,
    note: "Event organiser.",
  },
  {
    id: "u-dev",
    name: "Devraj Singh",
    role: "Job seeker",
    city: "Hyderabad",
    joined: "2026-09-11",
    status: "Pending",
    verified: false,
    listings: 0,
    note: "Phone check not completed.",
  },
  {
    id: "u-farah",
    name: "Farah Sheikh",
    role: "Job seeker",
    city: "Pune",
    joined: "2026-08-03",
    status: "Active",
    verified: true,
    listings: 0,
    note: "",
  },
  {
    id: "u-quickhire",
    name: "QuickHire Agents",
    role: "Employer",
    city: "Nagpur",
    joined: "2026-10-12",
    status: "Active",
    verified: false,
    listings: 2,
    note: "Two listings flagged by readers.",
  },
  {
    id: "u-nikhil",
    name: "Nikhil Bhat",
    role: "Service provider",
    city: "Nagpur",
    joined: "2026-07-07",
    status: "Suspended",
    verified: false,
    listings: 0,
    note: "Suspended after repeated no-shows.",
  },
];

export type ListingKind = "Job" | "Service" | "Work post";
export type ListingStatus =
  "Pending review" | "Live" | "Flagged" | "Rejected" | "Removed" | "Closed";
/** Extra fields kept on a job a business posted through the paid job-post flow. */
export type PostedJob = JobExtras & {
  jobType: JobType;
  salary: string;
  planId: string;
  /** ISO time the paid listing ends. Empty until it is paid. */
  expiresAt: string;
  paymentId: string;
};
export type ListingRecord = {
  id: string;
  kind: ListingKind;
  title: string;
  owner: string;
  ownerId: string;
  city: string;
  category: string;
  price: string;
  createdAt: string;
  status: ListingStatus;
  reason: string;
  source: "seed" | "user";
  /** Extra fields for work posts the demo user publishes. */
  people?: number;
  when?: string;
  budget?: string;
  skills?: string[];
  workKind?: string;
  description?: string;
  /** Present for jobs posted through the business job-post flow. */
  job?: PostedJob;
  /** The employer's business ID has been checked by staff. */
  employerVerified?: boolean | undefined;
  /** Active paid job promotion: 1 = Pro, 2 = Premium. */
  promotionTier?: number | undefined;
  promotionUntil?: string | undefined;
  /** How many applications this job has received. Used for the plan's limit. */
  applicantCount?: number | undefined;
  /** Neighbourhood of the shop, so other people see where the job is. */
  locality?: string;
};

const iso = (daysAgo: number) => new Date(Date.UTC(2026, 9, 21) - daysAgo * 86400000).toISOString();

export const seedListings = (): ListingRecord[] => [
  ...jobs.map((job, index): ListingRecord => ({
    id: job.id,
    kind: "Job",
    title: job.title,
    owner: job.employer,
    ownerId: job.employer.startsWith("Orange City")
      ? "u-orange"
      : job.employer.startsWith("Shubh Mangal")
        ? "u-sunday"
        : `u-emp-${index}`,
    city: job.location.split(", ").pop() ?? "Nagpur",
    category: job.category,
    price: job.salary,
    createdAt: iso(index + 1),
    status: "Live",
    reason: "",
    source: "seed",
  })),
  {
    id: "x-delivery-100",
    kind: "Work post",
    title: "Need 5 delivery riders urgently, ₹100 / day",
    owner: "QuickHire Agents",
    ownerId: "u-quickhire",
    city: "Nagpur",
    category: "Delivery",
    price: "₹100 / day",
    createdAt: iso(1),
    status: "Flagged",
    reason: "Pay looks far below the local range; two readers reported it.",
    source: "seed",
  },
  {
    id: "x-deposit",
    kind: "Work post",
    title: "Data entry from home, pay a ₹2,000 joining deposit",
    owner: "QuickHire Agents",
    ownerId: "u-quickhire",
    city: "Nagpur",
    category: "Professional services",
    price: "₹25,000 / mo",
    createdAt: iso(0),
    status: "Flagged",
    reason: "Asks workers for money before starting.",
    source: "seed",
  },
  {
    id: "x-pet-care",
    kind: "Service",
    title: "Pet sitting while you travel",
    owner: "Farah Sheikh",
    ownerId: "u-farah",
    city: "Pune",
    category: "Home services",
    price: "from ₹600",
    createdAt: iso(1),
    status: "Pending review",
    reason: "",
    source: "seed",
  },
  {
    id: "x-garden",
    kind: "Work post",
    title: "Balcony herb garden setup",
    owner: "Devraj Singh",
    ownerId: "u-dev",
    city: "Hyderabad",
    category: "Home services",
    price: "₹1,500",
    createdAt: iso(0),
    status: "Pending review",
    reason: "",
    source: "seed",
  },
  {
    id: "x-catering",
    kind: "Job",
    title: "Catering helper for weddings",
    owner: "Shubh Mangal Events",
    ownerId: "u-sunday",
    city: "Nagpur",
    category: "Events",
    price: "₹800 / day",
    createdAt: iso(2),
    status: "Pending review",
    reason: "",
    source: "seed",
  },
  {
    id: "x-old-tutor",
    kind: "Service",
    title: "Evening tuition, all subjects",
    owner: "Nikhil Bhat",
    ownerId: "u-nikhil",
    city: "Nagpur",
    category: "Education",
    price: "from ₹300",
    createdAt: iso(20),
    status: "Removed",
    reason: "Provider account suspended.",
    source: "seed",
  },
];

export type CategoryEntry = {
  id: string;
  name: string;
  enabled: boolean;
  source: "core" | "community";
};
export const seedCategories = (): CategoryEntry[] =>
  categories.map((name) => ({
    id: `cat-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    name,
    enabled: true,
    source: "core" as const,
  }));

export type SuggestionStatus = "Pending" | "Approved" | "Merged" | "Rejected";
export type CategorySuggestion = {
  id: string;
  name: string;
  parent: string;
  requestedBy: string;
  from: string;
  status: SuggestionStatus;
  mergedInto: string;
  createdAt: string;
};
export const seedSuggestions = (): CategorySuggestion[] => [
  {
    id: "sug-garden",
    name: "Indoor garden setup",
    parent: "Home services",
    requestedBy: "Devraj Singh",
    from: "Balcony herb garden setup",
    status: "Pending",
    mergedInto: "",
    createdAt: iso(0),
  },
  {
    id: "sug-pet",
    name: "Pet care",
    parent: "Home services",
    requestedBy: "Farah Sheikh",
    from: "Pet sitting while you travel",
    status: "Pending",
    mergedInto: "",
    createdAt: iso(1),
  },
  {
    id: "sug-tuition",
    name: "Tuition at home",
    parent: "Education",
    requestedBy: "Kavya Iyer",
    from: "Home tutor, maths",
    status: "Pending",
    mergedInto: "",
    createdAt: iso(3),
  },
];

export type ReportStatus = "Open" | "Investigating" | "Resolved" | "Dismissed";
export type ReportSeverity = "Low" | "Medium" | "High";
export type Report = {
  id: string;
  targetType: "Listing" | "User" | "Message" | "Booking" | "Worker";
  targetId: string;
  targetName: string;
  reason: string;
  details: string;
  reporter: string;
  severity: ReportSeverity;
  status: ReportStatus;
  createdAt: string;
  resolution: string;
  notes: string[];
};
export const seedReports = (): Report[] => [
  {
    id: "rep-1",
    targetType: "Listing",
    targetId: "x-deposit",
    targetName: "Data entry from home, pay a ₹2,000 joining deposit",
    reason: "Asks for money upfront",
    details: "They asked me to pay before sharing any work.",
    reporter: "Farah Sheikh",
    severity: "High",
    status: "Open",
    createdAt: iso(0),
    resolution: "",
    notes: [],
  },
  {
    id: "rep-2",
    targetType: "Listing",
    targetId: "x-delivery-100",
    targetName: "Need 5 delivery riders urgently, ₹100 / day",
    reason: "Pay is misleading",
    details: "The pay is far too low for a full day.",
    reporter: "Devraj Singh",
    severity: "Medium",
    status: "Investigating",
    createdAt: iso(1),
    resolution: "",
    notes: ["Asked the employer to confirm the pay."],
  },
  {
    id: "rep-3",
    targetType: "User",
    targetId: "u-nikhil",
    targetName: "Nikhil Bhat",
    reason: "Did not turn up",
    details: "Booked a tutor, nobody came.",
    reporter: "Meena Tai Cleaning Crew",
    severity: "Medium",
    status: "Resolved",
    createdAt: iso(21),
    resolution: "Account suspended.",
    notes: ["Third no-show in a month."],
  },
  {
    id: "rep-4",
    targetType: "Message",
    targetId: "conv-ravi",
    targetName: "Message thread with a provider",
    reason: "Asked to pay outside the app",
    details: "Wanted a cash advance before visiting.",
    reporter: "Ananya Rao",
    severity: "Low",
    status: "Open",
    createdAt: iso(2),
    resolution: "",
    notes: [],
  },
];

export type BookingStatus =
  | "Awaiting payment"
  | "Requested"
  | "Confirmed"
  | "Quote sent"
  | "In progress"
  | "Awaiting confirmation"
  | "Completed"
  | "Disputed"
  | "Cancelled"
  | "Declined"
  | "Expired";
export type PlatformBooking = {
  id: string;
  customer: string;
  service: string;
  provider: string;
  date: string;
  time: string;
  total: number;
  status: BookingStatus;
  createdAt: string;
  mine: boolean;
  /** Money and steps, filled for real bookings. Seed rows leave them out. */
  fee?: number;
  advance?: number;
  released?: number;
  commission?: number;
  customerId?: string;
  workerId?: string;
  events?: { at: string; label: string }[];
};
export const seedPlatformBookings = (): PlatformBooking[] => [
  {
    id: "bk-1001",
    customer: "Farah Sheikh",
    service: "Home cleaning",
    provider: "Meena Tai Cleaning Crew",
    date: "Tomorrow",
    time: "10:00 AM",
    total: 1260,
    status: "Confirmed",
    createdAt: iso(0),
    mine: false,
  },
  {
    id: "bk-1002",
    customer: "Devraj Singh",
    service: "Plumber",
    provider: "Suresh Nikose",
    date: "Today",
    time: "6:30 PM",
    total: 112,
    status: "Requested",
    createdAt: iso(0),
    mine: false,
  },
  {
    id: "bk-1003",
    customer: "Isha Verma",
    service: "AC & appliance repair",
    provider: "Irfan Khan",
    date: "Saturday",
    time: "1:00 PM",
    total: 480,
    status: "Completed",
    createdAt: iso(4),
    mine: false,
  },
  {
    id: "bk-1004",
    customer: "Rohan Das",
    service: "Packers & movers",
    provider: "Raju Shifting Crew",
    date: "Sunday",
    time: "9:00 AM",
    total: 1890,
    status: "Cancelled",
    createdAt: iso(5),
    mine: false,
  },
  {
    id: "bk-1005",
    customer: "Neha Joshi",
    service: "Electrician",
    provider: "Ravi Kumar",
    date: "Yesterday",
    time: "4:00 PM",
    total: 115,
    status: "Completed",
    createdAt: iso(6),
    mine: false,
  },
  {
    id: "bk-1006",
    customer: "Karan Malhotra",
    service: "Photographer",
    provider: "Aditya Joshi",
    date: "Next Saturday",
    time: "9:00 AM",
    total: 1500,
    status: "Confirmed",
    createdAt: iso(2),
    mine: false,
  },
  {
    id: "bk-1007",
    customer: "Sana Qureshi",
    service: "Plumber",
    provider: "Pramod Chute",
    date: "Today",
    time: "11:00 AM",
    total: 110,
    status: "Expired",
    createdAt: iso(0),
    mine: false,
  },
];

export type ContactVisibility = "after-booking" | "always";
export type AdminSettings = {
  /** Old percentage fee. Not used by the visit-charge model; kept so older saves still load. */
  platformFeePct: number;
  /** What the customer pays SaaraKaam per booking, in rupees including GST. Covers payment gateway, server, marketing and tax. */
  platformCharge: number;
  /** The list price shown struck through next to the launch price. Display only. */
  platformChargeMrp: number;
  /** Price of a lead pack a worker buys, and how many customers it covers. */
  leadPackPrice: number;
  leadPackMrp: number;
  leadPackCredits: number;
  /** Customers a new worker gets free when the profile goes live. */
  freeLeads: number;
  /** A worker with fewer finished jobs than this does the first visits free (customer pays only the platform charge). */
  newWorkerVisits: number;
  /** Minutes the customer has to pay after a worker accepts. */
  payWindowMins: number;
  /** Cancelling at least this many hours before the visit returns the visit charge. */
  freeCancelHours: number;
  /** Share of the estimate collected online as a booking advance. */
  advancePct: number;
  minAdvance: number;
  /** Commission kept from the worker's earnings. */
  commissionPct: number;
  /** Worker phone / SMS / WhatsApp are shown only once a booking is confirmed (protects the platform fee). */
  contactVisibility: ContactVisibility;
  /** Minutes a worker has to accept before the booking expires and the customer is refunded. Ten at most. */
  workerResponseMins: number;
  /** Minutes a worker has to answer a planned (not urgent) booking. Ten at most. */
  scheduledResponseMins: number;
  /** Hours the customer has to confirm finished work before it counts as accepted. */
  confirmHours: number;
  /** Price of a month of worker Pro, before GST. */
  proPrice: number;
  proMrp: number;
  /** Price of a 7-day "top spot" (Pro for one week), before GST. */
  proWeekPrice: number;
  proWeekMrp: number;
  /** Credit a new user gets for a friend's referral code, and a referrer gets per first booking. */
  referralCredit: number;
  requireListingReview: boolean;
  /** When on, a job from a business without approved ID proof waits for staff. When off, jobs go live straight away. */
  requireBusinessVerification: boolean;
  requireWorkerReview: boolean;
  allowCategorySuggestions: boolean;
  autoFlagKeywords: string;
  supportEmail: string;
  supportPhone: string;
  bannerEnabled: boolean;
  bannerText: string;
  jobPlans: JobPlan[];
  /** Launch offer: discount on a business's first job post, in %. 0 turns it off. */
  firstListingOffPct: number;
  /** Company details shown in the legal pages and footer. */
  companyName: string;
  companyAddress: string;
  gstin: string;
  jurisdiction: string;
  grievanceName: string;
  grievanceEmail: string;
  grievancePhone: string;
  /** Smallest amount a worker can take out of the wallet, in rupees. */
  minWithdrawal: number;
  /** What a withdrawal costs the worker (bank / UPI transfer), in rupees before GST. */
  payoutFee: number;
  /** GST charged on that fee, in %. */
  payoutGstPct: number;
  /**
   * Withdrawals up to this many rupees are sent to the worker's UPI by themselves (through RazorpayX), when the worker has been
   * paid on that same UPI ID before. A new UPI ID, a bigger amount, or RazorpayX being off means staff look at it first. 0 = always staff.
   */
  autoPayoutMax: number;
  /** Where each service is on or off. See zones.ts. */
  zones: ZoneRule[];
  /** What applies where no zone rule matches. True: open everywhere until staff pause a place. */
  openByDefault: boolean;
};
export const defaultAdminSettings = (): AdminSettings => ({
  platformFeePct: DEFAULT_PRICING.platformFeePct,
  platformCharge: 59,
  platformChargeMrp: 99,
  leadPackPrice: 99,
  leadPackMrp: 149,
  leadPackCredits: 5,
  freeLeads: 1,
  newWorkerVisits: 3,
  payWindowMins: 10,
  freeCancelHours: 2,
  advancePct: DEFAULT_PRICING.advancePct,
  minAdvance: DEFAULT_PRICING.minAdvance,
  // The visit-charge model takes no commission on the job price. The price is settled directly.
  commissionPct: 0,
  contactVisibility: "after-booking",
  workerResponseMins: 10,
  scheduledResponseMins: 10,
  confirmHours: 3,
  proPrice: 199,
  proMrp: 299,
  proWeekPrice: 99,
  proWeekMrp: 149,
  referralCredit: 100,
  requireListingReview: false,
  requireBusinessVerification: true,
  requireWorkerReview: true,
  allowCategorySuggestions: true,
  autoFlagKeywords: "deposit, advance fee, registration fee, security money",
  supportEmail: "help@saarakaam.example",
  supportPhone: "",
  bannerEnabled: false,
  bannerText: "Scheduled maintenance tonight at 11 PM.",
  jobPlans: DEFAULT_JOB_PLANS.map((p) => ({ ...p, features: [...p.features] })),
  firstListingOffPct: DEFAULT_FIRST_LISTING_OFF_PCT,
  companyName: "[Company legal name]",
  companyAddress: "[Registered office address]",
  gstin: "[GSTIN]",
  jurisdiction: "Nagpur, Maharashtra",
  grievanceName: "[Grievance Officer name]",
  grievanceEmail: "grievance@saarakaam.example",
  grievancePhone: "[Phone]",
  minWithdrawal: 300,
  payoutFee: 10,
  autoPayoutMax: 2000,
  payoutGstPct: 18,
  zones: [],
  openByDefault: true,
});

export type AuditEntry = { id: string; at: string; actor: string; action: string };

/** Deterministic 90-day activity series used by the analytics screen. */
export function buildSeries(days = 90) {
  const rand = seededRandom(2026);
  const start = Date.UTC(2026, 9, 21) - (days - 1) * 86400000;
  return Array.from({ length: days }, (_, index) => {
    const growth = 1 + index / days;
    const weekend = [0, 6].includes(new Date(start + index * 86400000).getUTCDay()) ? 1.25 : 1;
    const signups = Math.round((14 + rand() * 10) * growth);
    const bookings = Math.round((9 + rand() * 8) * growth * weekend);
    const listings = Math.round((5 + rand() * 6) * growth);
    return {
      date: new Date(start + index * 86400000).toISOString().slice(0, 10),
      signups,
      bookings,
      listings,
      gmv: Math.round(bookings * (900 + rand() * 500)),
    };
  });
}
