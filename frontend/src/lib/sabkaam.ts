// Static seed data, shared types and pure business rules for the SaaraKaam prototype.
// Everything here is frontend-only demo content: no network, no real accounts.
// Business names and people are invented; any resemblance to a real shop is accidental.

export type JobType = "Full-time" | "Part-time" | "Temporary";

/** Where to go and who to ask for. Shown only after the shop publishes the job. */
export type JobExtras = {
  /** Street address of the actual shop or outlet. */
  address: string;
  /** A validated Google Maps link (optional). */
  mapsUrl: string;
  hrName: string;
  hrPhone: string;
  /** e.g. "Evening shift, 5 PM – 10 PM" */
  shift: string;
  vacancies: number;
  perks: string[];
  experience: string;
  /** e.g. "Mon–Sat" and "11 AM – 5 PM" for walk-in interviews. */
  interviewDays: string;
  interviewTime: string;
  bring: string[];
};

export type Job = {
  id: string;
  title: string;
  employer: string;
  location: string;
  salary: string;
  type: JobType;
  skills: string[];
  posted: string;
  description: string;
  art: ArtKey;
  tone: string;
  category: string;
  ownerListing?: boolean;
  /** The employer's business ID was checked by staff. */
  employerVerified?: boolean;
  /** Active paid promotion: 1 = Hiring now, 2 = Urgent hiring. */
  promotionTier?: number;

  extras?: JobExtras;
};

export type ArtKey =
  | "store"
  | "event"
  | "delivery"
  | "office"
  | "kitchen"
  | "tutor"
  | "photo"
  | "electrician"
  | "cleaning"
  | "plumber"
  | "moving"
  | "painter"
  | "ac"
  | "carpenter"
  | "garden";

const DOCS = ["Aadhaar card", "Passport-size photo", "Previous work proof (if any)"];

export const jobs: Job[] = [
  {
    id: "store-associate",
    title: "Store associate",
    employer: "Orange City Fresh Mart",
    location: "Dharampeth, Nagpur",
    salary: "₹14,000–₹18,000 / mo",
    type: "Full-time",
    skills: ["Customer service", "Billing"],
    posted: "2h ago",
    description:
      "Welcome customers, manage the billing counter and keep shelves tidy. Basic billing or POS experience is a plus; we train freshers.",
    art: "store",
    tone: "mint",
    category: "Retail jobs",
    extras: {
      address: "Shop 4, Laxmi Nagar Square, Dharampeth, Nagpur 440010",
      mapsUrl: "",
      hrName: "Sunil Deshmukh",
      hrPhone: "9000000201",
      shift: "Day shift, 9 AM – 7 PM, 1 weekly off",
      vacancies: 3,
      perks: ["Staff discount", "Festival bonus"],
      experience: "Fresher can apply",
      interviewDays: "Mon – Sat",
      interviewTime: "11 AM – 5 PM",
      bring: DOCS,
    },
  },
  {
    id: "pizza-crew",
    title: "Pizza outlet crew (part-time)",
    employer: "Slice Junction Pizza",
    location: "Sitabuldi, Nagpur",
    salary: "₹90 / hour",
    type: "Part-time",
    skills: ["Food prep", "Teamwork", "Hygiene"],
    posted: "3h ago",
    description:
      "Evening shifts at a busy pizza outlet: dough and topping prep, counter help and packing delivery orders. Students and part-timers welcome; free meal every shift.",
    art: "kitchen",
    tone: "peach",
    category: "Food & restaurants",
    extras: {
      address: "Ground floor, Mount Road, Sitabuldi, Nagpur 440012",
      mapsUrl: "",
      hrName: "Priya Kulkarni (HR)",
      hrPhone: "9000000202",
      shift: "Evening shift, 5 PM – 10 PM, choose 4–6 days a week",
      vacancies: 6,
      perks: ["Free meal every shift", "Incentive on weekends", "Flexible days"],
      experience: "Fresher can apply",
      interviewDays: "Every day",
      interviewTime: "3 PM – 5 PM",
      bring: DOCS,
    },
  },
  {
    id: "delivery-partner",
    title: "Local delivery partner",
    employer: "Green Basket Grocery",
    location: "Manish Nagar, Nagpur",
    salary: "₹18,000–₹24,000 / mo",
    type: "Part-time",
    skills: ["Delivery", "Local routes"],
    posted: "Yesterday",
    description:
      "Deliver neighbourhood grocery orders on a flexible schedule. Routes stay within nearby areas. Own two-wheeler and licence needed.",
    art: "delivery",
    tone: "sky",
    category: "Delivery",
    extras: {
      address: "Plot 12, Manish Nagar Main Road, Nagpur 440015",
      mapsUrl: "",
      hrName: "Rakesh Wankhede",
      hrPhone: "9000000203",
      shift: "Morning 7–11 AM or evening 5–9 PM",
      vacancies: 5,
      perks: ["Petrol allowance", "Weekly payout"],
      experience: "Own bike and driving licence",
      interviewDays: "Mon – Fri",
      interviewTime: "10 AM – 1 PM",
      bring: ["Driving licence", "Aadhaar card", "Bike RC"],
    },
  },
  {
    id: "event-helper",
    title: "Event setup helpers",
    employer: "Shubh Mangal Events",
    location: "Pratap Nagar, Nagpur",
    salary: "₹700 / day",
    type: "Temporary",
    skills: ["Event setup", "Teamwork"],
    posted: "5h ago",
    description:
      "Help the team set up weddings and parties: arranging chairs and tables, decor and guest welcome. Work comes in on weekends.",
    art: "event",
    tone: "peach",
    category: "Events",
    extras: {
      address: "Office 2, Pratap Nagar Chowk, Nagpur 440022",
      mapsUrl: "",
      hrName: "Anil Meshram",
      hrPhone: "9000000204",
      shift: "Event days, 8 AM – 6 PM",
      vacancies: 10,
      perks: ["Lunch provided", "Same-day payment"],
      experience: "Fresher can apply",
      interviewDays: "Mon – Sat",
      interviewTime: "10 AM – 6 PM",
      bring: ["Aadhaar card"],
    },
  },
  {
    id: "cafe-barista",
    title: "Café barista and counter",
    employer: "Chai & Chill Café",
    location: "Baner, Pune",
    salary: "₹15,000–₹19,000 / mo",
    type: "Full-time",
    skills: ["Coffee making", "Customer service"],
    posted: "6h ago",
    description:
      "Make coffee and snacks, handle the counter and keep the café clean. We will train you on the machine.",
    art: "kitchen",
    tone: "lavender",
    category: "Food & restaurants",
    extras: {
      address: "Shop 7, Baner Road, Baner, Pune 411045",
      mapsUrl: "",
      hrName: "Neha Joshi",
      hrPhone: "9000000205",
      shift: "Rotational, 8 hours, 1 weekly off",
      vacancies: 2,
      perks: ["Tips shared", "Staff meal"],
      experience: "Fresher can apply",
      interviewDays: "Tue – Sun",
      interviewTime: "2 PM – 6 PM",
      bring: DOCS,
    },
  },
  {
    id: "office-assistant",
    title: "Office assistant",
    employer: "Northstar Studio",
    location: "Andheri, Mumbai",
    salary: "₹18,000–₹24,000 / mo",
    type: "Full-time",
    skills: ["Organization", "Communication"],
    posted: "Yesterday",
    description:
      "Support a small creative team with visitor coordination, scheduling, courier and everyday office tasks.",
    art: "office",
    tone: "lavender",
    category: "Professional services",
    extras: {
      address: "3rd floor, Link Road, Andheri West, Mumbai 400053",
      mapsUrl: "",
      hrName: "Meera Shah",
      hrPhone: "9000000206",
      shift: "10 AM – 7 PM, Mon – Sat",
      vacancies: 1,
      perks: ["Travel allowance"],
      experience: "6 months in an office",
      interviewDays: "Mon – Fri",
      interviewTime: "3 PM – 6 PM",
      bring: ["Resume", "Aadhaar card"],
    },
  },
  {
    id: "weekend-cook",
    title: "Weekend kitchen assistant",
    employer: "Mango Leaf Restaurant",
    location: "Kothrud, Pune",
    salary: "₹750 / shift",
    type: "Part-time",
    skills: ["Food prep", "Hygiene"],
    posted: "2 days ago",
    description:
      "Assist the kitchen team with preparation and clean-up during busy weekend shifts.",
    art: "kitchen",
    tone: "peach",
    category: "Food & restaurants",
    extras: {
      address: "Opp. Karve Statue, Kothrud, Pune 411038",
      mapsUrl: "",
      hrName: "Sachin More",
      hrPhone: "9000000207",
      shift: "Sat & Sun, 11 AM – 11 PM",
      vacancies: 2,
      perks: ["Meals provided"],
      experience: "Fresher can apply",
      interviewDays: "Thu – Fri",
      interviewTime: "11 AM – 2 PM",
      bring: DOCS,
    },
  },
  {
    id: "maths-tutor",
    title: "Maths tutor, classes 8–10",
    employer: "Bright Steps Learning",
    location: "Jayanagar, Bengaluru",
    salary: "₹400 / hour",
    type: "Part-time",
    skills: ["Mathematics", "Patience"],
    posted: "3 days ago",
    description:
      "Teach small after-school groups. Lesson plans are provided and you choose evenings that suit you.",
    art: "tutor",
    tone: "lavender",
    category: "Education",
    extras: {
      address: "2nd Main, 4th Block, Jayanagar, Bengaluru 560011",
      mapsUrl: "",
      hrName: "Kavitha Rao",
      hrPhone: "9000000208",
      shift: "Evenings, 5 PM – 8 PM",
      vacancies: 2,
      perks: ["Lesson plans provided"],
      experience: "Graduate, teaching interest",
      interviewDays: "Mon – Fri",
      interviewTime: "4 PM – 6 PM",
      bring: ["Resume", "Aadhaar card", "Degree copy"],
    },
  },
  {
    id: "photo-assistant",
    title: "Photography assistant",
    employer: "Lens & Lantern Studio",
    location: "Sadar, Nagpur",
    salary: "₹1,000 / day",
    type: "Temporary",
    skills: ["Lighting", "Equipment care"],
    posted: "3 days ago",
    description:
      "Carry and set up lighting for weekend portrait, product and wedding shoots. You will learn on the job.",
    art: "photo",
    tone: "sky",
    category: "Photography",
    extras: {
      address: "First floor, Sadar Main Road, Nagpur 440001",
      mapsUrl: "",
      hrName: "Vivek Thakre",
      hrPhone: "9000000209",
      shift: "Shoot days, usually weekends",
      vacancies: 2,
      perks: ["Learn from senior photographers"],
      experience: "Fresher can apply",
      interviewDays: "Mon – Sat",
      interviewTime: "12 PM – 6 PM",
      bring: ["Aadhaar card"],
    },
  },
  {
    id: "electrician-helper",
    title: "Electrician's helper",
    employer: "VoltCare Services",
    location: "Wardha Road, Nagpur",
    salary: "₹12,000–₹16,000 / mo",
    type: "Full-time",
    skills: ["Wiring basics", "Safety"],
    posted: "4 days ago",
    description:
      "Assist senior electricians on residential visits. Training in safe working practice is included.",
    art: "electrician",
    tone: "peach",
    category: "Home services",
    extras: {
      address: "Near Khamla Chowk, Wardha Road, Nagpur 440025",
      mapsUrl: "",
      hrName: "Ramesh Gawande",
      hrPhone: "9000000210",
      shift: "9 AM – 6 PM, Mon – Sat",
      vacancies: 2,
      perks: ["Tool kit provided", "Training"],
      experience: "ITI or fresher",
      interviewDays: "Mon – Sat",
      interviewTime: "10 AM – 12 PM",
      bring: ["Aadhaar card", "ITI certificate (if any)"],
    },
  },
  {
    id: "warehouse-packer",
    title: "Packing and dispatch helper",
    employer: "Vidarbha Traders",
    location: "Hingna, Nagpur",
    salary: "₹13,000–₹15,000 / mo",
    type: "Full-time",
    skills: ["Packing", "Stock counting"],
    posted: "5 days ago",
    description: "Pack and label orders and help with loading. Steady work with weekly payout.",
    art: "moving",
    tone: "sky",
    category: "Delivery",
    extras: {
      address: "Plot 31, MIDC Industrial Area, Hingna, Nagpur 440016",
      mapsUrl: "",
      hrName: "Dinesh Pande",
      hrPhone: "9000000211",
      shift: "9 AM – 6 PM",
      vacancies: 8,
      perks: ["Weekly payout", "PF after 6 months"],
      experience: "Fresher can apply",
      interviewDays: "Mon – Sat",
      interviewTime: "9 AM – 12 PM",
      bring: DOCS,
    },
  },
  {
    id: "retail-sales-indore",
    title: "Mobile shop sales executive",
    employer: "Rajwada Mobiles",
    location: "Vijay Nagar, Indore",
    salary: "₹13,000–₹20,000 / mo",
    type: "Full-time",
    skills: ["Sales", "Mobile knowledge"],
    posted: "5 days ago",
    description: "Help customers choose phones and accessories. Incentive on every sale.",
    art: "store",
    tone: "mint",
    category: "Retail jobs",
    extras: {
      address: "Shop 18, Scheme 54, Vijay Nagar, Indore 452010",
      mapsUrl: "",
      hrName: "Amit Jain",
      hrPhone: "9000000212",
      shift: "10 AM – 9 PM, rotational off",
      vacancies: 2,
      perks: ["Sales incentive"],
      experience: "6 months in sales preferred",
      interviewDays: "Mon – Sat",
      interviewTime: "11 AM – 7 PM",
      bring: DOCS,
    },
  },
];

export const categories = [
  "Home services",
  "Cleaning",
  "Repairs",
  "Moving assistance",
  "Retail jobs",
  "Food & restaurants",
  "Accounting",
  "Delivery",
  "Events",
  "Photography",
  "Education",
  "Technology",
  "Professional services",
];

// ---------- Money rules ----------
export const formatINR = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
export const DEFAULT_FEE_PCT = 5;
/** Platform fee in whole rupees for a given percentage (never negative). */
export const platformFeeFor = (price: number, pct = DEFAULT_FEE_PCT) =>
  Math.max(0, Math.round((price * pct) / 100));

// ---------- Validation rules ----------
/** Indian mobile numbers: 10 digits starting 6-9. Accepts spaces or a +91 / 0 prefix. */
export function normalizeIndianMobile(input: string): string | null {
  const compact = input.replace(/[\s-]/g, "");
  // Strip a country or trunk prefix only when what remains is a full 10-digit number, so a real
  // number that happens to begin with 91 (for example 9123456789) is not mistaken for a prefix.
  const digits = /^\+91\d{10}$/.test(compact)
    ? compact.slice(3)
    : /^91\d{10}$/.test(compact)
      ? compact.slice(2)
      : /^0\d{10}$/.test(compact)
        ? compact.slice(1)
        : compact;
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
/** Seed records use 90000xxxxx numbers. They look real but must never be dialled. */
export const isDemoPhone = (phone: string) =>
  /^90000\d{5}$/.test(phone.replace(/\D/g, "").slice(-10));
export const isValidBudget = (input: string) =>
  input.trim() === "" || /^\d{2,7}$/.test(input.trim().replace(/,/g, ""));

// ---------- Helpers ----------
/** An interview invitation from a shop. Everything a candidate needs to actually turn up. */
export type Interview = {
  /** ISO date (YYYY-MM-DD) in the shop's local time. */
  date: string;
  /** 24-hour HH:mm. */
  time: string;
  address: string;
  mapsUrl: string;
  hrName: string;
  hrPhone: string;
  bring: string[];
  /** Short note from the employer. */
  message: string;
  /** The candidate's reply. */
  response: "Pending" | "Confirmed" | "Cannot attend";
};
export type Application = {
  id: string;
  jobId: string;
  title: string;
  employer: string;
  at: string;
  status: ApplicationStatus;
  note: string;
  phone?: string;
  availability?: string;
  expectedPay?: string;
  interview?: Interview;
};
export type ApplicationStatus =
  | "Application sent"
  | "Under review"
  | "Shortlisted"
  | "Interview scheduled"
  | "Hired"
  | "Not selected"
  | "Withdrawn";
export const APPLICATION_FLOW: ApplicationStatus[] = [
  "Application sent",
  "Under review",
  "Shortlisted",
  "Interview scheduled",
  "Hired",
];
export const AVAILABILITY_OPTIONS = [
  "Can join immediately",
  "Within a week",
  "Part-time only (evenings)",
  "Part-time only (weekends)",
  "After exams / notice period",
] as const;
export const nextApplicationStatus = (status: ApplicationStatus): ApplicationStatus => {
  const index = APPLICATION_FLOW.indexOf(status);
  return index >= 0 && index < APPLICATION_FLOW.length - 1
    ? (APPLICATION_FLOW[index + 1] as ApplicationStatus)
    : status;
};

export type ApplicationDetails = { phone?: string; availability?: string; expectedPay?: string };
export function createApplication(
  job: Pick<Job, "id" | "title" | "employer">,
  note = "",
  at = new Date().toISOString(),
  id = `app-${job.id}-${Date.parse(at)}`,
  details: ApplicationDetails = {},
): Application {
  return {
    id,
    jobId: job.id,
    title: job.title,
    employer: job.employer,
    at,
    status: "Application sent",
    note,
    ...(details.phone ? { phone: details.phone } : {}),
    ...(details.availability ? { availability: details.availability } : {}),
    ...(details.expectedPay ? { expectedPay: details.expectedPay } : {}),
  };
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export function timeAgo(iso: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

export const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Map a /hire work kind onto the job type shown in listings. */
export const jobTypeForKind = (kind: string): JobType =>
  kind === "Permanent employee"
    ? "Full-time"
    : kind === "Part-time employee" || kind === "Professional service"
      ? "Part-time"
      : "Temporary";

/** Deterministic pseudo-random generator so charts and seeds are stable between renders. */
export function seededRandom(seed: number) {
  let value = seed % 2147483647;
  if (value <= 0) value += 2147483646;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

/** Rough monthly equivalent of a pay label (the top of any range), so jobs paid per day, shift or hour can be sorted together. */
export function monthlyPay(label: string): number {
  const amounts = (label.match(/\d[\d,]*/g) ?? []).map((value) => Number(value.replace(/,/g, "")));
  const amount = amounts.length ? Math.max(...amounts) : 0;
  if (/\/\s*day/i.test(label)) return amount * 22;
  if (/\/\s*shift/i.test(label)) return amount * 8;
  if (/\/\s*hour/i.test(label)) return amount * 60;
  return amount;
}

/** Reduce a search word to a rough stem so "plumber" finds "Plumbing" and "electrician" finds "Electrical". */
const stem = (word: string) =>
  word.length > 5 ? word.replace(/(ians|ian|ers|er|ing|ers|s)$/, "") : word;
/** True when every word in the query (or its stem) appears in the text. An empty query matches everything. */
export function matchesQuery(text: string, query: string): boolean {
  const haystack = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word) || haystack.includes(stem(word)));
}

/** Distance in km parsed from labels like "2.1 km away · Bengaluru" (Infinity when unknown). */
export const distanceKm = (label: string) => Number(label.match(/([\d.]+)\s*km/)?.[1] ?? Infinity);

export type SampleApplicant = {
  id: string;
  userId?: string;
  name: string;
  headline: string;
  experience: string;
  skills: string[];
};
const NAMES = [
  "Asha Patil",
  "Imran Qureshi",
  "Lakshmi Reddy",
  "Vikram Chauhan",
  "Pooja Nambiar",
  "Sanjay Gowda",
  "Tanvi Kulkarni",
  "Harish Babu",
];
const HEADLINES = [
  "Reliable and punctual",
  "Quick learner, eager to start",
  "Two years of similar work",
  "Available on short notice",
  "Strong with customers",
];
/** Deterministic sample applicants for a listing: invented people, never real data. */
export function sampleApplicants(listingId: string, count = 3): SampleApplicant[] {
  const rand = seededRandom([...listingId].reduce((sum, ch) => sum + ch.charCodeAt(0), 7));
  return Array.from({ length: count }, (_, index) => {
    const name = NAMES[Math.floor(rand() * NAMES.length)] ?? "Asha Patil";
    return {
      id: `${listingId}-ap${index}`,
      name,
      headline: HEADLINES[Math.floor(rand() * HEADLINES.length)] ?? "",
      experience: `${1 + Math.floor(rand() * 5)} yrs experience`,
      skills: ["Communication", "Teamwork", "Punctuality"].slice(0, 2 + Math.floor(rand() * 2)),
    };
  });
}

/**
 * A short, readable reference made from a long id: BK-7QX2M9KD. The same id always gives the same code,
 * so customers, workers and staff can quote it. Prefixes: BK booking, PY payment, CU customer, WK worker.
 */
export function refCode(kind: "BK" | "PY" | "CU" | "WK", id: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < id.length; i++) {
    const c = id.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  const a = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let out = "";
  let n = (BigInt(h1) << 32n) | BigInt(h2);
  for (let i = 0; i < 8; i++) {
    out += a[Number(n & 31n)];
    n >>= 5n;
  }
  return `${kind}-${out}`;
}
