// Pure state model for the SaaraKaam demo. The reducer has no side effects, so every
// cross-screen rule (moderation, notifications, bookings, suspension) is unit-testable.
import { apiEnabled } from "./api";
import { type AdminData, applyAdminCore } from "@/lib/admin-sync";
import { applyAdminModules, applyLoaded, applyModules } from "@/lib/modules";
import { toBooking, toWorkRequest, type ServerSnapshot } from "@/lib/server-sync";
import {
  type AdminSettings,
  type AdminUser,
  type AuditEntry,
  type BookingStatus,
  type CategoryEntry,
  type CategorySuggestion,
  type ListingRecord,
  type ListingStatus,
  type PlatformBooking,
  type PostedJob,
  type Report,
  type ReportSeverity,
  type ReportStatus,
  type UserRole,
  type UserStatus,
  YOU_ID,
  defaultAdminSettings,
  seedCategories,
  seedListings,
  seedPlatformBookings,
  seedReports,
  seedSuggestions,
  seedUsers,
} from "./admin-data";
import {
  type Application,
  type ApplicationDetails,
  type ApplicationStatus,
  type Interview,
  type Job,
  categories as seedCategoryNames,
  createApplication,
  jobTypeForKind,
  jobs,
  nextApplicationStatus,
} from "./sabkaam";
import { DEFAULT_CITY, DEFAULT_AREA } from "./geo";
import { idLast4 } from "./govid";
import { containsPhoneNumber, cleanText, findContactLeak } from "./contact";
import {
  type Flow,
  type JobKind,
  MAX_PROOF_PHOTOS,
  addEvent,
  daysBetween,
  emptyFlow,
  plusHours,
  quoteProblem,
} from "./flow";
import {
  appointmentDate,
  isReachableNow,
  isoDate,
  parseIsoDate,
  replyPlan,
  BOOKING_DAYS,
  addDays,
  timeProblem,
  worksOn, urgentBlock } from "./schedule";
import {
  type JobPostCredits,
  type Payment,
  type PaymentMethod,
  type PricingSettings,
  visitQuote,
  planQuote,
} from "./payments";
import { WORKER_PLANS, workerPlanById } from "./payments";
import { planAfterCredits, planTier } from "./workers";
import {
  type Worker,
  type WorkerStatus,
  type WorkRequest,
  type TradeKey,
  SAMPLE_CUSTOMERS,
  adjustedRating,
  isPro,
  seedWorkers,
  serveability,
  tradeOf,
  visitCharge,
  visitFor,
  isFreeVisit,
  workerDistanceKm,
  WEEKDAY_OPTIONS,
  isValidHours,
} from "./workers";

export type Profile = {
  name: string;
  email: string;
  phone: string;
  city: string;
  locality: string;
  /** Live location, set only when the person chose "Use my live location". Never sent to other people. */
  lat?: number | undefined;
  lng?: number | undefined;
  /** The person has told us where they are (live or typed). Until then we ask once. */
  placeSet?: boolean;
  role: string;
  about: string;
  skills: string[];
};
export type Business = {
  name: string;
  category: string;
  city: string;
  locality: string;
  about: string;
  /** Where candidates should turn up. Prefills every job post. */
  address: string;
  mapsUrl: string;
  hrName: string;
  hrPhone: string;
  /** Opening hours shown on the shop page, for example "10 AM – 9 PM". */
  hours: string;
  /** Small compressed shop photos (data URLs). */
  photos: string[];
  /** False until the person has created their business profile. Posting jobs needs it. */
  ready: boolean;
};
export const emptyBusiness = (): Business => ({
  name: "",
  category: "Retail jobs",
  city: DEFAULT_CITY,
  locality: DEFAULT_AREA,
  about: "",
  address: "",
  mapsUrl: "",
  hrName: "",
  hrPhone: "",
  hours: "",
  photos: [],
  ready: false,
});
export type ShopReview = {
  id: string;
  shopId: string;
  name: string;
  rating: number;
  text: string;
  at: string;
};
export type Referral = {
  /** Credit that offsets the platform fee on bookings. */
  credit: number;
  /** A friend's code this person used, once. */
  appliedCode: string;
  invited: { name: string; at: string }[];
};
export type Ticket = {
  id: string;
  subject: string;
  message: string;
  at: string;
  status: "Received" | "Answered";
  /** The team's reply, once there is one. */
  answer?: string;
  answeredAt?: string;
  priority?: "Standard" | "Priority" | "Urgent";
  /** Plan tier captured when the support request was created; absent on legacy tickets. */
  supportPlan?: "ustaad" | "karigar" | "mistri" | "free";
  /** User-facing label derived by the server for this person's own support request. */
  supportLabel?: "Special support" | "Priority support" | "Priority help";
  /** Who wrote it. Only the team's view has this. */
  sender?: { id: string; name: string; email: string; phone: string; city: string; status: string; kind: string };
};
export type AdminRole = "owner" | "admin" | "reviewer";
export type AdminAccount = {
  email: string;
  name: string;
  role: AdminRole;
  active: boolean;
  addedBy: string;
  lastLoginAt: string;
};
/** Is real money switched on, and what Razorpay last said. Only the team sees this. */
export type AdminGateway = {
  mode: "demo" | "razorpay";
  keys: "none" | "live" | "test" | "unknown";
  webhook: boolean;
  payouts: boolean;
  lastOrderAt: string;
  lastError: string;
  lastErrorAt: string;
  lastWebhookAt: string;
  lastPaymentAt: string;
};

export type AdminUsage = {
  day: string;
  reads: number;
  writes: number;
  limits: { reads: number; writes: number };
  percent: number;
  /** False on the test store, where nothing is counted. */
  counted: boolean;
};
export type IdType = "Aadhaar" | "PAN" | "Voter ID" | "Driving licence" | "Passport";
/** The government ID a new worker gives when registering: which ID, its last 4 characters, and the name on it. */
export type GovIdInput =
  | { idType: "Aadhaar"; idNumber: string; nameOnId: string; maskedImage: string; maskConfirmed: true; liveSelfie: string; selfieConsent: true }
  | { idType: Exclude<IdType, "Aadhaar">; idNumber: string; nameOnId: string; image: string; liveSelfie: string; selfieConsent: true };
export type WorkerVerification = {
  idType: IdType;
  idLast4: string;
  nameOnId: string;
  status: "Submitted" | "Approved" | "Rejected";
  note: string;
  submittedAt: string;
  decidedAt: string;
  /** Name of the staff member who approved or rejected. */
  decidedBy?: string;
};
export type VerificationRow = Omit<WorkerVerification, "idLast4" | "nameOnId"> & {
  /** The worker's account id. */
  id: string;
  workerId: string;
  workerName: string;
  /** Sensitive: only present in the demo; the server sends them after staff open the check. */
  idLast4?: string;
  nameOnId?: string;
  phone?: string;
  openedBy?: string;
};
export type ApplicantDecision = "Shortlisted" | "Declined";
export type UserSettings = {
  language: "English" | "हिन्दी" | "मराठी";
  notificationsOn: boolean;
  profileVisible: boolean;
};
export type Booking = {
  id: string;
  /** The worker this booking is with. */
  workerId: string;
  trade: TradeKey;
  /** Trade label, e.g. "Plumber". */
  service: string;
  /** Worker name. */
  provider: string;
  /** Day of the work as YYYY-MM-DD (older saves may hold words like "Tomorrow"). */
  date: string;
  /** A slot like "10:00 AM", or "ASAP" for an urgent job. */
  time: string;
  /** What the customer expects the whole job to cost. */
  servicePrice: number;
  /** Platform fee, charged now. */
  fee: number;
  /** Booking advance, charged now and adjusted in the final bill. */
  advance: number;
  /** Charged online now (advance + fee). */
  total: number;
  /** Paid to the worker after the work. */
  balance: number;
  status: BookingStatus;
  createdAt: string;
  /** Payment id once paid. */
  txn: string;
  orderId: string;
  rating: number;
  problem: string;
  note: string;
  city: string;
  area: string;
  /** Where the worker should come. */
  address: string;
  addressLabel?: "home" | "office" | "other";
  addressLabelNote?: string;
  /** Google Maps link to the pinned spot. */
  mapsUrl: string;
  /** The exact spot the customer pinned on the map (the worker sees it after payment). */
  lat?: number;
  lng?: number;
  /** Set when the booking is for someone else: who the worker meets there, and their number. */
  contactName?: string;
  contactPhone?: string;
  outstation: boolean;
  outstationMinimumAccepted?: boolean;
  outstationMinimumOrder?: number;
  /** When an unanswered request expires and is refunded. */
  expiresAt: string;
  method: PaymentMethod | "";
  /** Referral credit used against the platform fee. */
  creditUsed: number;
} & Flow;
export type Message = { id: string; text: string; at: string; own: boolean };
export type Conversation = {
  id: string;
  /** The other person's server account, when this chat is with a real person. Sample chats have none. */
  withUserId?: string;
  /** True once the two people have a paid booking; until then only ready-made messages are allowed. */
  open?: boolean;
  /** "job" for an employer and a job seeker: free chat, no worker suggestions. */
  kind?: "job" | "booking";
  name: string;
  role: string;
  topic: string;
  unread: number;
  messages: Message[];
};
export type AppNotification = {
  id: string;
  kind: "job" | "booking" | "message" | "system" | "admin" | "worker" | "payment";
  title: string;
  text: string;
  at: string;
  read: boolean;
  to: string;
};

/** What the checkout hands back after a successful payment. */
export type PaymentInput = {
  amount: number;
  gst: number;
  method: PaymentMethod;
  orderId: string;
  paymentId: string;
  /** Razorpay's signature for this payment. Only the server checks it. */
  signature?: string;
};

export type AdminBusiness = {
  id: string;
  name: string;
  category: string;
  city: string;
  locality: string;
  about: string;
  hrName: string;
  hrPhone: string;
  address: string;
};

export type AppState = {
  signedIn: boolean;
  profile: Profile;
  settings: UserSettings;
  savedJobs: string[];
  applications: Application[];
  listings: ListingRecord[];
  bookings: Booking[];
  conversations: Conversation[];
  notifications: AppNotification[];
  reports: Report[];
  users: AdminUser[];
  categories: CategoryEntry[];
  suggestions: CategorySuggestion[];
  platformBookings: PlatformBooking[];
  adminSettings: AdminSettings;
  audit: AuditEntry[];
  business: Business;
  applicantDecisions: Record<string, ApplicantDecision>;
  /** Interview invitations the business has sent to its (sample) applicants. */
  interviewInvites: Record<string, Interview>;
  tickets: Ticket[];
  lastBookingId: string | null;
  workers: Worker[];
  /** Requests people have made to the signed-in user's own worker profile. */
  workRequests: WorkRequest[];
  payments: Payment[];
  /** Which side of SaaraKaam the person is looking at. One account can do both. */
  mode: "user" | "worker";
  referral: Referral;
  shopReviews: ShopReview[];
  /** True while the admin screens show real server data instead of the sample data. */
  adminLive: boolean;
  /** Every worker, for the admin queue (state.workers is the public list). */
  adminWorkers: Worker[];
  adminDisputes: Booking[];
  /** Bookings the fraud check flagged and nobody has cleared yet. */
  adminFlagged: Booking[];
  adminPayments: Payment[];
  /** True once the server has sent this person's data. */
  serverLive: boolean;
  /** Remaining paid job-post credits supplied by the server. */
  jobPostCredits: JobPostCredits | null;
  /** Server-confirmed whether the account has already claimed its one free job post. */
  freeFirstPostUsed: boolean;
  /** Real applicants to the signed-in person's own jobs, by job id. */
  jobApplicants: Record<string, JobApplicant[]>;
  /** This person's own account id on the server ("" in demo mode). Chat ids are built from it. */
  serverUserId: string;
  /** Every support request, for the admin screens. */
  adminTickets: Ticket[];
  /** Every business profile, for staff only. */
  adminBusinesses: AdminBusiness[];
  adminTeam: AdminAccount[];
  adminUsage: AdminUsage | null;
  adminGateway: AdminGateway | null;
  adminVerifications: VerificationRow[];
  /** This worker's own ID check, if they asked for one. */
  verification: WorkerVerification | null;
  /** Server-only extras (wallet, resume, legal pages, deletions). Filled from /sync and /admin/data. */
  extras: Record<string, unknown>;
};

export type JobApplicant = {
  id: string;
  /** The applicant's server account, so the employer can message them. */
  userId?: string;
  name: string;
  headline: string;
  experience: string;
  skills: string[];
  /** The basic resume the applicant attached. */
  resume?: import("./resume").Resume;
};

const NOW = "2026-10-21T08:30:00.000Z";
const ago = (minutes: number) => new Date(Date.parse(NOW) - minutes * 60000).toISOString();

/**
 * With a backend (VITE_API_URL set) there is no invented data: workers, jobs, messages and alerts all come from the
 * server and a visitor who is not signed in sees none of the private ones. Without a backend this is the demo workspace.
 */
export const initialState = (): AppState => {
  const demo = !apiEnabled;
  return {
    signedIn: false,
    profile: {
      name: demo ? "Ananya Rao" : "",
      email: "",
      phone: "",
      city: DEFAULT_CITY,
      locality: DEFAULT_AREA,
      role: "Looking for work",
      about: "",
      skills: [],
    },
    settings: { language: "English", notificationsOn: true, profileVisible: true },
    savedJobs: [],
    applications: [],
    listings: demo ? seedListings() : [],
    bookings: [],
    conversations: demo
      ? [
          {
            id: "conv-ravi",
            name: "Ravi Kumar",
            role: "Electrician · Nagpur",
            topic: "Electrician",
            unread: 0,
            messages: [
              {
                id: "m1",
                text: "Hello! Is the 4 PM slot still available?",
                at: ago(135),
                own: true,
              },
              {
                id: "m2",
                text: "Yes, I can keep that time open for you.",
                at: ago(133),
                own: false,
              },
            ],
          },
        ]
      : [],
    notifications: demo
      ? [
          {
            id: "n1",
            kind: "job",
            title: "A new opportunity is nearby",
            text: "Store associate at Orange City Fresh Mart",
            at: ago(120),
            read: false,
            to: "/jobs/store-associate",
          },
          {
            id: "n2",
            kind: "booking",
            title: "A worker is free today",
            text: "Ravi Kumar · Electrician · available today",
            at: ago(180),
            read: false,
            to: "/workers/ravi-kumar",
          },
          {
            id: "n3",
            kind: "system",
            title: "People are hiring this week",
            text: "New opportunities near Dharampeth",
            at: ago(1500),
            read: true,
            to: "/jobs",
          },
        ]
      : [],
    reports: demo ? seedReports() : [],
    users: demo ? seedUsers : [],
    categories: seedCategories(),
    suggestions: demo ? seedSuggestions() : [],
    platformBookings: demo ? seedPlatformBookings() : [],
    adminSettings: defaultAdminSettings(),
    audit: demo
      ? [
          {
            id: "a0",
            at: ago(300),
            actor: "System",
            action: "Demo workspace created with sample records",
          },
        ]
      : [],
    business: emptyBusiness(),
    applicantDecisions: {},
    interviewInvites: {},
    tickets: [],
    lastBookingId: null,
    workers: demo ? seedWorkers() : [],
    workRequests: [],
    payments: [],
    mode: "user",
    referral: { credit: 0, appliedCode: "", invited: [] },
    shopReviews: [],
    adminLive: false,
    adminWorkers: [],
    adminDisputes: [],
    adminFlagged: [],
    adminPayments: [],
    serverLive: false,
    jobPostCredits: null,
    freeFirstPostUsed: false,
    serverUserId: "",
    adminTickets: [],
    adminBusinesses: [],
    adminTeam: [],
    adminUsage: null,
    adminGateway: null,
    adminVerifications: [],
    verification: null,
    extras: {},
    jobApplicants: {},
  };
};

export type Action =
  | { type: "reset" }
  | { type: "serverSync"; snapshot: ServerSnapshot }
  | { type: "serverWorkers"; workers: Worker[] }
  | { type: "serverAdmin"; data: AdminData }
  | { type: "serverLoad"; name: string; data: unknown }
  | { type: "serverSettings"; settings: AdminSettings }
  | { type: "serverSignOut" }
  | { type: "hydrate"; data: Partial<AppState> }
  | { type: "signIn"; email?: string; name?: string }
  | { type: "signOut" }
  | { type: "updateProfile"; patch: Partial<Profile> }
  | { type: "updateSettings"; patch: Partial<UserSettings> }
  | { type: "toggleSaved"; id: string }
  | {
      type: "apply";
      job: Pick<Job, "id" | "title" | "employer">;
      note: string;
      id: string;
      at: string;
      details?: ApplicationDetails;
    }
  | { type: "withdrawApplication"; id: string }
  | { type: "advanceApplication"; id: string; at: string; interview?: Interview }
  | { type: "respondInterview"; id: string; response: Interview["response"] }
  | { type: "inviteApplicant"; key: string; name: string; interview: Interview; at: string }
  | {
      type: "publishListing";
      id: string;
      at: string;
      title: string;
      workKind: string;
      people: number;
      when: string;
      location: string;
      budget: string;
      skills: string[];
      category: string;
      description: string;
      suggestion: { name: string; parent: string } | null;
    }
  | { type: "closeListing"; id: string }
  | {
      type: "publishJob";
      id: string;
      at: string;
      title: string;
      category: string;
      description: string;
      skills: string[];
      city: string;
      area: string;
      job: PostedJob;
      /** null when the listing is free (100% launch discount). */
      payment: PaymentInput | null;
    }
  | { type: "saveWorker"; worker: Worker; at: string; govId?: GovIdInput }
  | { type: "setWorkerAccepting"; id: string; accepting: boolean }
  | { type: "setMode"; mode: AppState["mode"] }
  | { type: "moderateWorker"; id: string; status: WorkerStatus; reason: string; at: string }
  | { type: "setWorkerVerified"; id: string; verified: boolean; at: string }
  | { type: "forgiveFailedJob"; id: string; count: number; note: string; at: string }
  | {
      type: "createBooking";
      id: string;
      at: string;
      workerId: string;
      city: string;
      area: string;
      address: string;
      mapsUrl: string;
      /** The exact pinned spot. Compulsory. */
      lat: number;
      lng: number;
      /** Booking for someone else: who the worker meets at this address. */
      forName?: string;
      forPhone?: string;
      addressLabel?: "home" | "office" | "other";
      addressLabelNote?: string;
      date: string;
      time: string;
      /** What the customer expects the whole job to cost, in rupees. For a "visit" job this is ignored. */
      estimate: number;
      kind: JobKind;
      urgent: boolean;
      sizeLabel: string;
      problem: string;
      note: string;
      /** Up to two more workers asked at the same time. The first to accept gets the job. */
      alsoWorkerIds?: string[];
      /** Enables the server-managed five-minute second wave for Pick Any. */
      pickAny?: boolean;
      /** The customer's own mobile number. The worker sees it only after the customer pays. */
      phone?: string;
      /** Explicitly confirms the outstation minimum order shown in the booking form. */
      outstationMinimumAccepted?: boolean;
      outstationMinimumOrder?: number;
    }
  | ({ type: "confirmPayment"; id: string; at: string } & Omit<PaymentInput, "amount" | "gst">)
  | {
      type: "paymentFailed";
      at: string;
      ref: string;
      label: string;
      amount: number;
      method: PaymentMethod;
      orderId: string;
      paymentId: string;
      note: string;
    }
  | { type: "workerRespondBooking"; id: string; response: "accept" | "decline"; at: string }
  | { type: "workerCancelBooking"; id: string; reason?: "sick" | "vehicle" | "wrong-booking" | "other"; at: string }
  | { type: "expireStale"; at: string }
  | { type: "receiveWorkRequest"; id: string; at: string; customerIndex: number }
  | { type: "respondRequest"; id: string; response: "accept" | "decline"; at: string }
  | { type: "customerPaid"; id: string; at: string }
  | { type: "verifyVisit"; id: string; code: string; at: string }
  | { type: "buyLeadPack"; at: string; payment: PaymentInput }
  | { type: "buyWorkerPlan"; at: string; planId: string; payment: PaymentInput }
  | {
      type: "workerQuote";
      id: string;
      at: string;
      amount: number;
      days: number;
      note: string;
    }
  | { type: "respondQuote"; id: string; at: string; accept: boolean }
  | { type: "startWork"; id: string; at: string; photos: string[] }
  | { type: "leftForVisit"; id: string; at: string }
  /** Worker reached the address and nobody was there. Handled by the server and the support team. */
  | { type: "reportNotHome"; id: string; at: string }
  | { type: "answerNotHome"; id: string; wasHome: boolean }
  /** The team checked a flagged booking and it is fine. Releases a held visit charge. */
  | { type: "clearRisk"; id: string; at: string }
  | { type: "rejectVisit"; id: string; at: string; reason?: string }
  | {
      type: "markDone";
      id: string;
      at: string;
      finalAmount: number;
      receivedAmount: number;
      note: string;
      photos: string[];
    }
  | { type: "confirmDone"; id: string; at: string; actor: "customer" | "auto" | "admin" }
  | { type: "raiseIssue"; id: string; at: string; reason: string }
  | {
      type: "resolveDispute";
      id: string;
      at: string;
      outcome: "refund" | "release" | "split";
      note: string;
      /** Only for "split": rupees back to the customer, and rupees of the visit charge to the worker. */
      refund?: number;
      worker?: number;
    }
  | {
      type: "setWorkerSchedule";
      id: string;
      patch: Partial<
        Pick<
          Worker,
          | "workingDays"
          | "hours"
          | "busyDates"
          | "busyUntil"
          | "availableToday"
          | "acceptsUrgent"
          | "acceptsNight"
          | "serviceAreas"
        >
      >;
    }
  | { type: "subscribePro"; at: string; payment: PaymentInput; days?: 7 | 30 }
  | { type: "applyReferralCode"; code: string; at: string }
  | { type: "demoReferralJoin"; name: string; at: string }
  | {
      type: "reviewShop";
      id: string;
      shopId: string;
      shopName: string;
      rating: number;
      text: string;
      at: string;
    }
  | {
      type: "setBookingStatus";
      id: string;
      status: BookingStatus;
      at: string;
      actor: "user" | "admin";
    }
  | { type: "rescheduleBooking"; id: string; date: string; time: string; at: string }
  | { type: "rateBooking"; id: string; rating: number; feedback?: string; at?: string }
  | {
      type: "startConversation";
      id: string;
      name: string;
      role: string;
      topic: string;
      withUserId?: string;
      kind?: "job" | "booking";
    }
  | { type: "sendMessage"; convId: string; id: string; text: string; at: string }
  | { type: "receiveMessage"; convId: string; id: string; text: string; at: string }
  | { type: "readConversation"; id: string }
  | { type: "readNotification"; id: string }
  | { type: "readAllNotifications" }
  | {
      type: "fileReport";
      id: string;
      at: string;
      targetType: Report["targetType"];
      targetId: string;
      targetName: string;
      reason: string;
      details: string;
      severity: ReportSeverity;
    }
  | {
      type: "updateReport";
      id: string;
      status: ReportStatus;
      resolution: string;
      note: string;
      at: string;
    }
  | { type: "setUserStatus"; id: string; status: UserStatus; at: string }
  | { type: "setUserVerified"; id: string; verified: boolean; at: string }
  | { type: "setUserRole"; id: string; role: UserRole; at: string }
  | { type: "moderateListing"; id: string; status: ListingStatus; reason: string; at: string }
  | { type: "setCategoryEnabled"; id: string; enabled: boolean; at: string }
  | { type: "renameCategory"; id: string; name: string; at: string }
  | { type: "addCategory"; id: string; name: string; at: string }
  | {
      type: "resolveSuggestion";
      id: string;
      decision: "approve" | "reject" | "merge";
      mergeInto: string;
      at: string;
    }
  | { type: "updateAdminSettings"; patch: Partial<AdminSettings>; at: string }
  | { type: "updateBusiness"; patch: Partial<Business> }
  | { type: "decideApplicant"; key: string; decision: ApplicantDecision | null }
  | { type: "submitTicket"; id: string; subject: string; message: string; at: string }
  | { type: "answerTicket"; id: string; answer: string; at: string }
  | { type: "submitVerification"; idType: IdType; idNumber: string; image: string; nameOnId: string; at: string }
  | {
      type: "decideVerification";
      id: string;
      decision: "approve" | "reject";
      note: string;
      at: string;
    }
  | { type: "addStaff"; email: string; name: string; role: AdminRole }
  | { type: "setStaffActive"; email: string; active: boolean };

let counter = 0;
export const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${(counter++).toString(36)}`;

function notify(
  state: AppState,
  kind: AppNotification["kind"],
  title: string,
  text: string,
  to: string,
  at: string,
): AppState {
  const item: AppNotification = {
    id: uid("n"),
    kind,
    title,
    text,
    at,
    read: !state.settings.notificationsOn,
    to,
  };
  return { ...state, notifications: [item, ...state.notifications].slice(0, 60) };
}
const audit = (state: AppState, action: string, at: string): AppState => ({
  ...state,
  audit: [{ id: uid("a"), at, actor: "Demo admin", action }, ...state.audit].slice(0, 80),
});

export const pricingOf = (settings: AdminSettings): PricingSettings => ({
  platformFeePct: settings.platformFeePct,
  advancePct: settings.advancePct,
  minAdvance: settings.minAdvance,
  commissionPct: settings.commissionPct,
});
const addMinutes = (iso: string, minutes: number) =>
  new Date(Date.parse(iso) + minutes * 60000).toISOString();
const paymentRecord = (
  p: Omit<Payment, "id" | "note"> & { note?: string },
  seq: number,
): Payment => ({ id: `pm-${p.paymentId.slice(-8)}-${seq}`, note: "", ...p });
/** A refund for part or all of a booking's online payment. */
function refundBooking(
  state: AppState,
  booking: Booking,
  amount: number,
  at: string,
  why: string,
): AppState {
  if (amount <= 0) return state;
  // A full refund also gives back the referral credit that was used on this booking.
  if (amount >= booking.total && booking.creditUsed > 0)
    state = {
      ...state,
      referral: { ...state.referral, credit: state.referral.credit + booking.creditUsed },
    };
  const record = paymentRecord(
    {
      kind: "refund",
      ref: booking.id,
      label: `Refund · ${booking.service} with ${booking.provider}`,
      amount,
      gst: 0,
      method: booking.method,
      status: "Refunded",
      at,
      orderId: booking.orderId,
      paymentId: `rfnd_${booking.txn.slice(-10) || booking.id.slice(-10)}`,
      note: why,
    },
    state.payments.length,
  );
  return notify(
    { ...state, payments: [record, ...state.payments] },
    "payment",
    `Refund of ₹${amount.toLocaleString("en-IN")} started`,
    `${why} It reaches your original payment method usually within 2 to 24 hours (some banks take up to 5 working days).`,
    "/payments",
    at,
  );
}

/** Why a booking cannot be made, in a sentence the customer can read, or null when it is fine. */
export function bookingProblem(
  state: AppState,
  input: { workerId: string; city: string; estimate: number; address: string; at?: string },
): string | null {
  const worker = state.workers.find((w) => w.id === input.workerId);
  if (!worker || worker.status !== "Live") return "This worker is not available right now.";
  if (worker.ownerId === YOU_ID) return "You cannot book your own profile.";
  if (!worker.accepting) return `${worker.name.split(" ")[0]} is not taking bookings right now.`;
  if (input.address.trim().length < 5) return "Add the address where the work is needed.";
  const fit = serveability(worker, input.city, 0);
  if (!fit.ok) return fit.message;
  // A customer can make as many bookings as they like: they pay the platform charge on each.
  if (worker.leadCredits < 1) return "This worker is not taking new customers right now.";
  return null;
}

/** Customers a worker has said yes to who have not been visited yet. Each one uses up a lead credit. */
export function openLeads(state: AppState, workerId: string): number {
  const open = (r: { workerId: string; status: string; visitedAt: string }) =>
    r.workerId === workerId &&
    (r.status === "Awaiting payment" || r.status === "Confirmed" || r.status === "Accepted") &&
    !r.visitedAt;
  return state.bookings.filter(open).length + state.workRequests.filter(open).length;
}
export const leadsLeft = (state: AppState, w: Worker) =>
  Math.max(0, w.leadCredits - openLeads(state, w.id));

/** Four digits, the same every time for the same booking. */
export function visitCodeFor(id: string, at: string): string {
  let h = 17;
  for (const ch of `${id}|${at}`) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  return String(1000 + (h % 9000));
}

export const isBlocked = (state: AppState) =>
  state.users.find((user) => user.id === YOU_ID)?.status === "Suspended";
export const keywordHit = (text: string, keywords: string) =>
  keywords
    .split(",")
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean)
    .find((word) => text.toLowerCase().includes(word)) ?? null;

/**
 * Saved data comes from the browser's storage, which a person (or an older version of the app) can
 * leave in any shape. Keep only fields whose top-level type matches the current state, so a bad
 * save can never crash the app on load.
 */
export function sanitizeSaved(data: unknown): Partial<AppState> {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const base = initialState() as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (!(key in base)) continue;
    const expected = base[key];
    const ok = Array.isArray(expected)
      ? Array.isArray(value)
      : expected === null
        ? value === null || typeof value === "string"
        : typeof expected === "object"
          ? typeof value === "object" && value !== null && !Array.isArray(value)
          : typeof value === typeof expected;
    if (ok) out[key] = value;
  }
  // Older saves lack the newer fields. Fill them in so no screen ever reads "undefined".
  const fillObj = (key: string) => {
    if (out[key] && typeof out[key] === "object")
      out[key] = { ...(base[key] as object), ...(out[key] as object) };
  };
  const savedBiz = out["business"] as Partial<Business> | undefined;
  const hadOwnProfile =
    savedBiz?.ready === undefined && !!savedBiz?.name && savedBiz.name !== "Orange City Fresh Mart";
  fillObj("business");
  if (hadOwnProfile) out["business"] = { ...(out["business"] as Business), ready: true };
  else if (savedBiz?.ready === undefined && savedBiz?.name === "Orange City Fresh Mart")
    out["business"] = emptyBusiness();
  // Business pictures are gone: drop any that an older version kept in this browser.
  if (out["business"] && typeof out["business"] === "object") out["business"] = { ...(out["business"] as Business), photos: [] };
  fillObj("referral");
  fillObj("adminSettings");
  if (Array.isArray(out["bookings"]))
    out["bookings"] = (out["bookings"] as Booking[])
      .filter((b) => b && typeof b.id === "string")
      .map((b) => ({ ...emptyFlow(), creditUsed: 0, ...(b as Partial<Booking>) }) as Booking);
  if (Array.isArray(out["workRequests"]))
    out["workRequests"] = (out["workRequests"] as WorkRequest[])
      .filter((r) => r && typeof r.id === "string")
      .map((r) => ({ ...emptyFlow(), ...(r as Partial<WorkRequest>) }) as WorkRequest);
  // Saved workers must still include every seed worker, so nobody vanishes after an app update.
  if (Array.isArray(out["workers"])) {
    const saved = (out["workers"] as Worker[])
      .map((w) => ({
        busyDates: [],
        busyUntil: "",
        serviceAreas: [],
        proUntil: "",
        acceptsUrgent: false,
        ...(w as Partial<Worker>),
      }))
      .map((w) => ({
        ...w,
        leadCredits:
          typeof w.leadCredits === "number" ? w.leadCredits : w.source === "user" ? 1 : 99,
      })) as Worker[];
    const ids = new Set(saved.map((w) => w?.id));
    out["workers"] = apiEnabled
      ? // Live app: never bring sample workers back from an old save.
        saved.filter((w) => w && typeof w.id === "string" && w.source !== "seed")
      : [
          ...saved.filter((w) => w && typeof w.id === "string"),
          ...seedWorkers().filter((w) => !ids.has(w.id)),
        ];
  }
  if (apiEnabled) {
    // A save made while the app ran as a demo may hold sample jobs and a sample chat. Drop them in the live app.
    if (Array.isArray(out["listings"]))
      out["listings"] = (out["listings"] as { source?: string }[]).filter(
        (l) => l?.source !== "seed",
      );
    if (Array.isArray(out["conversations"]))
      out["conversations"] = (out["conversations"] as { id?: string }[]).filter(
        (c) => c?.id !== "conv-ravi",
      );
  }
  return out as Partial<AppState>;
}

/** A person's own invite code, the same every time: SAB plus five letters or digits from their name and phone. */
export function referralCodeOf(profile: { name: string; phone: string }): string {
  let h = 7;
  for (const ch of `${profile.name}|${profile.phone}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 5; i += 1) {
    out += alphabet[h % alphabet.length];
    h = Math.floor(h / alphabet.length) + 17 * (i + 1);
  }
  return `SAB${out}`;
}
export const REFERRAL_CODE = /^SAB[A-Z0-9]{5}$/;

/** Why the chosen day and time cannot be booked with this worker, or null when it can. */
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

type Target = { kind: "booking"; rec: Booking } | { kind: "request"; rec: WorkRequest };
const findTarget = (s: AppState, id: string): Target | null => {
  const b = s.bookings.find((x) => x.id === id);
  if (b) return { kind: "booking", rec: b };
  const r = s.workRequests.find((x) => x.id === id);
  return r ? { kind: "request", rec: r } : null;
};
const isAccepted = (t: Target) =>
  t.rec.status === (t.kind === "booking" ? "Confirmed" : "Accepted");
const acceptedStatus = (t: Target) => (t.kind === "booking" ? "Confirmed" : "Accepted");
const photosOf = (list: string[]) =>
  list
    .filter((p) => typeof p === "string" && p.startsWith("data:image/"))
    .slice(0, MAX_PROOF_PHOTOS);
/** Update one booking or request and add a line to its timeline. */
function patchTarget(
  s: AppState,
  t: Target,
  patch: Record<string, unknown>,
  at: string,
  label: string,
): AppState {
  const apply = <T extends { id: string; events: Flow["events"] }>(r: T): T =>
    r.id === t.rec.id ? addEvent({ ...r, ...patch } as T, at, label) : r;
  return t.kind === "booking"
    ? { ...s, bookings: s.bookings.map(apply) }
    : { ...s, workRequests: s.workRequests.map(apply) };
}
/** Tell the person on the other side: the customer for a booking, the worker for a request. */
const tell = (s: AppState, t: Target, title: string, text: string, at: string): AppState =>
  notify(
    s,
    t.kind === "booking" ? "booking" : "worker",
    title,
    text,
    t.kind === "booking" ? `/bookings/${t.rec.id}` : "/worker?tab=requests",
    at,
  );
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Money and counters when a job is finally accepted as done (by the customer, by silence, or by the team). */
function finishJob(s: AppState, t: Target, at: string, how: string): AppState {
  const final = t.rec.finalAmount || (t.kind === "booking" ? t.rec.servicePrice : t.rec.budget);
  // SaaraKaam takes no cut of the job: the customer and worker settle the price between themselves.
  const patch: Record<string, unknown> = {
    status: "Completed",
    confirmedAt: at,
    finalAmount: final,
    // The visit charge reaches the worker only now, when the job is finished.
    released: t.kind === "booking" ? t.rec.advance : t.rec.advancePaid,
    commission: 0,
    owed: 0,
    issueStatus: t.rec.issueStatus === "Open" ? "Resolved" : t.rec.issueStatus,
  };
  if (t.kind === "request") patch["payout"] = final;
  let next = patchTarget(s, t, patch, at, how);
  next = {
    ...next,
    workers: next.workers.map((w) =>
      w.id === t.rec.workerId ? { ...w, jobsDone: w.jobsDone + 1 } : w,
    ),
  };
  return tell(
    next,
    t,
    "Job completed",
    t.kind === "booking"
      ? `${t.rec.provider} · ${rupees(final)}. The visit charge is adjusted in this price. Please rate the work after you confirm it.`
      : `${t.rec.customer} · job price ${rupees(final)}, settled directly with the customer.`,
    at,
  );
}

/** The visit happened but the customer does not hire the worker: not a cancellation. No refund; the worker keeps the visit charge. */
function closeAfterVisitLocal(
  s: AppState,
  t: Target,
  at: string,
  why: string,
  quote?: "Declined",
): AppState {
  const advance = t.kind === "booking" ? t.rec.advance : t.rec.advancePaid;
  return tell(
    patchTarget(
      s,
      t,
      {
        status: "Completed",
        metOnly: true,
        confirmedAt: at,
        released: advance,
        commission: 0,
        owed: 0,
        ...(quote ? { quoteStatus: quote } : {}),
        ...(t.kind === "request" ? { payout: 0 } : {}),
      },
      at,
      `Meeting done. ${why}. The visit charge goes to the worker`,
    ),
    t,
    t.kind === "booking" ? "Booking closed" : "Meeting done, customer did not hire",
    t.kind === "booking"
      ? "The visit is done and the booking is closed. The visit and platform charges are not refunded."
      : `${why}. Your visit charge is added to your wallet.`,
    at,
  );
}

/** Keep server-owned state authoritative across cross-tab localStorage events. */
export function shouldHydrateFromStorage(apiIsEnabled: boolean, token: string): boolean {
  return !apiIsEnabled || token === "";
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "reset":
      return initialState();
    case "serverSettings":
      return { ...state, adminSettings: { ...state.adminSettings, ...action.settings } };
    case "serverLoad":
      return applyLoaded(state, action.name, action.data);
    case "serverAdmin":
      return applyAdminModules(applyAdminCore(state, action.data), action.data.modules);
    case "serverSync": {
      const snap = action.snapshot;
      const mine = snap.worker ? { ...snap.worker, ownerId: YOU_ID } : undefined;
      return applyModules(
        {
          ...state,
          signedIn: true,
          serverUserId: snap.user.id,
          serverLive: true,
          profile: {
            ...state.profile,
            email: snap.user.email,
            phone: snap.user.phone,
            name: snap.user.name || state.profile.name,
            city: snap.user.city,
            locality: snap.user.locality,
          },
          bookings: snap.bookings.filter((b) => b.role === "customer").map(toBooking),
          workRequests: snap.bookings.filter((b) => b.role === "worker").map(toWorkRequest),
          notifications: snap.notifications,
          payments: snap.payments,
          referral: {
            credit: snap.referral.credit,
            appliedCode: snap.referral.appliedCode,
            invited: snap.referral.invited,
          },
          workers: mine
            ? [mine, ...state.workers.filter((w) => w.id !== mine.id && w.ownerId !== YOU_ID)]
            : state.workers.filter((w) => w.ownerId !== YOU_ID),
        },
        snap.x,
      );
    }
    case "serverWorkers": {
      const own = state.workers.filter((w) => w.ownerId === YOU_ID);
      return {
        ...state,
        workers: [...own, ...action.workers.filter((w) => !own.some((o) => o.id === w.id))],
      };
    }
    case "serverSignOut":
      return {
        ...initialState(),
        listings: state.listings.filter((l) => l.source === "seed" || l.ownerId !== YOU_ID),
        workers: state.workers.filter((w) => w.ownerId !== YOU_ID),
        business: emptyBusiness(),
        bookings: [],
        workRequests: [],
        notifications: [],
        payments: [],
        jobPostCredits: null,
        freeFirstPostUsed: false,
      };
    case "hydrate":
      // Merge saved fields over fresh seed data so older saves missing newer fields still load.
      return {
        ...initialState(),
        ...sanitizeSaved(action.data),
        adminLive: false,
        serverLive: false,
      };
    case "signIn":
      return {
        ...state,
        signedIn: true,
        profile: {
          ...state.profile,
          ...(action.email !== undefined ? { email: action.email } : {}),
          ...(action.name ? { name: action.name } : {}),
        },
      };
    case "signOut":
      return { ...state, signedIn: false };
    case "updateProfile": {
      // With a government ID on file the name cannot change (the server refuses it too).
      const patch = state.verification && action.patch.name !== undefined ? { ...action.patch, name: state.profile.name } : action.patch;
      const profile = { ...state.profile, ...patch };
      return {
        ...state,
        profile,
        users: state.users.map((user) =>
          user.id === YOU_ID ? { ...user, name: profile.name, city: profile.city } : user,
        ),
      };
    }
    case "updateSettings":
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case "toggleSaved":
      return {
        ...state,
        savedJobs: state.savedJobs.includes(action.id)
          ? state.savedJobs.filter((id) => id !== action.id)
          : [...state.savedJobs, action.id],
      };
    case "apply": {
      if (
        isBlocked(state) ||
        state.applications.some((app) => app.jobId === action.job.id && app.status !== "Withdrawn")
      )
        return state;
      const application = createApplication(
        action.job,
        action.note,
        action.at,
        action.id,
        action.details,
      );
      return notify(
        {
          ...state,
          applications: [
            application,
            ...state.applications.filter((app) => app.jobId !== action.job.id),
          ],
        },
        "job",
        "Application sent",
        `${action.job.title} at ${action.job.employer}`,
        "/activity",
        action.at,
      );
    }
    case "withdrawApplication":
      return {
        ...state,
        applications: state.applications.map((app) =>
          app.id === action.id && app.status !== "Not selected"
            ? { ...app, status: "Withdrawn" as ApplicationStatus }
            : app,
        ),
      };
    case "advanceApplication": {
      const app = state.applications.find((item) => item.id === action.id);
      if (!app || app.status === "Withdrawn" || app.status === "Not selected") return state;
      const status = nextApplicationStatus(app.status);
      if (status === app.status) return state;
      const interview =
        status === "Interview scheduled" && action.interview ? action.interview : undefined;
      return notify(
        {
          ...state,
          applications: state.applications.map((item) =>
            item.id === app.id ? { ...item, status, ...(interview ? { interview } : {}) } : item,
          ),
        },
        "job",
        status === "Interview scheduled" ? "You have an interview" : `Update: ${status}`,
        status === "Interview scheduled" && interview
          ? `${app.employer} · ${interview.date} at ${interview.time}. Address and HR number inside.`
          : `${app.title} at ${app.employer} (demo update)`,
        "/activity",
        action.at,
      );
    }
    case "respondInterview":
      return {
        ...state,
        applications: state.applications.map((app) =>
          app.id === action.id && app.interview
            ? { ...app, interview: { ...app.interview, response: action.response } }
            : app,
        ),
      };
    case "inviteApplicant":
      return notify(
        {
          ...state,
          interviewInvites: { ...state.interviewInvites, [action.key]: action.interview },
          applicantDecisions: { ...state.applicantDecisions, [action.key]: "Shortlisted" },
        },
        "job",
        "Interview invite sent",
        `${action.name} · ${action.interview.date} at ${action.interview.time}`,
        "/business",
        action.at,
      );
    case "publishListing": {
      if (isBlocked(state)) return state;
      const hit = keywordHit(
        `${action.title} ${action.description}`,
        state.adminSettings.autoFlagKeywords,
      );
      const status: ListingStatus = hit
        ? "Flagged"
        : state.adminSettings.requireListingReview
          ? "Pending review"
          : "Live";
      const record: ListingRecord = {
        id: action.id,
        kind: "Work post",
        title: action.title,
        owner: state.profile.name,
        ownerId: YOU_ID,
        city: action.location || state.profile.city,
        category: action.category,
        price: action.budget ? `₹${action.budget}` : "Pay to be discussed",
        createdAt: action.at,
        status,
        reason: hit ? `Matched a safety keyword: “${hit}”.` : "",
        source: "user",
        people: action.people,
        when: action.when,
        budget: action.budget,
        skills: action.skills,
        workKind: action.workKind,
        description: action.description,
      };
      let next: AppState = {
        ...state,
        listings: [record, ...state.listings],
        users: state.users.map((user) =>
          user.id === YOU_ID ? { ...user, listings: user.listings + 1 } : user,
        ),
      };
      if (
        action.suggestion &&
        state.adminSettings.allowCategorySuggestions &&
        !state.suggestions.some(
          (s) => s.name.toLowerCase() === action.suggestion?.name.toLowerCase(),
        )
      ) {
        next = {
          ...next,
          suggestions: [
            {
              id: uid("sug"),
              name: action.suggestion.name,
              parent: action.suggestion.parent,
              requestedBy: state.profile.name,
              from: action.title,
              status: "Pending",
              mergedInto: "",
              createdAt: action.at,
            },
            ...next.suggestions,
          ],
        };
      }
      const message =
        status === "Live"
          ? "is live now."
          : status === "Flagged"
            ? "was held for a safety check."
            : "is waiting for review.";
      return notify(
        next,
        "system",
        "Work post submitted",
        `“${action.title}” ${message}`,
        "/activity",
        action.at,
      );
    }
    case "closeListing":
      return {
        ...state,
        listings: state.listings.map((l) =>
          l.id === action.id && l.source === "user"
            ? { ...l, status: "Closed" as ListingStatus }
            : l,
        ),
      };
    case "createBooking": {
      if (isBlocked(state)) return state;
      const extras = [...new Set(action.alsoWorkerIds ?? [])]
        .filter((id) => id !== action.workerId)
        .slice(0, 2);
      const ids = [action.workerId, ...extras];
      const built: Booking[] = [];
      const groupId = ids.length > 1 ? action.id : "";
      for (const [i, wid] of ids.entries()) {
        const bid = built.length === 0 ? action.id : `${action.id}-${built.length + 1}`;
        // Never trust the screen: re-check the rules that decide whether this booking may exist.
        if (bookingProblem(state, { ...action, workerId: wid })) {
          if (i === 0) return state;
          continue;
        }
        const worker = state.workers.find((w) => w.id === wid);
        if (!worker) {
          if (i === 0) return state;
          continue;
        }
        if (state.bookings.some((b) => b.id === bid)) return state;
        if (!Number.isFinite(action.estimate) || action.estimate < 0) return state;
        if (scheduleProblem(worker, action)) {
          if (i === 0) return state;
          continue;
        }
        if (containsPhoneNumber(`${action.problem} ${action.note}`)) return state;
        const visit = action.kind === "visit";
        const km = workerDistanceKm(worker, {
          city: action.city,
          area: action.area,
          lat: action.lat,
          lng: action.lng,
        });
        const estimate = visit
          ? visitCharge(worker, km)
          : Math.max(Math.round(action.estimate), 0);
        const fit = serveability(worker, action.city, 0, action.area);
        if (!fit.ok || (visit && fit.kind === "outstation") ||
          (fit.kind === "outstation" && fit.minOrder > 0 &&
            (action.outstationMinimumAccepted !== true || (action.outstationMinimumOrder ?? 0) < fit.minOrder))) {
          if (i === 0) return state;
          continue;
        }
        const quote = visitQuote(
          visitFor(worker, state.adminSettings.newWorkerVisits, km),
          state.adminSettings.platformCharge,
        );
        const plan = replyPlan(worker, new Date(action.at), {
          urgent: action.urgent,
          urgentMins: state.adminSettings.workerResponseMins,
          plannedMins: state.adminSettings.scheduledResponseMins,
          appointment: appointmentDate(action.date, action.time),
          typicalMins: worker.responseMins,
        });
        built.push({
          ...emptyFlow({
            kind: action.kind,
            urgent: action.urgent,
            sizeLabel: cleanText(action.sizeLabel, 60),
            groupId,
            events: [{ at: action.at, label: "Request sent. Nothing is charged yet." }],
          }),
          creditUsed: 0,
          id: bid,
          workerId: worker.id,
          trade: worker.trade,
          service: tradeOf(worker.trade)?.label ?? "Worker",
          provider: worker.name,
          date: action.urgent ? isoDate(new Date(action.at)) : action.date,
          time: action.urgent ? "ASAP" : action.time,
          servicePrice: estimate,
          fee: quote.fee,
          advance: quote.advance,
          total: quote.payNow,
          balance: 0,
          status: "Requested",
          createdAt: action.at,
          txn: "",
          orderId: "",
          rating: 0,
          problem: cleanText(action.problem, 400),
          note: cleanText(action.note, 300),
          city: action.city,
          area: action.area,
          address: action.address.trim(),
          ...(action.addressLabel ? { addressLabel: action.addressLabel } : {}),
          ...(action.addressLabel === "other" && action.addressLabelNote ? { addressLabelNote: action.addressLabelNote.trim().slice(0, 30) } : {}),
          mapsUrl: action.mapsUrl,
          lat: action.lat,
          lng: action.lng,
          ...(action.forName && action.forPhone
            ? { contactName: action.forName, contactPhone: action.forPhone }
            : {}),
          outstation: fit.kind === "outstation",
          outstationMinimumAccepted: fit.kind === "outstation" && fit.minOrder > 0 && action.outstationMinimumAccepted === true,
          outstationMinimumOrder: fit.kind === "outstation" ? fit.minOrder : 0,
          expiresAt: plan
            ? plan.deadline.toISOString()
            : addMinutes(action.at, state.adminSettings.workerResponseMins),
          method: "",
        });
      }
      const first = built[0];
      if (!first) return state;
      return notify(
        { ...state, bookings: [...built, ...state.bookings], lastBookingId: first.id },
        "booking",
        built.length > 1 ? `Request sent to ${built.length} workers` : "Request sent",
        `${first.service}, ${first.date} at ${first.time}. Nothing is charged until a worker says yes.`,
        `/bookings/${first.id}`,
        action.at,
      );
    }
    case "confirmPayment": {
      const booking = state.bookings.find((b) => b.id === action.id);
      if (!booking || booking.status !== "Awaiting payment") return state;
      // The worker is holding the slot for you. Past the pay-by time it goes back to them.
      if (booking.payBy && booking.payBy <= action.at)
        return reducer(state, { type: "expireStale", at: action.at });
      const record = paymentRecord(
        {
          kind: "booking",
          ref: booking.id,
          label: `${booking.service} with ${booking.provider}`,
          amount: booking.total,
          gst: 0,
          method: action.method,
          status: "Paid",
          at: action.at,
          orderId: action.orderId,
          paymentId: action.paymentId,
        },
        state.payments.length,
      );
      const code = visitCodeFor(booking.id, action.at);
      return notify(
        {
          ...state,
          payments: [record, ...state.payments],
          bookings: state.bookings.map((b) =>
            b.id === booking.id
              ? addEvent(
                  {
                    ...b,
                    status: "Confirmed" as BookingStatus,
                    txn: action.paymentId,
                    orderId: action.orderId,
                    method: action.method,
                    expiresAt: "",
                    payBy: "",
                    visitCode: code,
                  },
                  action.at,
                  "Paid. Booking confirmed. Visit code created",
                )
              : b,
          ),
        },
        "booking",
        "Booking confirmed",
        `Show the visit code ${code} to ${booking.provider.split(" ")[0]} when they arrive.`,
        `/bookings/${booking.id}`,
        action.at,
      );
    }
    case "paymentFailed": {
      const record = paymentRecord(
        {
          kind: action.ref.startsWith("work-") ? "job-listing" : "booking",
          ref: action.ref,
          label: action.label,
          amount: action.amount,
          gst: 0,
          method: action.method,
          status: "Failed",
          at: action.at,
          orderId: action.orderId,
          paymentId: action.paymentId,
          note: action.note,
        },
        state.payments.length,
      );
      return { ...state, payments: [record, ...state.payments].slice(0, 200) };
    }
    case "workerRespondBooking": {
      // An answer that arrives after the deadline counts as no answer.
      const late = state.bookings.find((b) => b.id === action.id);
      if (late?.status === "Requested" && late.expiresAt && late.expiresAt <= action.at)
        return reducer(state, { type: "expireStale", at: action.at });
      const booking = state.bookings.find((b) => b.id === action.id);
      if (!booking || booking.status !== "Requested") return state;
      if (action.response === "accept") {
        const worker = state.workers.find((w) => w.id === booking.workerId);
        if (!worker || leadsLeft(state, worker) < 1) return state;
        const payBy = addMinutes(action.at, state.adminSettings.payWindowMins);
        // Referral credit is used at this point, and returned if the customer does not pay in time.
        const creditUsed = Math.min(
          state.referral.credit,
          booking.fee,
          Math.max(0, booking.fee + booking.advance - 1),
        );
        return notify(
          {
            ...state,
            referral: { ...state.referral, credit: state.referral.credit - creditUsed },
            bookings: state.bookings.map((b) => {
              if (b.id === booking.id)
                return addEvent(
                  {
                    ...b,
                    status: "Awaiting payment" as BookingStatus,
                    acceptedAt: action.at,
                    payBy,
                    expiresAt: payBy,
                    creditUsed,
                    total: b.fee + b.advance - creditUsed,
                  },
                  action.at,
                  "Worker accepted. Waiting for your payment",
                );
              if (booking.groupId && b.groupId === booking.groupId && b.status === "Requested")
                return addEvent(
                  { ...b, status: "Expired" as BookingStatus },
                  action.at,
                  "Taken by another worker",
                );
              return b;
            }),
          },
          "booking",
          `${booking.provider} accepted`,
          `Pay within ${state.adminSettings.payWindowMins} minutes to confirm the booking.`,
          `/bookings/${booking.id}`,
          action.at,
        );
      }
      return notify(
        {
          ...state,
          bookings: state.bookings.map((b) =>
            b.id === booking.id
              ? addEvent(
                  { ...b, status: "Declined" as BookingStatus },
                  action.at,
                  "Worker declined",
                )
              : b,
          ),
        },
        "booking",
        `${booking.provider} could not take this job`,
        "Nothing was charged. Pick another worker for the same time.",
        `/workers?trade=${booking.trade}`,
        action.at,
      );
    }
    case "workerCancelBooking": {
      const booking = state.bookings.find((b) => b.id === action.id);
      if (!booking || !["Awaiting payment", "Confirmed"].includes(booking.status) || booking.visitedAt || (booking.kind === "visit" && booking.quoteStatus === "Accepted")) return state;
      const awaitingPayment = booking.status === "Awaiting payment";
      return notify({
        ...state,
        referral: { ...state.referral, credit: state.referral.credit + (booking.creditUsed || 0) },
        bookings: state.bookings.map((b) => b.id === action.id
          ? addEvent({ ...b, status: "Cancelled" as BookingStatus, closedReason: "worker-cancelled" }, action.at, "Cancelled by the worker")
          : b),
      }, "booking", `${booking.provider} cannot come`, awaitingPayment
        ? "Nothing was charged. Try another worker."
        : "Refund started. Rebook: saarakaam.in/workers",
      `/bookings/${booking.id}`, action.at);
    }
    case "expireStale": {
      let next = state;
      for (const booking of state.bookings) {
        const noAnswer =
          booking.status === "Requested" && booking.expiresAt && booking.expiresAt <= action.at;
        const noPayment =
          booking.status === "Awaiting payment" && booking.payBy && booking.payBy <= action.at;
        if (!noAnswer && !noPayment) continue;
        next = notify(
          {
            ...next,
            // Credit that was set aside for a booking that was never paid goes back.
            referral: {
              ...next.referral,
              credit: next.referral.credit + (noPayment ? booking.creditUsed : 0),
            },
            bookings: next.bookings.map((b) =>
              b.id === booking.id
                ? addEvent(
                    { ...b, status: "Expired" as BookingStatus },
                    action.at,
                    noPayment
                      ? "Not paid in time. The slot was released"
                      : "No reply from the worker",
                  )
                : b,
            ),
          },
          "booking",
          noPayment ? "Booking expired" : `${booking.provider} did not respond`,
          noPayment
            ? "You did not pay in time, so the worker was released. Nothing was charged."
            : "Nothing was charged. Try another worker.",
          `/workers?trade=${booking.trade}`,
          action.at,
        );
      }
      // A price nobody answers for 3 days counts as "no".
      for (const rec of [...next.bookings, ...next.workRequests]) {
        if (
          rec.status === "Quote sent" &&
          rec.quoteStatus === "Sent" &&
          rec.quoteAt &&
          Date.parse(rec.quoteAt) + 72 * 3_600_000 <= Date.parse(action.at)
        )
          next = reducer(next, { type: "respondQuote", id: rec.id, at: action.at, accept: false });
      }
      // Silence after "work done" counts as acceptance once the confirmation window ends.
      for (const rec of [...next.bookings, ...next.workRequests]) {
        if (rec.status === "Awaiting confirmation" && rec.confirmBy && rec.confirmBy <= action.at) {
          const t = findTarget(next, rec.id);
          if (t) next = finishJob(next, t, action.at, "Confirmed automatically: no reply in time");
        }
      }
      next = {
        ...next,
        workRequests: next.workRequests.map((r) =>
          (r.status === "New" && r.expiresAt <= action.at) ||
          (r.status === "Awaiting payment" && r.payBy && r.payBy <= action.at)
            ? { ...r, status: "Expired" as const }
            : r,
        ),
        listings: next.listings.map((l) =>
          l.source === "user" &&
          l.status === "Live" &&
          l.job?.expiresAt &&
          l.job.expiresAt <= action.at
            ? { ...l, status: "Closed" as ListingStatus, reason: "The listing period ended." }
            : l,
        ),
      };
      return next;
    }
    case "setBookingStatus": {
      const mine = state.bookings.find((b) => b.id === action.id);
      let next: AppState = state;
      if (mine) {
        const userMoves: Record<string, BookingStatus[]> = {
          "Awaiting payment": ["Cancelled"],
          Requested: ["Cancelled"],
          Confirmed: ["Cancelled"],
        };
        const terminal = ["Cancelled", "Declined", "Expired", "Completed", "Disputed"];
        // Once the customer has agreed a price after the visit, walking away is a dispute, not a cancel.
        // After the visit the customer cannot simply cancel: the worker came, so a problem goes through "Report a problem".
        const lockedIn =
          (mine.kind === "visit" && mine.quoteStatus === "Accepted") || mine.visitedAt !== "";
        const allowed =
          action.actor === "admin"
            ? !terminal.includes(mine.status) &&
              (action.status === "Cancelled" || action.status === "Completed")
            : !lockedIn && (userMoves[mine.status]?.includes(action.status) ?? false);
        if (!allowed) return state;
        if (action.actor === "admin" && action.status === "Completed") {
          const t = findTarget(state, mine.id);
          return t
            ? audit(
                finishJob(state, t, action.at, "Marked done by the SaaraKaam team"),
                `Marked booking ${action.id} as Completed`,
                action.at,
              )
            : state;
        }
        next = {
          ...state,
          bookings: state.bookings.map((b) =>
            b.id === action.id
              ? addEvent(
                  { ...b, status: action.status },
                  action.at,
                  action.status === "Cancelled"
                    ? "Booking cancelled"
                    : `Marked ${action.status.toLowerCase()}`,
                )
              : b,
          ),
        };
        // Referral credit set aside for a booking that was never paid goes back to the person.
        if (
          action.status === "Cancelled" &&
          mine.status === "Awaiting payment" &&
          mine.creditUsed > 0
        )
          next = {
            ...next,
            referral: { ...next.referral, credit: next.referral.credit + mine.creditUsed },
          };
        // Paid and confirmed: the visit charge comes back only when the cancel is early enough.
        if (action.status === "Cancelled" && mine.status === "Confirmed") {
          const hours = state.adminSettings.freeCancelHours;
          const early = mine.urgent
            ? Date.parse(action.at) - Date.parse(mine.acceptedAt || mine.createdAt) <= 10 * 60000
            : (appointmentDate(mine.date, mine.time)?.getTime() ?? 0) - Date.parse(action.at) >=
              hours * 3_600_000;
          const back = action.actor === "admin" ? mine.total : early ? mine.advance : 0;
          next = refundBooking(
            next,
            mine,
            back,
            action.at,
            action.actor === "admin"
              ? "The SaaraKaam team cancelled this booking."
              : "You cancelled in time. The platform charge is not refunded.",
          );
          if (back === 0 && action.actor !== "admin")
            next = notify(
              next,
              "payment",
              "No refund on this cancel",
              mine.advance > 0
                ? `Cancels less than ${hours} hours before the visit keep the visit charge for the worker.`
                : "The platform charge is not refunded after payment.",
              "/payments",
              action.at,
            );
        }
        if (action.actor === "admin")
          next = notify(
            next,
            "booking",
            `Booking ${action.status.toLowerCase()}`,
            `${mine.service} was marked ${action.status.toLowerCase()} by the SaaraKaam team.`,
            "/activity",
            action.at,
          );
      } else if (state.platformBookings.some((b) => b.id === action.id)) {
        next = {
          ...state,
          platformBookings: state.platformBookings.map((b) =>
            b.id === action.id ? { ...b, status: action.status } : b,
          ),
        };
      }
      return action.actor === "admin"
        ? audit(next, `Marked booking ${action.id} as ${action.status}`, action.at)
        : next;
    }
    case "rescheduleBooking": {
      const b = state.bookings.find((x) => x.id === action.id);
      const w = b && state.workers.find((x) => x.id === b.workerId);
      if (
        !b ||
        !w ||
        !(b.status === "Awaiting payment" || b.status === "Requested" || b.status === "Confirmed")
      )
        return state;
      if (
        scheduleProblem(w, { date: action.date, time: action.time, urgent: false, at: action.at })
      )
        return state;
      return {
        ...state,
        bookings: state.bookings.map((x) =>
          x.id === b.id
            ? addEvent(
                { ...x, date: action.date, time: action.time, urgent: false },
                action.at,
                "Time changed",
              )
            : x,
        ),
      };
    }
    case "rateBooking": {
      // Rating only rates, after the job is completed. It does not confirm the work or release the visit charge.
      const base = state;
      const booking = base.bookings.find((b) => b.id === action.id);
      if (!booking || booking.status !== "Completed" || booking.rating) return state;
      const rating = Math.min(5, Math.max(1, Math.round(action.rating)));
      return {
        ...base,
        bookings: base.bookings.map((b) =>
          b.id === booking.id
            ? { ...b, rating, feedback: cleanText(action.feedback ?? "", 400) }
            : b,
        ),
        workers: base.workers.map((w) =>
          w.id === booking.workerId
            ? {
                ...w,
                rating: Math.round(((w.rating * w.reviews + rating) / (w.reviews + 1)) * 10) / 10,
                reviews: w.reviews + 1,
              }
            : w,
        ),
      };
    }
    case "saveWorker": {
      if (isBlocked(state)) return state;
      const existing = state.workers.find((w) => w.ownerId === YOU_ID);
      const needsReview = state.adminSettings.requireWorkerReview;
      const incoming = action.worker;
      const status: WorkerStatus = !existing
        ? needsReview
          ? "Pending review"
          : "Live"
        : existing.status === "Rejected"
          ? "Pending review"
          : existing.status;
      const editableIncoming = { ...incoming };
      delete editableIncoming.voiceIntro;
      const record: Worker = {
        ...editableIncoming,
        id: existing?.id ?? incoming.id,
        ownerId: YOU_ID,
        source: "user",
        status,
        reason: status === "Pending review" ? "" : (existing?.reason ?? ""),
        // These come from real work or payments on the platform, never from the form.
        proUntil: existing?.proUntil ?? "",
        verified: existing?.verified ?? false,
        rating: existing?.rating ?? 0,
        reviews: existing?.reviews ?? 0,
        jobsDone: existing?.jobsDone ?? 0,
        leadCredits: existing?.leadCredits ?? state.adminSettings.freeLeads,
        createdAt: existing?.createdAt ?? action.at,
        ...(existing?.voiceIntro ? { voiceIntro: existing.voiceIntro } : {}),
        serviceAreas: [
          ...new Set(incoming.serviceAreas.map((a) => cleanText(a, 30)).filter(Boolean)),
        ].slice(0, 15),
      };
      const workers = existing
        ? state.workers.map((w) => (w.id === existing.id ? record : w))
        : [record, ...state.workers];
      const next: AppState = {
        ...state,
        workers,
        mode: "worker",
        users: state.users.map((user) =>
          user.id === YOU_ID
            ? {
                ...user,
                role: "Service provider",
                listings: existing ? user.listings : user.listings + 1,
              }
            : user,
        ),
      };
      return notify(
        next,
        "worker",
        existing ? "Worker profile saved" : "Worker profile submitted",
        status === "Pending review"
          ? "The team checks new profiles within a day. You will get a message here."
          : "Your profile is live. People near you can book you now.",
        "/worker",
        action.at,
      );
    }
    case "setWorkerAccepting":
      return {
        ...state,
        workers: state.workers.map((w) =>
          w.id === action.id && w.ownerId === YOU_ID ? { ...w, accepting: action.accepting } : w,
        ),
      };
    case "setMode":
      return { ...state, mode: action.mode };
    case "moderateWorker": {
      const worker = state.workers.find((w) => w.id === action.id);
      if (!worker) return state;
      let next: AppState = {
        ...state,
        workers: state.workers.map((w) =>
          w.id === worker.id ? { ...w, status: action.status, reason: action.reason } : w,
        ),
      };
      if (worker.ownerId === YOU_ID)
        next = notify(
          next,
          "admin",
          action.status === "Live"
            ? "Your worker profile is approved"
            : "Your worker profile needs attention",
          action.status === "Live"
            ? "People near you can book you now."
            : action.reason || `Status: ${action.status}.`,
          "/worker",
          action.at,
        );
      return audit(next, `Worker ${worker.name} → ${action.status}`, action.at);
    }
    case "forgiveFailedJob": {
      const worker = state.workers.find((w) => w.id === action.id);
      const had = worker?.failedJobs ?? 0;
      if (!worker || had <= 0) return state;
      const removed = Math.min(Math.max(1, Math.round(action.count)), had);
      return audit(
        { ...state, workers: state.workers.map((w) => (w.id === worker.id ? { ...w, failedJobs: had - removed } : w)) },
        `Forgave ${removed} failed job${removed === 1 ? "" : "s"} for ${worker.name}: ${action.note}`,
        action.at,
      );
    }
    case "setWorkerVerified": {
      const worker = state.workers.find((w) => w.id === action.id);
      return worker
        ? audit(
            {
              ...state,
              workers: state.workers.map((w) =>
                w.id === worker.id ? { ...w, verified: action.verified } : w,
              ),
            },
            `${worker.name} ${action.verified ? "verified" : "unverified"}`,
            action.at,
          )
        : state;
    }
    case "receiveWorkRequest": {
      const me = state.workers.find((w) => w.ownerId === YOU_ID);
      const customer = SAMPLE_CUSTOMERS[action.customerIndex % SAMPLE_CUSTOMERS.length];
      if (!me || !customer || me.status !== "Live") return state;
      const estimate = 0;
      const visit = visitFor(me, state.adminSettings.newWorkerVisits);
      const when = new Date(action.at);
      when.setDate(when.getDate() + 1);
      const request: WorkRequest = {
        ...emptyFlow({ events: [{ at: action.at, label: "Request received" }] }),
        id: action.id,
        workerId: me.id,
        customer: customer.name,
        phone: `90000${String(40000 + action.customerIndex * 13).slice(-5)}`,
        city: me.city,
        area: customer.area,
        address: `Flat 3B, near ${customer.area} chowk, ${me.city}`,
        mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${customer.area}, ${me.city}`)}`,
        note: customer.note,
        date: isoDate(when),
        time: "10:00 AM",
        budget: estimate,
        advancePaid: visit,
        status: "New",
        createdAt: action.at,
        expiresAt: addMinutes(action.at, state.adminSettings.workerResponseMins),
        payout: 0,
      };
      return notify(
        { ...state, workRequests: [request, ...state.workRequests].slice(0, 40) },
        "worker",
        "New booking request",
        `${customer.name} · ${customer.area} · tomorrow 10:00 AM. Answer within ${state.adminSettings.workerResponseMins} minutes.`,
        "/worker?tab=requests",
        action.at,
      );
    }
    case "respondRequest": {
      const lateReq = state.workRequests.find((r) => r.id === action.id);
      if (lateReq?.status === "New" && lateReq.expiresAt <= action.at)
        return reducer(state, { type: "expireStale", at: action.at });
      const req = state.workRequests.find((r) => r.id === action.id);
      if (!req || req.status !== "New") return state;
      const yes = action.response === "accept";
      if (yes) {
        const me = state.workers.find((w) => w.id === req.workerId);
        if (!me || leadsLeft(state, me) < 1) return state;
      }
      const payBy = addMinutes(action.at, state.adminSettings.payWindowMins);
      return patchTarget(
        state,
        { kind: "request", rec: req },
        yes
          ? { status: "Awaiting payment", acceptedAt: action.at, payBy }
          : { status: "Declined", acceptedAt: "" },
        action.at,
        yes ? "You accepted. Waiting for the customer to pay" : "You declined",
      );
    }
    case "customerPaid": {
      // Demo control: the sample customer pays, so the booking is confirmed and a visit code exists.
      const req = state.workRequests.find((r) => r.id === action.id);
      if (!req || req.status !== "Awaiting payment") return state;
      if (req.payBy && req.payBy <= action.at)
        return reducer(state, { type: "expireStale", at: action.at });
      return tell(
        patchTarget(
          state,
          { kind: "request", rec: req },
          { status: "Accepted", payBy: "", visitCode: visitCodeFor(req.id, action.at) },
          action.at,
          "Customer paid. Booking confirmed",
        ),
        { kind: "request", rec: req },
        "Customer paid",
        `${req.customer} paid. Ask for their 4-digit visit code when you reach.`,
        action.at,
      );
    }
    case "verifyVisit": {
      const t = findTarget(state, action.id);
      if (!t || !isAccepted(t) || t.rec.visitedAt) return state;
      if (!/^\d{4}$/.test(action.code) || action.code !== t.rec.visitCode) return state;
      const next = patchTarget(
        state,
        t,
        {
          visitedAt: action.at,
        },
        action.at,
        "Visit confirmed with the code. The visit charge is held until the job is finished",
      );
      return tell(
        {
          ...next,
          workers: next.workers.map((w) =>
            w.id === t.rec.workerId
              ? {
                  ...w,
                  leadCredits: Math.max(0, w.leadCredits - 1),
                  ...planAfterCredits(w, Math.max(0, w.leadCredits - 1)),
                }
              : w,
          ),
        },
        t,
        "Visit confirmed",
        t.kind === "booking"
          ? `${t.rec.provider} reached and the code matched. Next: the price for the work.`
          : "Code matched. Visit charge is yours. Now send the price or start the work.",
        action.at,
      );
    }
    case "buyWorkerPlan": {
      const me = state.workers.find((w) => w.ownerId === YOU_ID);
      const plan = workerPlanById(action.planId);
      if (!me || !plan || !Number.isSafeInteger(action.payment.amount) || action.payment.amount < 1) return state;
      if (planTier(me) > WORKER_PLANS.findIndex((p) => p.id === plan.id) + 1) return state;
      const record = paymentRecord(
        {
          kind: "worker-plan",
          ref: me.id,
          label: `${plan.name} plan · ${plan.customers} customers`,
          amount: action.payment.amount,
          gst: action.payment.gst,
          method: action.payment.method,
          status: "Paid",
          at: action.at,
          orderId: action.payment.orderId,
          paymentId: action.payment.paymentId,
        },
        state.payments.length,
      );
      const running = planTier(me) > 0;
      return notify(
        {
          ...state,
          payments: [record, ...state.payments],
          workers: state.workers.map((w) =>
            w.id === me.id
              ? {
                  ...w,
                  leadCredits: w.leadCredits + plan.customers,
                  plan: plan.id,
                  planLeft: (running ? (w.planLeft ?? 0) : 0) + plan.customers,
                }
              : w,
          ),
        },
        "worker",
        `${plan.name} plan is on`,
        `${plan.customers} more customers can now book you.`,
        "/worker",
        action.at,
      );
    }
    case "buyLeadPack": {
      const me = state.workers.find((w) => w.ownerId === YOU_ID);
      if (!me || action.payment.amount < state.adminSettings.leadPackPrice) return state;
      const record = paymentRecord(
        {
          kind: "lead-pack",
          ref: me.id,
          label: `${state.adminSettings.leadPackCredits} customers pack`,
          amount: action.payment.amount,
          gst: action.payment.gst,
          method: action.payment.method,
          status: "Paid",
          at: action.at,
          orderId: action.payment.orderId,
          paymentId: action.payment.paymentId,
        },
        state.payments.length,
      );
      return notify(
        {
          ...state,
          payments: [record, ...state.payments],
          workers: state.workers.map((w) =>
            w.id === me.id
              ? { ...w, leadCredits: w.leadCredits + state.adminSettings.leadPackCredits }
              : w,
          ),
        },
        "worker",
        "Customers added",
        `${state.adminSettings.leadPackCredits} more customers can now book you.`,
        "/worker",
        action.at,
      );
    }
    case "workerQuote": {
      const t = findTarget(state, action.id);
      if (
        !t ||
        t.rec.kind !== "visit" ||
        !t.rec.visitedAt ||
        t.rec.quoteStatus === "Accepted" ||
        !(isAccepted(t) || t.rec.status === "Quote sent")
      )
        return state;
      const amount = Math.round(action.amount);
      if (quoteProblem(amount, action.days)) return state;
      if (containsPhoneNumber(action.note)) return state;
      return tell(
        patchTarget(
          state,
          t,
          {
            status: "Quote sent",
            quoteAmount: amount,
            quoteDays: action.days,
            quoteNote: cleanText(action.note, 300),
            quoteAt: action.at,
            quoteStatus: "Sent",
          },
          action.at,
          `Quote sent: ${rupees(amount)}, ${action.days} day${action.days > 1 ? "s" : ""}`,
        ),
        t,
        "Quote received",
        `${rupees(amount)} for ${action.days} day${action.days > 1 ? "s" : ""}. Accept it to start the work.`,
        action.at,
      );
    }
    case "respondQuote": {
      const t = findTarget(state, action.id);
      if (!t || t.rec.status !== "Quote sent" || t.rec.quoteStatus !== "Sent") return state;
      if (action.accept)
        return tell(
          patchTarget(
            state,
            t,
            { status: acceptedStatus(t), quoteStatus: "Accepted", finalAmount: t.rec.quoteAmount },
            action.at,
            `Quote accepted: ${rupees(t.rec.quoteAmount)}`,
          ),
          t,
          "Quote accepted",
          `${rupees(t.rec.quoteAmount)} agreed. You can start the work.`,
          action.at,
        );
      return closeAfterVisitLocal(
        state,
        t,
        action.at,
        "The customer did not take the quote",
        "Declined",
      );
    }
    case "rejectVisit": {
      const t = findTarget(state, action.id);
      if (!t || !isAccepted(t) || !t.rec.visitedAt || t.rec.startedAt) return state;
      return closeAfterVisitLocal(
        state,
        t,
        action.at,
        cleanText(action.reason ?? "", 120) || "The customer chose not to go ahead",
      );
    }
    case "reportNotHome":
    case "answerNotHome":
    case "clearRisk":
      return state; // the server moves it to the support team; the screen updates from the server
    case "leftForVisit": {
      const t = findTarget(state, action.id);
      if (!t || !isAccepted(t) || t.rec.visitedAt || t.rec.leftAt) return state;
      return tell(
        patchTarget(state, t, { leftAt: action.at }, action.at, "Worker is on the way"),
        t,
        "Worker is on the way",
        "The worker has left for your address. Keep your visit code ready.",
        action.at,
      );
    }
    case "startWork": {
      const t = findTarget(state, action.id);
      if (!t || !isAccepted(t) || !t.rec.visitedAt) return state;
      if (t.rec.kind === "visit" && t.rec.quoteStatus !== "Accepted") return state;
      return tell(
        patchTarget(
          state,
          t,
          { status: "In progress", startedAt: action.at, proofBefore: photosOf(action.photos) },
          action.at,
          "Work started",
        ),
        t,
        "Work started",
        "The worker has started. Photos are saved with the booking.",
        action.at,
      );
    }
    case "markDone": {
      const t = findTarget(state, action.id);
      // Simple flow: after the visit code the worker only taps "done". No quote, price, amounts or photos are asked.
      if (!t || !(t.rec.status === "In progress" || isAccepted(t)) || !t.rec.visitedAt) return state;
      const after = photosOf(action.photos);
      if (containsPhoneNumber(action.note)) return state;
      const final = t.rec.quoteAmount || (t.kind === "booking" ? t.rec.servicePrice : t.rec.budget);
      const received = 0;
      const days = daysBetween(t.rec.startedAt || t.rec.acceptedAt || t.rec.createdAt, action.at);
      return tell(
        patchTarget(
          state,
          t,
          {
            status: "Awaiting confirmation",
            doneAt: action.at,
            confirmBy: plusHours(action.at, state.adminSettings.confirmHours),
            proofAfter: after,
            finalAmount: final,
            receivedAmount: received,
            daysTaken: days,
            workerNote: cleanText(action.note, 300),
          },
          action.at,
          `Worker marked the work done (${days} day${days > 1 ? "s" : ""}, ${rupees(final)})`,
        ),
        t,
        "Work marked done",
        `Please check the work and tap Confirm. If you do nothing it is accepted in ${state.adminSettings.confirmHours} hours.`,
        action.at,
      );
    }
    case "confirmDone": {
      const t = findTarget(state, action.id);
      if (!t || t.rec.status !== "Awaiting confirmation") return state;
      if (action.actor === "auto" && !(t.rec.confirmBy && t.rec.confirmBy <= action.at))
        return state;
      return finishJob(
        state,
        t,
        action.at,
        action.actor === "customer"
          ? "Customer confirmed the work"
          : action.actor === "auto"
            ? "Confirmed automatically: no reply in time"
            : "Confirmed by the SaaraKaam team",
      );
    }
    case "raiseIssue": {
      const t = findTarget(state, action.id);
      const reason = cleanText(action.reason, 400);
      if (!t || reason.length < 10 || containsPhoneNumber(reason)) return state;
      if (!(
        isAccepted(t) ||
        t.rec.status === "In progress" ||
        t.rec.status === "Awaiting confirmation"
      ))
        return state;
      return audit(
        tell(
          patchTarget(
            state,
            t,
            { status: "Disputed", issueReason: reason, issueAt: action.at, issueStatus: "Open" },
            action.at,
            "Problem reported",
          ),
          t,
          "Problem reported",
          "The SaaraKaam team will look at the photos and both sides, and reply within 2 working days.",
          action.at,
        ),
        `Dispute opened on ${t.rec.id}`,
        action.at,
      );
    }
    case "resolveDispute": {
      const t = findTarget(state, action.id);
      if (!t || t.rec.status !== "Disputed" || t.rec.issueStatus !== "Open") return state;
      if (action.outcome !== "refund" && action.outcome !== "release") return state;
      let next: AppState;
      if (action.outcome === "release") {
        next = finishJob(state, t, action.at, "Team decision: work accepted");
        next = patchTarget(
          next,
          findTarget(next, t.rec.id) ?? t,
          { issueStatus: "Resolved" },
          action.at,
          cleanText(action.note, 200) || "Dispute closed",
        );
      } else {
        next = patchTarget(
          state,
          t,
          {
            status: "Cancelled",
            issueStatus: "Refunded",
            released: 0,
            payout: t.kind === "request" ? 0 : undefined,
          },
          action.at,
          `Team decision: refund. ${cleanText(action.note, 200)}`.trim(),
        );
        if (t.kind === "booking")
          next = refundBooking(
            next,
            t.rec,
            t.rec.total,
            action.at,
            "The team refunded this booking after a complaint.",
          );
        next = tell(
          next,
          t,
          "Complaint decided",
          "The team decided in favour of a refund.",
          action.at,
        );
      }
      return audit(next, `Dispute ${t.rec.id}: ${action.outcome}`, action.at);
    }
    case "setWorkerSchedule": {
      const me = state.workers.find((w) => w.id === action.id && w.ownerId === YOU_ID);
      if (!me) return state;
      const p = action.patch;
      const patch: Partial<Worker> = {};
      if (
        typeof p.workingDays === "string" &&
        (WEEKDAY_OPTIONS as readonly string[]).includes(p.workingDays)
      )
        patch.workingDays = p.workingDays;
      if (typeof p.hours === "string" && isValidHours(p.hours))
        patch.hours = p.hours;
      if (Array.isArray(p.busyDates))
        patch.busyDates = [...new Set(p.busyDates.filter((d) => parseIsoDate(d)))]
          .sort()
          .slice(0, 60);
      if (typeof p.busyUntil === "string") patch.busyUntil = p.busyUntil;
      if (typeof p.availableToday === "boolean") patch.availableToday = p.availableToday;
      if (typeof p.acceptsUrgent === "boolean") patch.acceptsUrgent = p.acceptsUrgent;
      if (typeof p.acceptsNight === "boolean") patch.acceptsNight = p.acceptsNight;
      if (Array.isArray(p.serviceAreas))
        patch.serviceAreas = [
          ...new Set(p.serviceAreas.map((a) => cleanText(a, 30)).filter(Boolean)),
        ].slice(0, 15);
      return {
        ...state,
        workers: state.workers.map((w) => (w.id === me.id ? { ...w, ...patch } : w)),
      };
    }
    case "subscribePro": {
      const me = state.workers.find((w) => w.ownerId === YOU_ID);
      const days = action.days === 7 ? 7 : 30;
      const price = days === 7 ? state.adminSettings.proWeekPrice : state.adminSettings.proPrice;
      if (!me || me.status !== "Live" || action.payment.amount < price) return state;
      const from = isPro(me, new Date(action.at)) ? Date.parse(me.proUntil) : Date.parse(action.at);
      const until = new Date(from + days * 86_400_000).toISOString();
      const record = paymentRecord(
        {
          kind: "worker-pro",
          ref: me.id,
          label: `SaaraKaam Pro · ${days} days`,
          amount: action.payment.amount,
          gst: action.payment.gst,
          method: action.payment.method,
          status: "Paid",
          at: action.at,
          orderId: action.payment.orderId,
          paymentId: action.payment.paymentId,
        },
        state.payments.length,
      );
      return notify(
        {
          ...state,
          payments: [record, ...state.payments],
          workers: state.workers.map((w) => (w.id === me.id ? { ...w, proUntil: until } : w)),
        },
        "worker",
        "You are a Pro worker",
        `Your profile is featured in your area for ${days} days.`,
        "/worker",
        action.at,
      );
    }
    case "applyReferralCode": {
      const code = action.code.trim().toUpperCase();
      if (!REFERRAL_CODE.test(code) || state.referral.appliedCode) return state;
      if (code === referralCodeOf(state.profile)) return state;
      return notify(
        {
          ...state,
          referral: {
            ...state.referral,
            appliedCode: code,
            credit: state.referral.credit + state.adminSettings.referralCredit,
          },
        },
        "payment",
        `₹${state.adminSettings.referralCredit} credit added`,
        "It is taken off the platform fee on your next booking.",
        "/profile",
        action.at,
      );
    }
    case "demoReferralJoin": {
      if (state.referral.invited.length >= 20) return state;
      return {
        ...state,
        referral: {
          ...state.referral,
          credit: state.referral.credit + state.adminSettings.referralCredit,
          invited: [...state.referral.invited, { name: cleanText(action.name, 40), at: action.at }],
        },
      };
    }
    case "reviewShop": {
      const rating = Math.min(5, Math.max(1, Math.round(action.rating)));
      const text = cleanText(action.text, 300);
      if (text.length < 5 || containsPhoneNumber(text)) return state;
      const who = state.profile.name || "You";
      const mine = (r: ShopReview) => r.shopId === action.shopId && r.name === who;
      const review: ShopReview = {
        id: action.id,
        shopId: action.shopId,
        name: who,
        rating,
        text,
        at: action.at,
      };
      return {
        ...state,
        shopReviews: [review, ...state.shopReviews.filter((r) => !mine(r))].slice(0, 100),
      };
    }
    case "publishJob": {
      if (isBlocked(state)) return state;
      const hit = keywordHit(
        `${action.title} ${action.description}`,
        state.adminSettings.autoFlagKeywords,
      );
      const status: ListingStatus = hit ? "Flagged" : "Live"; // Job posts by businesses go live straight away. Only flagged words hold a post.
      const paid = action.payment;
      const days = state.adminSettings.jobPlans.find((p) => p.id === action.job.planId)?.days ?? 15;
      const record: ListingRecord = {
        id: action.id,
        kind: "Job",
        title: action.title,
        owner: state.business.name,
        ownerId: YOU_ID,
        city: action.city,
        category: action.category,
        price: action.job.salary,
        createdAt: action.at,
        status,
        reason: hit ? `Matched a safety keyword: “${hit}”.` : "",
        source: "user",
        people: action.job.vacancies,
        skills: action.skills,
        workKind: action.job.jobType,
        description: action.description,
        job: {
          ...action.job,
          expiresAt: addMinutes(action.at, days * 24 * 60),
          paymentId: paid?.paymentId ?? "",
        },
      };
      let next: AppState = {
        ...state,
        listings: [record, ...state.listings],
        users: state.users.map((user) =>
          user.id === YOU_ID ? { ...user, listings: user.listings + 1 } : user,
        ),
      };
      if (paid)
        next = {
          ...next,
          payments: [
            paymentRecord(
              {
                kind: "job-listing",
                ref: action.id,
                label: `Job listing · ${action.title}`,
                amount: paid.amount,
                gst: paid.gst,
                method: paid.method,
                status: "Paid",
                at: action.at,
                orderId: paid.orderId,
                paymentId: paid.paymentId,
              },
              next.payments.length,
            ),
            ...next.payments,
          ],
        };
      return notify(
        next,
        "system",
        "Job post submitted",
        status === "Live"
          ? `“${action.title}” is live now.`
          : status === "Flagged"
            ? `“${action.title}” was held for a safety check.`
            : `“${action.title}” is waiting for review. You will be told once it is live.`,
        "/activity",
        action.at,
      );
    }
    case "startConversation":
      if (
        action.withUserId
          ? state.conversations.some((c) => c.id === action.id)
          : state.conversations.some((c) => c.name === action.name)
      )
        return state;
      return {
        ...state,
        conversations: [
          {
            id: action.id,
            ...(action.withUserId ? { withUserId: action.withUserId } : {}),
            ...(action.kind === "job" ? { kind: "job" as const, open: true } : {}),
            name: action.name,
            role: action.role,
            topic: action.topic,
            unread: 0,
            messages: [],
          },
          ...state.conversations,
        ],
      };
    case "sendMessage":
      if (findContactLeak(action.text) || action.text.trim() === "") return state;
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.convId && !c.messages.some((m) => m.id === action.id)
            ? {
                ...c,
                messages: [
                  ...c.messages,
                  { id: action.id, text: action.text, at: action.at, own: true },
                ],
              }
            : c,
        ),
      };
    case "receiveMessage": {
      const conv = state.conversations.find((c) => c.id === action.convId);
      if (!conv) return state;
      const next = {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === conv.id
            ? {
                ...c,
                unread: c.unread + 1,
                messages: [
                  ...c.messages,
                  { id: action.id, text: action.text, at: action.at, own: false },
                ],
              }
            : c,
        ),
      };
      return notify(
        next,
        "message",
        `New message from ${conv.name}`,
        action.text.slice(0, 70),
        `/messages?c=${conv.id}`,
        action.at,
      );
    }
    case "readConversation":
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.id ? { ...c, unread: 0 } : c,
        ),
      };
    case "readNotification":
      return {
        ...state,
        notifications: state.notifications.map((n) =>
          n.id === action.id ? { ...n, read: true } : n,
        ),
      };
    case "readAllNotifications":
      return { ...state, notifications: state.notifications.map((n) => ({ ...n, read: true })) };
    case "fileReport":
      if (state.reports.some((r) => r.id === action.id)) return state;
      return notify(
        {
          ...state,
          reports: [
            {
              id: action.id,
              targetType: action.targetType,
              targetId: action.targetId,
              targetName: action.targetName,
              reason: action.reason,
              details: action.details,
              reporter: state.profile.name,
              severity: action.severity,
              status: "Open",
              createdAt: action.at,
              resolution: "",
              notes: [],
            },
            ...state.reports,
          ],
        },
        "system",
        "Report received",
        `Thanks. The demo team will review “${action.targetName}”.`,
        "/notifications",
        action.at,
      );
    case "updateReport": {
      const report = state.reports.find((r) => r.id === action.id);
      if (!report) return state;
      const notes = action.note.trim() ? [...report.notes, action.note.trim()] : report.notes;
      let next: AppState = {
        ...state,
        reports: state.reports.map((r) =>
          r.id === report.id
            ? { ...r, status: action.status, resolution: action.resolution, notes }
            : r,
        ),
      };
      if (
        report.reporter === state.profile.name &&
        (action.status === "Resolved" || action.status === "Dismissed")
      )
        next = notify(
          next,
          "admin",
          `Your report was ${action.status.toLowerCase()}`,
          action.resolution || report.targetName,
          "/notifications",
          action.at,
        );
      return audit(next, `Report ${report.id} → ${action.status}`, action.at);
    }
    case "setUserStatus": {
      const user = state.users.find((u) => u.id === action.id);
      if (!user) return state;
      let next: AppState = {
        ...state,
        users: state.users.map((u) => (u.id === user.id ? { ...u, status: action.status } : u)),
      };
      if (action.status === "Suspended")
        next = {
          ...next,
          listings: next.listings.map((l) =>
            l.ownerId === user.id && l.status === "Live"
              ? { ...l, status: "Removed" as ListingStatus, reason: "Owner account suspended." }
              : l,
          ),
        };
      if (user.id === YOU_ID)
        next = notify(
          next,
          "admin",
          action.status === "Suspended"
            ? "Your demo account is suspended"
            : "Your demo account is active",
          action.status === "Suspended"
            ? "You can browse, but applying, posting and booking are paused."
            : "You can apply, post and book again.",
          "/profile",
          action.at,
        );
      return audit(next, `${user.name} set to ${action.status}`, action.at);
    }
    case "setUserVerified": {
      const user = state.users.find((u) => u.id === action.id);
      return user
        ? audit(
            {
              ...state,
              users: state.users.map((u) =>
                u.id === user.id ? { ...u, verified: action.verified } : u,
              ),
            },
            `${user.name} ${action.verified ? "marked" : "unmarked"} as demo-verified`,
            action.at,
          )
        : state;
    }
    case "setUserRole": {
      const user = state.users.find((u) => u.id === action.id);
      return user
        ? audit(
            {
              ...state,
              users: state.users.map((u) => (u.id === user.id ? { ...u, role: action.role } : u)),
            },
            `${user.name} role changed to ${action.role}`,
            action.at,
          )
        : state;
    }
    case "moderateListing": {
      const listing = state.listings.find((l) => l.id === action.id);
      if (!listing) return state;
      let next: AppState = {
        ...state,
        listings: state.listings.map((l) =>
          l.id === listing.id ? { ...l, status: action.status, reason: action.reason } : l,
        ),
      };
      if (listing.source === "user") {
        const text =
          action.status === "Live"
            ? "is now live."
            : action.status === "Rejected"
              ? `was not approved. ${action.reason}`
              : `was ${action.status.toLowerCase()}. ${action.reason}`;
        next = notify(
          next,
          "admin",
          `Your work post ${action.status === "Live" ? "was approved" : "needs attention"}`,
          `“${listing.title}” ${text}`,
          "/activity",
          action.at,
        );
      }
      return audit(next, `${listing.title} → ${action.status}`, action.at);
    }
    case "setCategoryEnabled": {
      const cat = state.categories.find((c) => c.id === action.id);
      return cat
        ? audit(
            {
              ...state,
              categories: state.categories.map((c) =>
                c.id === cat.id ? { ...c, enabled: action.enabled } : c,
              ),
            },
            `Category “${cat.name}” ${action.enabled ? "enabled" : "hidden"}`,
            action.at,
          )
        : state;
    }
    case "renameCategory": {
      const cat = state.categories.find((c) => c.id === action.id);
      const name = action.name.trim();
      if (
        !cat ||
        !name ||
        state.categories.some((c) => c.id !== cat.id && c.name.toLowerCase() === name.toLowerCase())
      )
        return state;
      return audit(
        {
          ...state,
          categories: state.categories.map((c) => (c.id === cat.id ? { ...c, name } : c)),
          listings: state.listings.map((l) =>
            l.category === cat.name ? { ...l, category: name } : l,
          ),
        },
        `Category “${cat.name}” renamed to “${name}”`,
        action.at,
      );
    }
    case "addCategory": {
      const name = action.name.trim();
      if (!name || state.categories.some((c) => c.name.toLowerCase() === name.toLowerCase()))
        return state;
      return audit(
        {
          ...state,
          categories: [
            ...state.categories,
            { id: action.id, name, enabled: true, source: "community" },
          ],
        },
        `Category “${name}” added`,
        action.at,
      );
    }
    case "resolveSuggestion": {
      const sug = state.suggestions.find((s) => s.id === action.id);
      if (!sug || sug.status !== "Pending") return state;
      const status =
        action.decision === "approve"
          ? "Approved"
          : action.decision === "merge"
            ? "Merged"
            : "Rejected";
      let next: AppState = {
        ...state,
        suggestions: state.suggestions.map((s) =>
          s.id === sug.id
            ? { ...s, status, mergedInto: action.decision === "merge" ? action.mergeInto : "" }
            : s,
        ),
      };
      if (
        status === "Approved" &&
        !next.categories.some((c) => c.name.toLowerCase() === sug.name.toLowerCase())
      )
        next = {
          ...next,
          categories: [
            ...next.categories,
            { id: `cat-${sug.id}`, name: sug.name, enabled: true, source: "community" },
          ],
        };
      if (sug.requestedBy === state.profile.name)
        next = notify(
          next,
          "admin",
          `Category suggestion ${status.toLowerCase()}`,
          status === "Merged"
            ? `“${sug.name}” was merged into ${action.mergeInto}.`
            : `“${sug.name}” was ${status.toLowerCase()}.`,
          "/explore",
          action.at,
        );
      return audit(next, `Suggestion “${sug.name}” ${status.toLowerCase()}`, action.at);
    }
    case "updateBusiness":
      return {
        ...state,
        business: { ...state.business, ...action.patch, photos: [], ready: true },
      };
    case "decideApplicant": {
      const decisions = { ...state.applicantDecisions };
      if (action.decision) decisions[action.key] = action.decision;
      else delete decisions[action.key];
      return { ...state, applicantDecisions: decisions };
    }
    case "submitVerification": {
      if (state.verification?.status === "Submitted" || state.verification?.status === "Approved")
        return state;
      return notify(
        {
          ...state,
          verification: {
            idType: action.idType,
            idLast4: idLast4(action.idNumber),
            nameOnId: cleanText(action.nameOnId, 80),
            status: "Submitted",
            note: "",
            submittedAt: action.at,
            decidedAt: "",
            decidedBy: "",
          },
        },
        "worker",
        "ID check requested",
        "We will call you on your profile number to check your ID.",
        "/worker",
        action.at,
      );
    }
    case "decideVerification": {
      // Demo only. With a server the staff decision happens there and comes back through the sync.
      if (!state.verification || state.verification.status !== "Submitted") return state;
      const approved = action.decision === "approve";
      return audit(
        {
          ...state,
          verification: {
            ...state.verification,
            status: approved ? "Approved" : "Rejected",
            note: action.note,
            decidedAt: action.at,
            decidedBy: "Admin",
          },
          workers: approved
            ? state.workers.map((w) => (w.ownerId === YOU_ID ? { ...w, verified: true } : w))
            : state.workers,
        },
        `ID check ${approved ? "approved" : "rejected"}`,
        action.at,
      );
    }
    case "addStaff":
    case "setStaffActive":
      return state;
    case "answerTicket": {
      const reply = (t: Ticket): Ticket =>
        t.id === action.id
          ? { ...t, status: "Answered", answer: action.answer, answeredAt: action.at }
          : t;
      return audit(
        {
          ...state,
          tickets: state.tickets.map(reply),
          adminTickets: state.adminTickets.map(reply),
        },
        `Support request ${action.id} answered`,
        action.at,
      );
    }
    case "submitTicket":
      if (state.tickets.some((t) => t.id === action.id)) return state;
      return notify(
        {
          ...state,
          tickets: [
            {
              id: action.id,
              subject: action.subject,
              message: action.message,
              at: action.at,
              status: "Received",
            },
            ...state.tickets,
          ],
        },
        "system",
        "Support request saved",
        `“${action.subject}” (demo: no real ticket is sent)`,
        "/support",
        action.at,
      );
    case "updateAdminSettings":
      return audit(
        { ...state, adminSettings: { ...state.adminSettings, ...action.patch } },
        "Platform settings updated",
        action.at,
      );
    default:
      return state;
  }
}

// ---------- Selectors ----------
export const unreadNotificationCount = (s: AppState) =>
  s.notifications.filter((n) => !n.read).length;
export const unreadMessageCount = (s: AppState) =>
  s.conversations.reduce((sum, c) => sum + c.unread, 0);
export const reviewQueueCount = (s: AppState) =>
  s.listings.filter((l) => l.status === "Pending review" || l.status === "Flagged").length;
export const workerQueueCount = (s: AppState) =>
  s.workers.filter((w) => w.status === "Pending review").length;
export const openReportCount = (s: AppState) =>
  s.reports.filter((r) => r.status === "Open" || r.status === "Investigating").length;
export const pendingSuggestionCount = (s: AppState) =>
  s.suggestions.filter((x) => x.status === "Pending").length;
export const enabledCategoryNames = (s: AppState) =>
  s.categories.filter((c) => c.enabled).map((c) => c.name);

const statusOf = (s: AppState, id: string): ListingStatus | undefined =>
  s.listings.find((l) => l.id === id)?.status;
/** Jobs visible to job seekers: approved seed jobs plus the signed-in business's live posts. */
export function visibleJobs(s: AppState): Job[] {
  const seeded = jobs.filter((job) => statusOf(s, job.id) === "Live");
  const own = s.listings
    .filter((l) => l.source === "user" && l.kind === "Job" && l.status === "Live" && l.job)
    .map(jobFromListing(s));
  const legacy = s.listings
    .filter((l) => l.source === "user" && l.kind !== "Job" && l.status === "Live")
    .map((l): Job => ({
      id: l.id,
      title: l.title,
      employer: l.ownerId === YOU_ID ? `${l.owner} (you)` : l.owner,
      location: l.city.includes(",") ? l.city : `${l.city}`,
      salary: l.budget ? `₹${l.budget}` : "Pay to be discussed",
      type: jobTypeForKind(l.workKind ?? ""),
      skills: l.skills ?? [],
      posted: "Just now",
      description: l.description || "A work post created in this demo.",
      art: "event",
      tone: "mint",
      category: l.category,
      ownerListing: l.ownerId === YOU_ID,
      ...(l.employerVerified ? { employerVerified: true } : {}),
    }));
  return [...own, ...legacy, ...seeded];
}
const jobFromListing =
  (s: AppState) =>
  (l: ListingRecord): Job => {
    const j = l.job;
    return {
      id: l.id,
      title: l.title,
      employer: `${l.owner}`,
      location:
        `${l.ownerId === YOU_ID ? s.business.locality : (l.locality ?? "")}, ${l.city}`.replace(
          /^, /,
          "",
        ),
      salary: j?.salary ?? "Pay to be discussed",
      type: j?.jobType ?? "Full-time",
      skills: l.skills ?? [],
      posted: "Just now",
      description: l.description || "",
      art:
        l.category === "Food & restaurants"
          ? "kitchen"
          : l.category === "Delivery"
            ? "delivery"
            : "store",
      tone: "mint",
      category: l.category,
      ownerListing: l.ownerId === YOU_ID,
      ...(l.employerVerified ? { employerVerified: true } : {}),
      ...(l.promotionUntil && l.promotionUntil > new Date().toISOString() && l.promotionTier
        ? { promotionTier: l.promotionTier }
        : {}),
      ...(j
        ? {
            extras: {
              address: j.address,
              mapsUrl: j.mapsUrl,
              hrName: j.hrName,
              hrPhone: j.hrPhone,
              shift: j.shift,
              vacancies: j.vacancies,
              perks: j.perks,
              experience: j.experience,
              interviewDays: j.interviewDays,
              interviewTime: j.interviewTime,
              bring: j.bring,
            },
          }
        : {}),
    };
  };
/** Workers a customer can see: approved profiles only. */
/** The public directory is role-independent. Lead credits affect booking intake, not discoverability. */
export const visibleWorkers = (s: AppState): Worker[] =>
  s.workers.filter((w) => w.status === "Live" && w.accepting && w.leadCredits >= 1);
export const findWorker = (s: AppState, id: string) => s.workers.find((w) => w.id === id);
export const myWorker = (s: AppState) => s.workers.find((w) => w.ownerId === YOU_ID);
export const findJob = (s: AppState, id: string) =>
  [
    ...visibleJobs(s),
    ...jobs.filter((j) => statusOf(s, j.id) !== "Live"),
    ...s.listings
      .filter((l) => l.source === "user" && l.kind === "Job" && l.job)
      .map(jobFromListing(s)),
  ].find((j) => j.id === id);

export const categoryCounts = (s: AppState) =>
  Object.fromEntries(
    s.categories.map((c) => [
      c.name,
      s.listings.filter((l) => l.category === c.name && l.status === "Live").length,
    ]),
  );

/** What the signed-in worker has earned from completed requests. */
export function workerEarnings(s: AppState) {
  const done = s.workRequests.filter((r) => r.status === "Completed");
  return {
    jobs: done.length,
    total: done.reduce((sum, r) => sum + r.payout, 0),
    pending: s.workRequests
      .filter((r) => r.status === "Accepted")
      .reduce((sum, r) => sum + r.payout, 0),
  };
}

/** Unified platform bookings for the admin screen (the signed-in user's own plus seeded others). */
export function allBookings(s: AppState): PlatformBooking[] {
  const mine = s.bookings.map((b): PlatformBooking => ({
    id: b.id,
    customer: s.profile.name,
    service: b.service,
    provider: b.provider,
    date: b.date,
    time: b.time,
    total: b.total,
    status: b.status,
    createdAt: b.createdAt,
    mine: true,
    fee: b.fee,
    advance: b.advance,
    released: b.released,
    commission: b.commission,
    workerId: b.workerId,
    events: b.events,
  }));
  return s.adminLive ? s.platformBookings : [...mine, ...s.platformBookings];
}

export { seedCategoryNames };
