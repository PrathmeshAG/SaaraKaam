// Workers (carpenters, plumbers, photographers…): types, trades, demo seed data and the pure rules
// for travel eligibility, ranking and the "pick for me" choice. No UI, no storage.
// All people, numbers and social handles below are invented demo data.

import { DEFAULT_AREA, areasOf, cityDistanceKm, haversineKm } from "./geo.js";
import { cityForPoint, effectiveRadiusKm, findServiceCity, nearestLiveCity } from "./service-cities.js";
import { distanceDecay, etaLabel, workerPoint } from "./ranking.js";
import type { Flow } from "./flow.js";
import { type ArtKey, matchesQuery } from "./sabkaam.js";

// ---------- Trades ----------
export type TradeKey =
  | "plumber"
  | "electrician"
  | "carpenter"
  | "painter"
  | "photographer"
  | "ac-repair"
  | "cleaner"
  | "mover"
  | "tutor"
  | "cook"
  | "gardener"
  | "event-helper";

export type Trade = {
  key: string;
  label: string;
  /** Hindi and Marathi names, shown when the app language is switched. */
  hi: string;
  mr: string;
  art: ArtKey;
  tone: string;
  /** What the starting price is for: "per visit", "per event"… */
  unit: string;
  /** A one-line promise shown on the category tile. */
  blurb: string;
  /** Words (English + Hinglish) that make a search land on this trade. */
  keywords: RegExp;
  /** Quick problem chips offered in the booking form. */
  problems: string[];
};

export const TRADES: readonly Trade[] = [
  {
    key: "plumber",
    label: "Plumber",
    hi: "प्लंबर",
    mr: "प्लंबर",
    art: "plumber",
    tone: "sky",
    unit: "per visit",
    blurb: "Leaks, taps, drains",
    keywords: /plumb|nal\b|pipe|leak|tap\b|drain|bathroom|tanki|tank\b|geyser/i,
    problems: ["Tap or pipe leak", "Blocked drain", "Toilet or flush repair", "Water tank / motor"],
  },
  {
    key: "electrician",
    label: "Electrician",
    hi: "इलेक्ट्रीशियन",
    mr: "इलेक्ट्रिशियन",
    art: "electrician",
    tone: "peach",
    unit: "per visit",
    blurb: "Wiring, fans, switches",
    keywords: /electric|bijli|wiring|switch|fan\b|inverter|light\b|mcb|meter/i,
    problems: ["Switch / socket repair", "Fan or light fitting", "Wiring fault", "Inverter / MCB"],
  },
  {
    key: "carpenter",
    label: "Carpenter",
    hi: "कारपेंटर",
    mr: "सुतार",
    art: "carpenter",
    tone: "peach",
    unit: "per visit",
    blurb: "Furniture, doors, repairs",
    keywords: /carpent|badhai|sutar|furniture|door\b|wood|sofa|wardrobe|cupboard|almirah/i,
    problems: [
      "Door or window repair",
      "New furniture",
      "Wardrobe / modular",
      "Bed or sofa repair",
    ],
  },
  {
    key: "painter",
    label: "Painter",
    hi: "पेंटर",
    mr: "पेंटर",
    art: "painter",
    tone: "lavender",
    unit: "per day",
    blurb: "Rooms, walls, polish",
    keywords: /paint|rang\b|colour|color|putty|whitewash|polish|waterproof/i,
    problems: ["Full home painting", "Single room", "Putty / wall repair", "Waterproofing"],
  },
  {
    key: "photographer",
    label: "Photographer",
    hi: "फोटोग्राफर",
    mr: "फोटोग्राफर",
    art: "photo",
    tone: "mint",
    unit: "per event",
    blurb: "Weddings, events, shoots",
    keywords: /photo|camera|wedding|shoot|album|video|prewedding|pre-wedding|reel/i,
    problems: [
      "Wedding",
      "Birthday / small event",
      "Product or shop shoot",
      "Pre-wedding / portrait",
    ],
  },
  {
    key: "ac-repair",
    label: "AC & appliance repair",
    hi: "एसी रिपेयर",
    mr: "एसी दुरुस्ती",
    art: "ac",
    tone: "sky",
    unit: "per service",
    blurb: "AC, fridge, washing machine",
    keywords: /\bac\b|air.?con|cooling|fridge|refrigerator|washing machine|cooler|appliance/i,
    problems: ["AC service", "AC not cooling", "Fridge repair", "Washing machine"],
  },
  {
    key: "cleaner",
    label: "Home cleaning",
    hi: "घर की सफाई",
    mr: "घर स्वच्छता",
    art: "cleaning",
    tone: "mint",
    unit: "per home",
    blurb: "Deep clean, kitchen, bathroom",
    keywords: /clean|safai|sofa clean|deep clean|bathroom clean|maid/i,
    problems: ["Deep home clean", "Kitchen clean", "Bathroom clean", "Sofa / carpet clean"],
  },
  {
    key: "mover",
    label: "Packers & movers",
    hi: "पैकर्स और मूवर्स",
    mr: "पॅकर्स आणि मूव्हर्स",
    art: "moving",
    tone: "lavender",
    unit: "per trip",
    blurb: "Shifting and loading",
    keywords: /mover|packer|shift|transport|loading|tempo|relocat/i,
    problems: ["Within the city", "Furniture only", "Full house shifting", "Loading / unloading"],
  },
  {
    key: "tutor",
    label: "Home tutor",
    hi: "होम ट्यूटर",
    mr: "होम ट्यूटर",
    art: "tutor",
    tone: "lavender",
    unit: "per hour",
    blurb: "School subjects, spoken English",
    keywords: /tutor|tuition|teacher|class\b|coaching|maths|science/i,
    problems: ["Classes 1–5", "Classes 6–10", "Class 11–12", "Spoken English"],
  },
  {
    key: "cook",
    label: "Cook & catering",
    hi: "कुक और कैटरिंग",
    mr: "स्वयंपाकी",
    art: "kitchen",
    tone: "peach",
    unit: "per event",
    blurb: "Home cook, party catering",
    keywords: /cook|chef|catering|halwai|tiffin|rasoi/i,
    problems: ["Daily home cook", "Party for 20–50", "Wedding catering", "Tiffin service"],
  },
  {
    key: "gardener",
    label: "Gardener",
    hi: "माली",
    mr: "माळी",
    art: "garden",
    tone: "mint",
    unit: "per visit",
    blurb: "Lawn, plants, terrace garden",
    keywords: /garden|mali\b|plant|lawn|terrace/i,
    problems: [
      "Lawn and plant care",
      "Terrace garden setup",
      "Tree trimming",
      "Monthly maintenance",
    ],
  },
  {
    key: "event-helper",
    label: "Event helpers",
    hi: "इवेंट हेल्पर",
    mr: "इव्हेंट मदतनीस",
    art: "event",
    tone: "peach",
    unit: "per day",
    blurb: "Tent, decor, guest handling",
    keywords: /event|tent|decor|helper|waiter|stage|mandap/i,
    problems: ["Wedding crew", "Decoration setup", "Serving staff", "Stage and sound"],
  },
];

export const TRADE_KEYS = TRADES.map((t) => t.key) as TradeKey[];

// ---------- How big is the job? ----------
export type JobSize = {
  label: string;
  /** What the customer can picture: "table", "bed", "2 BHK flat". */
  hint: string;
  from: number;
  to: number;
  /** Big or unclear work: the worker comes and looks first, then sends a price. */
  visit: boolean;
};
const sz = (label: string, hint: string, from: number, to: number, visit = false): JobSize => ({
  label,
  hint,
  from,
  to,
  visit,
});
export const JOB_SIZES: Record<string, readonly JobSize[]> = {
  plumber: [
    sz("Small fix", "tap, washer, small leak", 250, 600),
    sz("Fitting", "new tap, flush, geyser", 600, 2000),
    sz("Pipe or drain work", "blocked drain, pipe change", 1500, 5000),
    sz("Full bathroom or new plumbing", "renovation, new flat", 8000, 40000, true),
  ],
  electrician: [
    sz("Small fix", "switch, socket, bulb", 250, 700),
    sz("Fan or light fitting", "1 to 3 points", 400, 1500),
    sz("Wiring for one room", "new points, rewiring", 2000, 8000),
    sz("Full house wiring", "new home or full rewire", 15000, 80000, true),
  ],
  carpenter: [
    sz("Small repair", "door, hinge, lock", 350, 1200),
    sz("Table or chair", "one piece of furniture", 3000, 10000),
    sz("Bed or wardrobe", "large single piece", 8000, 30000),
    sz("Full home furniture", "kitchen, wardrobes, beds", 60000, 400000, true),
  ],
  painter: [
    sz("Touch-up or one wall", "small area", 1500, 4000),
    sz("One room", "walls and ceiling", 6000, 15000),
    sz("2 to 3 BHK flat", "full interior", 25000, 80000, true),
    sz("Full house or shop", "inside and outside", 60000, 250000, true),
  ],
  photographer: [
    sz("Portrait or product shoot", "1 to 2 hours", 3500, 8000),
    sz("Birthday or small event", "up to 4 hours", 6000, 15000),
    sz("Wedding or multi-day event", "full coverage, album", 40000, 200000, true),
  ],
  "ac-repair": [
    sz("Check or gas top-up", "one AC", 400, 1500),
    sz("Service and cleaning", "one AC", 600, 1200),
    sz("Install or uninstall", "one AC", 1500, 3500),
    sz("Several ACs or office", "3 or more units", 5000, 25000, true),
  ],
  cleaner: [
    sz("1 BHK", "deep clean", 1200, 2500),
    sz("2 BHK", "deep clean", 2000, 4000),
    sz("3 BHK or bungalow", "deep clean", 3500, 8000),
    sz("Shop, office or after construction", "large or very dirty", 5000, 25000, true),
  ],
  mover: [
    sz("A few items", "mini truck", 1800, 3500),
    sz("1 BHK shifting", "packing and loading", 4000, 9000),
    sz("2 to 3 BHK shifting", "packing and loading", 8000, 18000),
    sz("Another city or full shop", "long distance", 20000, 80000, true),
  ],
  tutor: [
    sz("Trial class", "one hour", 400, 800),
    sz("Monthly classes", "3 classes a week", 4000, 9000),
    sz("Exam crash course", "daily classes", 8000, 25000),
  ],
  cook: [
    sz("Small party", "up to 10 people", 1500, 4000),
    sz("Medium event", "20 to 50 people", 4000, 15000),
    sz("Large event", "100 or more people", 20000, 150000, true),
  ],
  gardener: [
    sz("One-time trim", "plants and lawn", 300, 900),
    sz("Lawn and plant care", "regular visit", 800, 2500),
    sz("Terrace garden setup", "plants, pots, soil", 4000, 20000, true),
  ],
  "event-helper": [
    sz("2 to 4 helpers", "half day", 1400, 3500),
    sz("Wedding crew", "full day", 5000, 20000),
    sz("Large event", "tent, stage, crowd", 20000, 100000, true),
  ],
};
export const sizesOf = (key: string): readonly JobSize[] => JOB_SIZES[key] ?? [];
/** Work a worker can tick, one list per size card of the trade (same order as JOB_SIZES). */
export const WORK_TYPES: Record<string, string[][]> = {
  "plumber": [
    [
      "Tap repair",
      "Tap washer change",
      "Small pipe leak",
      "Shower repair"
    ],
    [
      "New tap fitting",
      "Flush tank repair",
      "Geyser fitting",
      "Wash basin or sink fitting",
      "Water motor fitting"
    ],
    [
      "Blocked drain",
      "Pipe replacement",
      "Water tank work",
      "Underground leak"
    ],
    [
      "New bathroom plumbing",
      "Bathroom renovation",
      "New flat plumbing"
    ]
  ],
  "electrician": [
    [
      "Switch or socket repair",
      "Bulb or tube light",
      "MCB or fuse repair",
      "Doorbell"
    ],
    [
      "Ceiling fan fitting",
      "Light fitting",
      "Inverter fitting",
      "Geyser wiring"
    ],
    [
      "New electric points",
      "Room rewiring",
      "Fault finding"
    ],
    [
      "Full house wiring",
      "New home wiring",
      "Meter board work"
    ]
  ],
  "carpenter": [
    [
      "Door repair",
      "Window repair",
      "Hinge or handle",
      "Lock fitting"
    ],
    [
      "New table",
      "New chair",
      "Shelf fitting",
      "Furniture polish"
    ],
    [
      "New bed",
      "New wardrobe",
      "Bed or sofa repair"
    ],
    [
      "Modular kitchen",
      "Full home furniture",
      "Office furniture"
    ]
  ],
  "painter": [
    [
      "Wall touch-up",
      "Single wall",
      "Door or grill paint"
    ],
    [
      "Single room painting",
      "Putty and wall repair",
      "Texture or design wall"
    ],
    [
      "2 to 3 BHK painting",
      "Interior painting"
    ],
    [
      "Exterior painting",
      "Full house painting",
      "Waterproofing"
    ]
  ],
  "photographer": [
    [
      "Portrait shoot",
      "Product shoot",
      "Shop photos"
    ],
    [
      "Birthday shoot",
      "Baby shoot",
      "Small event"
    ],
    [
      "Wedding photography",
      "Pre-wedding shoot",
      "Wedding video",
      "Drone shoot"
    ]
  ],
  "ac-repair": [
    [
      "AC check",
      "AC not cooling",
      "Gas top-up",
      "Fridge repair",
      "Washing machine repair"
    ],
    [
      "AC service",
      "AC deep cleaning"
    ],
    [
      "AC installation",
      "AC uninstallation"
    ],
    [
      "Several ACs",
      "Office AC maintenance"
    ]
  ],
  "cleaner": [
    [
      "1 BHK cleaning",
      "Bathroom cleaning",
      "Kitchen cleaning"
    ],
    [
      "2 BHK cleaning",
      "Sofa or carpet cleaning"
    ],
    [
      "3 BHK cleaning",
      "Bungalow cleaning"
    ],
    [
      "Shop or office cleaning",
      "After-construction cleaning"
    ]
  ],
  "mover": [
    [
      "Few items",
      "Furniture only",
      "Loading and unloading"
    ],
    [
      "1 BHK shifting",
      "Packing service"
    ],
    [
      "2 to 3 BHK shifting",
      "Within-city shifting"
    ],
    [
      "Another city shifting",
      "Office or shop shifting"
    ]
  ],
  "tutor": [
    [
      "Trial class",
      "Doubt solving"
    ],
    [
      "Classes 1 to 5",
      "Classes 6 to 10",
      "Spoken English",
      "Monthly classes"
    ],
    [
      "Classes 11 and 12",
      "Exam crash course"
    ]
  ],
  "cook": [
    [
      "Daily home cook",
      "Tiffin service",
      "Small party"
    ],
    [
      "Birthday food",
      "Party for 20 to 50"
    ],
    [
      "Wedding catering",
      "Large event food"
    ]
  ],
  "gardener": [
    [
      "Plant trimming",
      "Lawn cutting",
      "One-time cleanup"
    ],
    [
      "Lawn care",
      "Plant care",
      "Monthly maintenance",
      "Tree trimming"
    ],
    [
      "Terrace garden setup",
      "New garden setup"
    ]
  ],
  "event-helper": [
    [
      "Serving staff",
      "Small event helpers",
      "Loading help"
    ],
    [
      "Wedding crew",
      "Decoration setup"
    ],
    [
      "Stage and sound",
      "Tent setup",
      "Crowd management"
    ]
  ]
};

/** Choices saved before work types existed, mapped to the new names. */
const OLD_WORK_NAMES: Record<string, Record<string, string[]>> = {
  "plumber": {
    "Tap or pipe leak": [
      "Tap repair",
      "Small pipe leak"
    ],
    "Blocked drain": [
      "Blocked drain"
    ],
    "Toilet or flush repair": [
      "Flush tank repair"
    ],
    "Water tank / motor": [
      "Water tank work",
      "Water motor fitting"
    ]
  },
  "electrician": {
    "Switch / socket repair": [
      "Switch or socket repair"
    ],
    "Fan or light fitting": [
      "Ceiling fan fitting",
      "Light fitting"
    ],
    "Wiring fault": [
      "Fault finding"
    ],
    "Inverter / MCB": [
      "Inverter fitting",
      "MCB or fuse repair"
    ]
  },
  "carpenter": {
    "Door or window repair": [
      "Door repair",
      "Window repair"
    ],
    "New furniture": [
      "New table",
      "New chair"
    ],
    "Wardrobe / modular": [
      "New wardrobe",
      "Modular kitchen"
    ],
    "Bed or sofa repair": [
      "Bed or sofa repair"
    ]
  },
  "painter": {
    "Full home painting": [
      "Full house painting"
    ],
    "Single room": [
      "Single room painting"
    ],
    "Putty / wall repair": [
      "Putty and wall repair"
    ],
    "Waterproofing": [
      "Waterproofing"
    ]
  },
  "photographer": {
    "Wedding": [
      "Wedding photography"
    ],
    "Birthday / small event": [
      "Birthday shoot",
      "Small event"
    ],
    "Product or shop shoot": [
      "Product shoot",
      "Shop photos"
    ],
    "Pre-wedding / portrait": [
      "Pre-wedding shoot",
      "Portrait shoot"
    ]
  },
  "ac-repair": {
    "AC service": [
      "AC service"
    ],
    "AC not cooling": [
      "AC not cooling"
    ],
    "Fridge repair": [
      "Fridge repair"
    ],
    "Washing machine": [
      "Washing machine repair"
    ]
  },
  "cleaner": {
    "Deep home clean": [
      "1 BHK cleaning",
      "2 BHK cleaning",
      "3 BHK cleaning"
    ],
    "Kitchen clean": [
      "Kitchen cleaning"
    ],
    "Bathroom clean": [
      "Bathroom cleaning"
    ],
    "Sofa / carpet clean": [
      "Sofa or carpet cleaning"
    ]
  },
  "mover": {
    "Within the city": [
      "Within-city shifting"
    ],
    "Furniture only": [
      "Furniture only"
    ],
    "Full house shifting": [
      "1 BHK shifting",
      "2 to 3 BHK shifting"
    ],
    "Loading / unloading": [
      "Loading and unloading"
    ]
  },
  "tutor": {
    "Classes 1–5": [
      "Classes 1 to 5"
    ],
    "Classes 6–10": [
      "Classes 6 to 10"
    ],
    "Class 11–12": [
      "Classes 11 and 12"
    ],
    "Spoken English": [
      "Spoken English"
    ]
  },
  "cook": {
    "Daily home cook": [
      "Daily home cook"
    ],
    "Party for 20–50": [
      "Party for 20 to 50"
    ],
    "Wedding catering": [
      "Wedding catering"
    ],
    "Tiffin service": [
      "Tiffin service"
    ]
  },
  "gardener": {
    "Lawn and plant care": [
      "Lawn care",
      "Plant care"
    ],
    "Terrace garden setup": [
      "Terrace garden setup"
    ],
    "Tree trimming": [
      "Tree trimming"
    ],
    "Monthly maintenance": [
      "Monthly maintenance"
    ]
  },
  "event-helper": {
    "Wedding crew": [
      "Wedding crew"
    ],
    "Decoration setup": [
      "Decoration setup"
    ],
    "Serving staff": [
      "Serving staff"
    ],
    "Stage and sound": [
      "Stage and sound"
    ]
  }
};

export const WORK_LEVELS = ["Small", "Medium", "Large", "Major"] as const;
export const MAX_WORK_TYPES = 30;
/** Tag colours for the four levels, in order. */
export const LEVEL_COLOURS = ["bg-emerald-100 text-emerald-800", "bg-sky-100 text-sky-800", "bg-amber-100 text-amber-900", "bg-violet-100 text-violet-800"];

export const upgradeWorkTypes = (trade: string, skills: string[]): string[] =>
  [...new Set(skills.flatMap((s) => OLD_WORK_NAMES[trade]?.[s] ?? [s]))].slice(0, MAX_WORK_TYPES);

/** The size card a piece of work belongs to. Work typed by the worker uses the level they picked. */
export const workLevel = (trade: string, name: string, custom?: Record<string, number>): number => {
  const known = WORK_TYPES[trade]?.findIndex((list) => list.includes(name)) ?? -1;
  return known >= 0 ? known : (custom?.[name] ?? 0);
};

/**
 * The cards a customer sees for one worker: only those with work the worker ticked, listing that work.
 * A profile with nothing we recognise (not updated yet) keeps every card, so it can still be booked.
 */
export function workerSizes(trade: string, w: { skills?: string[] | undefined; workLevels?: Record<string, number> | undefined }): readonly JobSize[] {
  const all = sizesOf(trade);
  const chosen = upgradeWorkTypes(trade, w.skills ?? []);
  const recognised = chosen.some((s) => WORK_TYPES[trade]?.some((list) => list.includes(s)) || w.workLevels?.[s] !== undefined);
  if (!recognised) return all;
  return all.flatMap((size, i) => {
    const mine = chosen.filter((s) => Math.min(workLevel(trade, s, w.workLevels), all.length - 1) === i);
    return mine.length ? [{ ...size, hint: mine.join(", ") }] : [];
  });
}

/** How many words of a search match the work a worker ticked. Used to list that worker first. */
export function workScore(w: { trade: string; skills: string[] }, query: string): number {
  const text = upgradeWorkTypes(w.trade, w.skills).join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).filter((word) => word.length > 2 && text.includes(word)).length;
}

/** Stable key shared by Settings inputs and customer-facing work cards. */
export const jobPriceKey = (size: Pick<JobSize, "label">): string =>
  size.label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const workerJobPrice = (worker: Pick<Worker, "jobPrices">, size: Pick<JobSize, "label">): number | null => {
  const value = worker.jobPrices?.[jobPriceKey(size)];
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 100_000 ? value : null;
};

export const tradeOf = (key: string): Trade | undefined => TRADES.find((t) => t.key === key);
export const isTradeKey = (key: string): key is TradeKey => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key);
/** Finds the trade a free-text search is about ("nal leak", "bijli wala"). */
export const tradeFromText = (text: string): Trade | undefined =>
  text.trim() ? TRADES.find((t) => t.keywords.test(text)) : undefined;

// ---------- Worker model ----------
export type TravelMode = "local" | "nearby" | "anywhere";
export type Travel = {
  mode: TravelMode;
  /** How far the worker goes inside their own city. */
  localRadiusKm: number;
  /** For "nearby": the farthest city they will go to (straight-line km between city centres). */
  maxTripKm: number;
  /** Outstation work is only taken above this order value. */
  minOutstationOrder: number;
  /** Who pays for travel/stay, in the worker's words. */
  outstationNote: string;
};
export type WorkerContact = {
  phone: string;
  whatsapp: string;
  instagram: string;
  facebook: string;
  allowCall: boolean;
  allowSms: boolean;
  allowWhatsapp: boolean;
};
export type NotifyPrefs = {
  push: boolean;
  whatsapp: boolean;
  telegram: boolean;
  sms: boolean;
};
export type PriceTier = { label: string; from: number };
export type WorkerStatus = "Live" | "Pending review" | "Rejected" | "Suspended";
export type Worker = {
  id: string;
  ownerId: string;
  name: string;
  /** Date of birth collected for worker age eligibility; ISO yyyy-mm-dd. */
  dateOfBirth?: string;
  trade: TradeKey;
  headline: string;
  bio: string;
  city: string;
  area: string;
  /** Private worker home pin. Public API responses intentionally omit these fields. */
  lat?: number | undefined;
  lng?: number | undefined;
  /** Ephemeral server-calculated discovery metadata; never saved to the worker document. */
  matchDistanceKm?: number | undefined;
  matchKind?: "local" | "outstation" | undefined;
  matchMinOrder?: number | undefined;
  experienceYears: number;
  languages: string[];
  skills: string[];
  /** Size card (0 to 3) for work the worker typed in themselves. */
  workLevels?: Record<string, number> | undefined;
  /** Legacy compatibility field; not used as a customer-facing starting price. */
  price: number;
  /** Worker-entered starting prices keyed by stable work-card slug. */
  jobPrices?: Record<string, number> | undefined;
  /** Full-day rate, 0 when the worker does not quote one. */
  dayRate: number;
  /** Worker-selected visit fee in rupees. 0 = free visit. Missing = platform-calculated from experience, rating and reliability. */
  visitFee?: number | undefined;
  /** Other prices the worker wants to show, for example "20 to 50 people" from ₹10,000. The card shows the lowest as "Start from". */
  priceTiers?: PriceTier[] | undefined;
  /** Work that went wrong because of the worker: no-shows and complaints decided for the customer. An unanswered request does not count. Set by the server, never by the form. */
  failedJobs?: number | undefined;
  rating: number;
  reviews: number;
  jobsDone: number;
  /** Free visit slots consumed when the customer confirms arrival with the visit code. */
  freeVisitsUsed?: number | undefined;
  /** Typical minutes to answer a request. */
  responseMins: number;
  verified: boolean;
  /** Worker has switched "taking bookings" on. */
  accepting: boolean;
  availableToday: boolean;
  workingDays: string;
  hours: string;
  /** Calendar days (YYYY-MM-DD) the worker has blocked, for example a wedding or a trip. */
  busyDates: string[];
  /** Snooze: the worker is out (bath, meal, on a ladder) until this time. Empty when not snoozed. */
  busyUntil: string;
  /** Neighbourhoods inside the city the worker goes to. Empty means anywhere in the city. */
  serviceAreas: string[];
  /** Pro listing is paid until this time. Empty when not subscribed. */
  proUntil: string;
  /** The customer plan bought last: mistri, karigar or ustaad. Its perks last while planLeft is above 0. */
  plan?: string | undefined;
  /** Customers still left in the plan that is running. Perks end when this reaches 0. */
  planLeft?: number | undefined;
  /** Booked visits the worker did not turn up for. Three pause the profile. */
  noShows?: number | undefined;
  /** When the worker last cancelled accepted bookings (newest last, at most 10). Private: the team sees a pattern, the public does not. */
  recentCancels?: string[] | undefined;
  /** Legacy stored recording retained for compatibility; never exposed or edited by the app. */
  voiceIntro?: string | undefined;
  /** Takes "Abhi chahiye" (urgent) jobs when on duty. */
  acceptsUrgent: boolean;
  /** Own choice to get urgent jobs from 11 PM to 1 AM. Used only for ID-verified workers. */
  acceptsNight?: boolean | undefined;
  /** Customers the worker can still take. One is free, then ₹100 buys five. */
  leadCredits: number;
  travel: Travel;
  contact: WorkerContact;
  notify: NotifyPrefs;
  /** Compressed JPEG data URLs the worker uploaded. Seed workers use illustrations instead. */
  portfolio: string[];
  photo: string;
  status: WorkerStatus;
  reason: string;
  createdAt: string;
  source: "seed" | "user";
};

export const LANGUAGES = [
  "Hindi",
  "Marathi",
  "English",
  "Gujarati",
  "Telugu",
  "Kannada",
  "Urdu",
] as const;
export const WEEKDAY_OPTIONS = ["Mon – Sat", "Every day", "Mon – Fri", "Weekends only"] as const;
export const HOURS_OPTIONS = [
  "8 AM – 8 PM",
  "9 AM – 6 PM",
  "10 AM – 9 PM",
  "Any time (call first)",
] as const;

/** Working hours can be any whole hours between these two, or any time of day. */
export const ANY_HOURS = "Any time (call first)";
const hourLabel = (h: number) => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? "AM" : "PM"}`;
export const FIRST_WORK_HOUR = 5;
/** 25 is 1 AM of the next day, so that night workers can say so. */
export const LAST_WORK_HOUR = 25;
/** The hours a worker can pick, 5 AM to 11 PM, as { value: 9, label: "9 AM" }. */
export const WORK_HOURS = Array.from({ length: LAST_WORK_HOUR - FIRST_WORK_HOUR + 1 }, (_, i) => ({
  value: FIRST_WORK_HOUR + i,
  label: hourLabel(FIRST_WORK_HOUR + i),
}));
/** (9, 18) → "9 AM – 6 PM", the text stored on the worker and read by the schedule code. */
export const formatHours = (from: number, to: number) => `${hourLabel(from)} – ${hourLabel(to)}`;
/** "9 AM – 6 PM" → { from: 9, to: 18 }. Anything else, such as "Any time (call first)", gives null. */
export function splitHours(text: string): { from: number; to: number } | null {
  const m = /^(\d{1,2}) (AM|PM) – (\d{1,2}) (AM|PM)$/.exec(text.trim());
  if (!m) return null;
  const at = (h: string, ap: string) => (Number(h) % 12) + (ap === "PM" ? 12 : 0);
  const from = at(m[1] ?? "0", m[2] ?? "AM");
  let to = at(m[3] ?? "0", m[4] ?? "PM");
  if (to <= from) to += 24; // ends after midnight
  return { from, to };
}
/** True for "Any time (call first)" or a same-day range from 5 AM to 1 AM, such as "7 AM – 9 PM". */
export function isValidHours(text: string): boolean {
  if (text === ANY_HOURS) return true;
  const r = splitHours(text);
  return !!r && r.from >= FIRST_WORK_HOUR && r.to <= LAST_WORK_HOUR && r.to > r.from;
}

export const DEFAULT_TRAVEL: Travel = {
  mode: "local",
  localRadiusKm: 10,
  maxTripKm: 0,
  minOutstationOrder: 0,
  outstationNote: "",
};
export const DEFAULT_NOTIFY: NotifyPrefs = {
  push: true,
  whatsapp: true,
  telegram: false,
  sms: false,
};

// ---------- Travel eligibility ----------
export type Serveability = {
  ok: boolean;
  kind: "local" | "outstation" | "none";
  /** True when the estimate is below the outstation minimum; informational, not a travel block. */
  needsBudget: boolean;
  distanceKm: number | null;
  minOrder: number;
  /** A plain sentence for the customer. */
  message: string;
};

/**
 * Can this worker travel to `city` for an order of roughly `budget` rupees?
 * Local-only and travel-distance rules determine eligibility. The outstation minimum is informational
 * and is confirmed separately by the customer; `needsBudget` flags an estimate below that minimum.
 */
export function serveability(worker: Worker, city: string, budget = 0, _area = ""): Serveability {
  // Only a customer-entered booking budget affects outstation eligibility.
  const { travel } = worker;
  if (worker.city.toLowerCase() === city.trim().toLowerCase()) {
    return {
      ok: true,
      kind: "local",
      needsBudget: false,
      distanceKm: 0,
      minOrder: 0,
      message: `Works in ${worker.city}, goes up to ${travel.localRadiusKm} km`,
    };
  }
  const distanceKm = cityDistanceKm(worker.city, city);
  const none = (message: string): Serveability => ({
    ok: false,
    kind: "none",
    needsBudget: false,
    distanceKm,
    minOrder: travel.minOutstationOrder,
    message,
  });
  if (travel.mode === "local")
    return none(`${worker.name.split(" ")[0]} works only in ${worker.city} and does not travel.`);
  if (distanceKm === null)
    return none(`${worker.name.split(" ")[0]} cannot confirm travel to ${city} yet.`);
  if (travel.mode === "nearby" && distanceKm > travel.maxTripKm)
    return none(
      `${city} is about ${distanceKm} km away. ${worker.name.split(" ")[0]} travels up to ${travel.maxTripKm} km.`,
    );
  const need = travel.minOutstationOrder;
  if (budget < need)
    return {
      ok: true,
      kind: "outstation",
      needsBudget: true,
      distanceKm,
      minOrder: need,
      message: `${worker.name.split(" ")[0]} takes outstation orders for ${city} of ₹${need.toLocaleString("en-IN")} or more.`,
    };
  return {
    ok: true,
    kind: "outstation",
    needsBudget: false,
    distanceKm,
    minOrder: need,
    message: travel.outstationNote || `Will travel to ${city} (about ${distanceKm} km)`,
  };
}


/** Pin-based worker eligibility. Legacy profiles without a home pin keep city-based matching. */
export function serveabilityAtPoint(
  worker: Worker,
  point: { lat: number; lng: number },
  budget = 0,
  city = "",
  area = "",
): Serveability {
  const safeWorker = {
    ...worker,
    travel: worker.travel ?? { mode: "local" as const, localRadiusKm: 10, maxTripKm: 0, minOutstationOrder: 0, outstationNote: "" },
  };
  if (typeof safeWorker.lat !== "number" || typeof safeWorker.lng !== "number") {
    const legacyFit = serveability(safeWorker, city, budget, area);
    // Same-city legacy workers remain discoverable, but their actual distance is unknown.
    if (legacyFit.ok && city.trim().toLowerCase() === safeWorker.city.trim().toLowerCase())
      return { ...legacyFit, distanceKm: null };
    return legacyFit;
  }
  const distanceKm = haversineKm(point, { lat: safeWorker.lat, lng: safeWorker.lng });
  const rounded = Math.max(0, Math.round(distanceKm));
  const first = safeWorker.name.split(" ")[0] ?? "This worker";
  const need = Math.max(0, safeWorker.travel.minOutstationOrder || 0);
  const none = (message: string): Serveability => ({
    ok: false, kind: "none", needsBudget: false, distanceKm: rounded, minOrder: need, message,
  });
  // Local work follows the city rules: a worker's radius never goes past their city's limit, and the
  // customer's spot must be inside the same live city. A worker from Katol is not "local" in Nagpur.
  const radius = effectiveRadiusKm(safeWorker.travel.localRadiusKm, safeWorker.city);
  const here = cityForPoint(point);
  const home = findServiceCity(safeWorker.city);
  if (distanceKm <= radius && here && (!home || home.slug === here.city.slug)) {
    return {
      ok: true, kind: "local", needsBudget: false, distanceKm: rounded, minOrder: 0,
      message: `${first} works within ${radius} km of home.`,
    };
  }
  if (safeWorker.travel.mode === "local") {
    if (distanceKm <= radius && !here) {
      const near = nearestLiveCity(point);
      return none(`SaaraKaam is not live at this address yet.${near ? ` The nearest live city is ${near.city.name}.` : ""}`);
    }
    if (distanceKm <= radius && home) return none(`${first} works only in ${home.name}.`);
    return none(`${first} works within ${radius} km of home.`);
  }
  if (safeWorker.travel.mode === "nearby" && distanceKm > safeWorker.travel.maxTripKm)
    return none(`${first} travels up to ${safeWorker.travel.maxTripKm} km from home.`);
  if (budget < need) {
    return { ok: true, kind: "outstation", needsBudget: true, distanceKm: rounded, minOrder: need,
      message: `${first} accepts this distance for orders of ₹${need.toLocaleString("en-IN")} or more.` };
  }
  return { ok: true, kind: "outstation", needsBudget: false, distanceKm: rounded, minOrder: need,
    message: `${first} travels here for orders of ₹${need.toLocaleString("en-IN")} or more.` };
}

/** Short label for cards: "Local only", "Travels within 150 km", "Travels anywhere". */
export function travelLabel(travel: Travel): string {
  if (travel.mode === "local") return "Local only";
  if (travel.mode === "nearby") return `Travels up to ${travel.maxTripKm} km`;
  return "Travels anywhere";
}

// ---------- Ranking ----------
/** Prior used to damp tiny-sample ratings: a 5.0 from 1 review should not outrank a 4.8 from 120. */
const PRIOR_RATING = 4.2;
const PRIOR_WEIGHT = 10;
export const adjustedRating = (w: Pick<Worker, "rating" | "reviews">) =>
  (w.rating * w.reviews + PRIOR_RATING * PRIOR_WEIGHT) / (w.reviews + PRIOR_WEIGHT);

/** A worker with little history on the platform. They get a guaranteed share of the list so good newcomers get first jobs. */
export const isNewWorker = (w: Pick<Worker, "jobsDone" | "reviews">) =>
  w.jobsDone < 15 && w.reviews < 10;
type PlanFields = Pick<Worker, "proUntil" | "plan" | "planLeft">;
const PLAN_TIER: Record<string, number> = { mistri: 1, karigar: 2, ustaad: 3 };
/** 0 when no plan is running, else 1 (Mistri), 2 (Karigar) or 3 (Ustaad). A plan runs until its customers are used. */
export const planTier = (w: Pick<Worker, "plan" | "planLeft">): number =>
  (w.planLeft ?? 0) > 0 ? (PLAN_TIER[w.plan ?? ""] ?? 0) : 0;
/** Full unlock: Instagram and Facebook, 10 work photos, Pro badge. Karigar and Ustaad plans (or an older Pro subscription). */
export const isPro = (w: PlanFields, now: Date = new Date()) =>
  (Boolean(w.proUntil) && new Date(w.proUntil).getTime() > now.getTime()) || planTier(w) >= 2;
/**
 * After a customer is used: the plan's perks last until its customers are used, and the free customer goes first.
 * Returns only the fields to change (none while the free customer is being used).
 */
export const planAfterCredits = (
  w: Pick<Worker, "plan" | "planLeft">,
  credits: number,
): { planLeft?: number; plan?: string } => {
  if ((w.planLeft ?? 0) <= credits) return {};
  return credits === 0 ? { planLeft: 0, plan: "" } : { planLeft: credits };
};
/** Ustaad: premium tag and priority placement near the top of the list. */
export const isPremium = (w: Pick<Worker, "plan" | "planLeft">) => planTier(w) >= 3;
/** Work photos a worker may show: 5 for everyone, 10 with Pro. */
export const FREE_WORK_PHOTOS = 5;
export const PRO_WORK_PHOTOS = 10;
export const workPhotoLimit = (w: PlanFields, now: Date = new Date()) =>
  isPro(w, now) ? PRO_WORK_PHOTOS : FREE_WORK_PHOTOS;
/** Instagram and Facebook links are a Pro feature. */
export const canShowSocial = (w: PlanFields, now: Date = new Date()) => isPro(w, now);
/** Legacy neighbourhood preferences are retained but never restrict discovery or booking. */
export const servesArea = (_w: Pick<Worker, "serviceAreas" | "area">, _area: string) => true;
/**
 * The platform calculates a visit charge from a ₹50 base, experience and rating,
 * with reliability reducing the quality bonuses. Distance is used for matching only.
 */
export const MIN_VISIT_FEE = 50;
export const MAX_VISIT_FEE = 200;
export const DEFAULT_VISIT_FEE = MIN_VISIT_FEE;
const roundTo10 = (n: number) => Math.round(n / 10) * 10;
const clampVisit = (n: number) => Math.min(MAX_VISIT_FEE, Math.max(MIN_VISIT_FEE, roundTo10(n)));

export type VisitParts = {
  base: number;
  experience: number;
  rating: number;
  reliability: number;
  total: number;
};
type VisitProfile = Pick<Worker, "rating" | "reviews" | "jobsDone"> & {
  visitFee?: number | undefined;
  failedJobs?: number | undefined;
};
/**
 * The parts of the automatic visit charge, so staff and workers can see why it is what it is.
 * - Base is ₹50 for every worker.
 * - Established workers can earn up to ₹75 for experience (reached at 100 jobs) and ₹75 for adjusted rating.
 * - Failed jobs reduce both bonuses using the existing reliability rule.
 * - Distance never changes the visit charge; it remains available for matching and ranking.
 * - The total remains subject to the platform's ₹50 minimum and ₹200 cap.
 */
export function visitParts(w: VisitProfile): VisitParts {
  const veteran = !isNewWorker(w);
  const exp = veteran ? Math.min(75, Math.round(Math.log10(1 + w.jobsDone) * 37.5)) : 0;
  const rate = Math.min(75, Math.max(0, Math.round(((adjustedRating(w) - 4.2) / 0.7) * 75)));
  const failed = w.failedJobs ?? 0;
  const tried = w.jobsDone + failed;
  const success = tried < 5 ? 1 : w.jobsDone / tried;
  const keep = success >= 0.95 ? 1 : success <= 0.7 ? 0 : (success - 0.7) / 0.25;
  const experience = Math.round(exp * keep);
  const rating = veteran ? Math.round(rate * keep) : 0;
  const reliability = exp + rate - experience - rating;
  const total = clampVisit(DEFAULT_VISIT_FEE + experience + rating);
  return {
    base: DEFAULT_VISIT_FEE,
    experience,
    rating,
    reliability: -reliability,
    total,
  };
}
/**
 * The visit charge is always the platform's own calculation. Workers can no longer set a fee,
 * so an older saved `visitFee` is ignored and cannot quietly hold the charge down.
 */
export const visitCharge = (w: VisitProfile) => visitParts(w).total;
/** A worker's first visits are free until the server-confirmed arrival allowance is used. */
export const isFreeVisit = (w: Pick<Worker, "jobsDone" | "freeVisitsUsed">, newWorkerVisits: number) =>
  (w.freeVisitsUsed ?? w.jobsDone) < newWorkerVisits;
/** What the customer pays the worker for the visit itself. */
export const visitFor = (
  w: Pick<Worker, "rating" | "reviews" | "jobsDone" | "freeVisitsUsed"> & {
    visitFee?: number | undefined;
    failedJobs?: number | undefined;
  },
  newWorkerVisits: number,
) => (isFreeVisit(w, newWorkerVisits) ? 0 : visitCharge(w));

/** Lowest valid starting price explicitly entered by the worker, or null when none is saved. */
export function startFrom(w: Pick<Worker, "jobPrices">): number | null {
  const values = Object.values(w.jobPrices ?? {}).filter((value) => Number.isSafeInteger(value) && value > 0 && value <= 100_000);
  return values.length ? Math.min(...values) : null;
}

export type RankContext = {
  city: string;
  area: string;
  budget?: number;
  lat?: number | undefined;
  lng?: number | undefined;
};
/** Straight-line km from the customer's live location to the worker, or null when either is unknown. */
export function workerDistanceKm(worker: Worker, ctx: RankContext): number | null {
  if (typeof ctx.lat !== "number" || typeof ctx.lng !== "number") return null;
  const at = workerPoint(worker);
  return at ? haversineKm({ lat: ctx.lat, lng: ctx.lng }, at) : null;
}
/** Higher is better. Rating (damped) and experience matter most; closeness and availability break ties. */
export function matchScore(worker: Worker, ctx: RankContext): number {
  const s = serveability(worker, ctx.city, ctx.budget ?? 0, ctx.area);
  let score = ((adjustedRating(worker) - 3) / 2) * 50;
  score += Math.min(20, Math.log10(1 + worker.jobsDone) * 8);
  if (worker.verified) score += 10;
  if (worker.availableToday && worker.accepting) score += 8;
  if (s.kind === "local" && servesArea(worker, ctx.area)) score += 8;
  score += Math.max(0, 6 - worker.responseMins / 5);
  if (s.kind === "outstation") score -= 12;
  // With a live location: closer wins, smoothly (half the bonus at 4 km), so near beats far without burying a great far worker.
  const km = workerDistanceKm(worker, ctx);
  if (km !== null && s.kind !== "outstation") score += 14 * distanceDecay(km);
  // A small lift for new workers who are already doing well, so good newcomers get first jobs.
  if (worker.jobsDone < 15 && worker.rating >= 4.3) score += 6;
  return Math.round(score * 10) / 10;
}

/** Why a worker is listed where they are, as short chips ("Top rated", "Replies fast"). */
export function highlights(worker: Worker, ctx: RankContext): string[] {
  const out: string[] = [];
  if (adjustedRating(worker) >= 4.7 && worker.reviews >= 25) out.push("Top rated");
  if (worker.jobsDone >= 200) out.push("Very experienced");
  if (worker.responseMins <= 10) out.push("Replies fast");
  if (isNewWorker(worker)) out.push("New on SaaraKaam");
  if (worker.city === ctx.city && servesArea(worker, ctx.area)) out.push("Your area");
  const km = workerDistanceKm(worker, ctx);
  if (km !== null && km <= 25) out.unshift(etaLabel(km));
  return out.slice(0, 3);
}

/**
 * "Pick for me": a weighted random choice among the best few workers who can actually do the job,
 * so the customer gets a good worker without scrolling and good workers share the jobs fairly.
 * `rand` is injectable so the choice can be tested.
 */
export function pickForMe(
  candidates: readonly Worker[],
  ctx: RankContext,
  rand: () => number = Math.random,
  top = 5,
): Worker | null {
  const eligible = candidates.filter(
    (w) =>
      w.status === "Live" && w.accepting && serveability(w, ctx.city, ctx.budget ?? 0, ctx.area).ok,
  );
  if (!eligible.length) return null;
  const free = eligible.filter((w) => w.availableToday);
  const base = (free.length >= 2 ? free : eligible)
    .map((w) => ({ w, score: matchScore(w, ctx) }))
    .sort((a, b) => b.score - a.score);
  // Keep up to two places in the pool for newer workers, so experience alone does not decide every pick.
  const fresh = base.filter((p) => isNewWorker(p.w)).slice(0, 2);
  const seasoned = base.filter((p) => !isNewWorker(p.w)).slice(0, Math.max(1, top - fresh.length));
  const pool = [...seasoned, ...fresh].sort((a, b) => b.score - a.score).slice(0, top);
  const floor = Math.min(...pool.map((p) => p.score));
  const weights = pool.map((p) => p.score - floor + 5);
  let roll = rand() * weights.reduce((sum, x) => sum + x, 0);
  for (let i = 0; i < pool.length; i += 1) {
    roll -= weights[i] ?? 0;
    if (roll <= 0) return pool[i]?.w ?? null;
  }
  return pool[pool.length - 1]?.w ?? null;
}

export const SORTS = [
  "Best match",
  "Top rated",
  "Most experienced",
  "Lowest price",
  "Fastest reply",
] as const;
export type WorkerSort = (typeof SORTS)[number];
/**
 * Best match puts experienced, well-rated workers first, which would leave newcomers invisible.
 * So after every three established workers one newer worker is shown, in score order.
 */
export function fairOrder(sorted: readonly Worker[], every = 3): Worker[] {
  const fresh = sorted.filter(isNewWorker);
  const rest = sorted.filter((w) => !isNewWorker(w));
  if (!fresh.length || !rest.length) return [...sorted];
  const out: Worker[] = [];
  rest.forEach((w, i) => {
    out.push(w);
    if ((i + 1) % every === 0) {
      const f = fresh.shift();
      if (f) out.push(f);
    }
  });
  return [...out, ...fresh];
}
export function sortWorkers(list: readonly Worker[], sort: WorkerSort, ctx: RankContext): Worker[] {
  if (sort === "Best match") {
    // Only active Ustaad workers receive reserved top-three placement.
    const score = (w: Worker) => matchScore(w, ctx);
    const sorted = [...list].sort((a, b) => score(b) - score(a));
    const top = sorted.filter(isPremium).slice(0, 3);
    return [...top, ...fairOrder(sorted.filter((w) => !top.includes(w)))];
  }
  const by: Record<WorkerSort, (a: Worker, b: Worker) => number> = {
    "Best match": () => 0,
    "Top rated": (a, b) => adjustedRating(b) - adjustedRating(a) || b.reviews - a.reviews,
    "Most experienced": (a, b) => b.jobsDone - a.jobsDone || b.experienceYears - a.experienceYears,
    "Lowest price": (a, b) => (startFrom(a) ?? Infinity) - (startFrom(b) ?? Infinity),
    "Fastest reply": (a, b) => a.responseMins - b.responseMins,
  };
  return [...list].sort(by[sort]);
}

export const workerSearchText = (w: Worker) =>
  `${w.name} ${tradeOf(w.trade)?.label ?? ""} ${w.headline} ${w.skills.join(" ")} ${w.area} ${w.city}`;
export const matchesWorker = (w: Worker, query: string) =>
  matchesQuery(workerSearchText(w), query) || (tradeFromText(query)?.key === w.trade && !!query);

// ---------- Profile completeness ----------
export type Check = { key: string; label: string; done: boolean; hint: string };
export function profileChecks(w: Worker): Check[] {
  const checks: Check[] = [
    {
      key: "photo",
      label: "Profile photo",
      done: w.photo !== "",
      hint: "People book faces they can see.",
    },
    {
      key: "bio",
      label: "About you (40+ characters)",
      done: w.bio.trim().length >= 40,
      hint: "Say what work you do best.",
    },
    {
      key: "skills",
      label: "At least 3 skills",
      done: w.skills.length >= 3,
      hint: "Pick the jobs you take.",
    },
    {
      key: "work",
      label: "2 or more work photos",
      done: w.portfolio.length >= 2,
      hint: "Photos of past work build trust fast.",
    },
    {
      key: "social",
      label: "Instagram or Facebook link",
      done: Boolean(w.contact.instagram || w.contact.facebook),
      hint: "Let customers see more of your work.",
    },
    {
      key: "travel",
      label: "Travel rules set",
      done: w.travel.localRadiusKm > 0,
      hint: "Say where you go and where you do not.",
    },
    {
      key: "languages",
      label: "Languages",
      done: w.languages.length > 0,
      hint: "Helps customers feel comfortable.",
    },
  ];
  // Instagram and Facebook links are a Pro feature, so only Pro workers are asked for them.
  return isPro(w) ? checks : checks.filter((c) => c.key !== "social");
}
export const profilePercent = (w: Worker) => {
  const checks = profileChecks(w);
  return Math.round((checks.filter((c) => c.done).length / checks.length) * 100);
};

// ---------- Incoming requests (what a worker sees) ----------
export type RequestStatus =
  | "New"
  | "Awaiting payment"
  | "Accepted"
  | "Quote sent"
  | "In progress"
  | "Awaiting confirmation"
  | "Completed"
  | "Disputed"
  | "Declined"
  | "Expired"
  | "Cancelled";
export type WorkRequest = {
  id: string;
  /** "taken" when the customer asked three workers and another one answered first. */
  closedReason?: "taken" | "no-show" | "group-cancelled" | "worker-cancelled" | undefined;
  updatedAt?: string | undefined;
  workerId: string;
  customer: string;
  /** Digits only. For sample customers this is a 90000xxxxx demo number. */
  phone: string;
  city: string;
  area: string;
  address: string;
  addressLabel?: "home" | "office" | "other";
  addressLabelNote?: string;
  /** Google Maps link to the customer's location. */
  mapsUrl: string;
  /** The exact pinned spot (after payment). */
  lat?: number;
  lng?: number;
  /** Booked for someone else: who to meet at the address, and their number. */
  contactName?: string;
  contactPhone?: string;
  note: string;
  date: string;
  time: string;
  budget: number;
  advancePaid: number;
  status: RequestStatus;
  createdAt: string;
  outstation?: boolean;
  /** The customer accepted the worker's outstation minimum order. */
  outstationMinimumAccepted?: boolean;
  /** Minimum order amount the worker requires for this outstation city. */
  outstationMinimumOrder?: number;
  /** Approx straight-line km from the worker's pin to the job pin. Safe to show before accept. */
  approxKm?: number;
  /** If the worker does not answer by this time the request expires and the customer is refunded. */
  expiresAt: string;
  /** What the worker earns after the platform commission, once completed. */
  payout: number;
} & Flow;

/** Whether the worker may still cancel before entering the visit code. */
export function canWorkerCancelBooking(r: Pick<WorkRequest, "status" | "visitedAt" | "kind" | "quoteStatus">): boolean {
  return ["Awaiting payment", "Accepted", "Confirmed"].includes(r.status) && !r.visitedAt && !(r.kind === "visit" && r.quoteStatus === "Accepted");
}

// ---------- Sample reviews (invented) ----------
const REVIEW_TEXT = [
  "Came on time and explained the work clearly before starting.",
  "Neat work, cleaned up after. Price was as promised.",
  "Very polite and quick. Will call again for the next job.",
  "Good quality work. Gave useful advice to avoid repeat problems.",
  "Reached earlier than the slot and finished the job in one visit.",
  "Reasonable rate and honest about what was needed.",
];
const REVIEWERS = [
  "Anjali M.",
  "Rahul P.",
  "Sana K.",
  "Vikas D.",
  "Pooja T.",
  "Mohit S.",
  "Kiran B.",
  "Divya R.",
];
export type SampleReview = { id: string; name: string; rating: number; text: string; when: string };
export function sampleReviews(workerId: string, rating: number, count = 3): SampleReview[] {
  let seed = [...workerId].reduce((sum, ch) => sum + ch.charCodeAt(0), 11);
  const next = () => (seed = (seed * 16807) % 2147483647);
  return Array.from({ length: count }, (_, i) => ({
    id: `${workerId}-r${i}`,
    name: REVIEWERS[next() % REVIEWERS.length] ?? "Customer",
    rating: Math.max(4, Math.min(5, Math.round(rating + (next() % 3 === 0 ? -0.6 : 0.2)))),
    text: REVIEW_TEXT[next() % REVIEW_TEXT.length] ?? "",
    when: ["2 weeks ago", "last month", "2 months ago"][i] ?? "recently",
  }));
}

// ---------- Seed data ----------
const SEED_DATE = "2026-06-01T09:00:00.000Z";
type Seed = {
  id: string;
  name: string;
  /** Private date used for worker age eligibility. */
  dateOfBirth?: string;
  trade: TradeKey;
  city: string;
  area: string;
  exp: number;
  rating: number;
  reviews: number;
  jobs: number;
  price: number;
  headline: string;
  skills: string[];
  travel?: Partial<Travel>;
  verified?: boolean;
  today?: boolean;
  reply?: number;
  day?: number;
  ig?: string;
  fb?: string;
  langs?: string[];
  bio?: string;
  accepting?: boolean;
};
const hashOf = (id: string) => [...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
const DAY_PATTERNS = ["Mon – Sat", "Mon – Sat", "Every day", "Mon – Sat", "Mon – Fri"] as const;
const HOUR_PATTERNS = [
  "9 AM – 6 PM",
  "8 AM – 8 PM",
  "10 AM – 9 PM",
  "9 AM – 6 PM",
  "8 AM – 8 PM",
] as const;
/** About a third of the sample workers only go to a few neighbourhoods, so the area filter has something to show. */
function limitedAreas(id: string, city: string, home: string): string[] {
  if (hashOf(id) % 3 !== 0) return [];
  const all = areasOf(city);
  const idx = Math.max(0, all.indexOf(home));
  return [...new Set([home, DEFAULT_AREA, all[(idx + 1) % all.length] ?? home])].filter(Boolean);
}
let phoneCounter = 0;
const demoPhone = () => `90000${String(10000 + ++phoneCounter * 7).slice(-5)}`;

function build(s: Seed): Worker {
  const trade = tradeOf(s.trade);
  const mode = s.travel?.mode ?? "local";
  const phone = demoPhone();
  return {
    id: s.id,
    ownerId: `u-${s.id}`,
    name: s.name,
    trade: s.trade,
    headline: s.headline,
    bio:
      s.bio ??
      `${s.name.split(" ")[0]} has ${s.exp} years of experience as a ${(trade?.label ?? "worker").toLowerCase()} in ${s.city}. Clear about the price before starting and tidy after the job.`,
    city: s.city,
    area: s.area,
    experienceYears: s.exp,
    languages: s.langs ?? ["Hindi", "Marathi"],
    skills: s.skills,
    price: s.price,
    dayRate: s.day ?? 0,
    rating: s.rating,
    reviews: s.reviews,
    jobsDone: s.jobs,
    responseMins: s.reply ?? 15,
    verified: s.verified ?? false,
    accepting: s.accepting ?? true,
    availableToday: s.today ?? false,
    workingDays: DAY_PATTERNS[hashOf(s.id) % DAY_PATTERNS.length] ?? "Mon – Sat",
    hours: HOUR_PATTERNS[hashOf(s.id) % HOUR_PATTERNS.length] ?? "9 AM – 6 PM",
    busyDates: [],
    busyUntil: "",
    serviceAreas: limitedAreas(s.id, s.city, s.area),
    proUntil: "",
    acceptsUrgent: true,
    leadCredits: 99,
    travel: {
      mode,
      localRadiusKm: s.travel?.localRadiusKm ?? 10,
      maxTripKm: s.travel?.maxTripKm ?? (mode === "nearby" ? 150 : 0),
      minOutstationOrder: s.travel?.minOutstationOrder ?? 0,
      outstationNote: s.travel?.outstationNote ?? "",
    },
    contact: {
      phone,
      whatsapp: phone,
      instagram: s.ig ?? "",
      facebook: s.fb ?? "",
      allowCall: true,
      allowSms: true,
      allowWhatsapp: true,
    },
    notify: { ...DEFAULT_NOTIFY },
    portfolio: [],
    photo: "",
    status: "Live",
    reason: "",
    createdAt: SEED_DATE,
    source: "seed",
  };
}

export const seedWorkers = (): Worker[] =>
  (
    [
      // ----- Nagpur -----
      {
        id: "ravi-kumar",
        name: "Ravi Kumar",
        trade: "electrician",
        city: "Nagpur",
        area: "Dharampeth",
        exp: 9,
        rating: 4.9,
        reviews: 128,
        jobs: 410,
        price: 300,
        headline: "Home wiring, fans and quick fault finding",
        skills: ["Switch & socket", "Fan fitting", "Wiring", "Inverter", "MCB"],
        verified: true,
        today: true,
        reply: 6,
      },
      {
        id: "mahesh-lanjewar",
        name: "Mahesh Lanjewar",
        trade: "electrician",
        city: "Nagpur",
        area: "Wardha Road",
        exp: 5,
        rating: 4.6,
        reviews: 57,
        jobs: 180,
        price: 250,
        headline: "Fast fixes for flats and shops",
        skills: ["Switch & socket", "Light fitting", "Geyser wiring"],
        verified: true,
        reply: 12,
      },
      {
        id: "nilesh-dhote",
        name: "Nilesh Dhote",
        trade: "electrician",
        city: "Wardha",
        area: "Civil Lines",
        exp: 11,
        rating: 4.8,
        reviews: 74,
        jobs: 260,
        price: 300,
        headline: "Industrial and home wiring",
        skills: ["Wiring", "Panel work", "Motor", "Fan fitting"],
        travel: {
          mode: "nearby",
          maxTripKm: 100,
          minOutstationOrder: 3000,
          outstationNote: "Will come to Nagpur for bigger wiring jobs. Travel included.",
        },
        verified: true,
        today: true,
      },
      {
        id: "suresh-nikose",
        name: "Suresh Nikose",
        trade: "plumber",
        city: "Nagpur",
        area: "Manish Nagar",
        exp: 7,
        rating: 4.7,
        reviews: 83,
        jobs: 260,
        price: 250,
        headline: "Leaks, taps, bathroom fittings",
        skills: ["Tap & pipe leak", "Bathroom fitting", "Drain", "Water tank"],
        verified: true,
        today: true,
        reply: 8,
      },
      {
        id: "anil-bhoyar",
        name: "Anil Bhoyar",
        trade: "plumber",
        city: "Nagpur",
        area: "Sitabuldi",
        exp: 12,
        rating: 4.8,
        reviews: 141,
        jobs: 600,
        price: 300,
        headline: "12 years in new construction and repair",
        skills: ["New pipeline", "Bathroom fitting", "Motor & tank", "Leak repair"],
        travel: {
          mode: "nearby",
          maxTripKm: 120,
          minOutstationOrder: 4000,
          outstationNote: "Travel cost shared. Needs a day's notice.",
        },
        verified: true,
      },
      {
        id: "pramod-chute",
        name: "Pramod Chute",
        trade: "plumber",
        city: "Nagpur",
        area: "Itwari",
        exp: 4,
        rating: 4.4,
        reviews: 22,
        jobs: 70,
        price: 200,
        headline: "Affordable small plumbing jobs",
        skills: ["Tap repair", "Drain", "Flush tank"],
        today: true,
        reply: 20,
      },
      {
        id: "sandeep-thakur",
        name: "Sandeep Thakur",
        trade: "carpenter",
        city: "Nagpur",
        area: "Pratap Nagar",
        exp: 15,
        rating: 4.9,
        reviews: 96,
        jobs: 320,
        price: 400,
        headline: "Modular kitchens, wardrobes, custom furniture",
        skills: ["Modular kitchen", "Wardrobe", "Custom furniture", "Door & window"],
        travel: {
          mode: "nearby",
          maxTripKm: 150,
          minOutstationOrder: 8000,
          outstationNote: "Needs a site visit first. Stay arranged by customer for 2+ day jobs.",
        },
        verified: true,
      },
      {
        id: "imran-sheikh",
        name: "Imran Sheikh",
        trade: "carpenter",
        city: "Nagpur",
        area: "Sadar",
        exp: 8,
        rating: 4.7,
        reviews: 64,
        jobs: 190,
        price: 350,
        headline: "Repairs, doors, beds and sofas",
        skills: ["Door repair", "Bed & sofa", "Polish", "Lock fitting"],
        verified: true,
        today: true,
      },
      {
        id: "vinod-raut",
        name: "Vinod Raut",
        trade: "painter",
        city: "Nagpur",
        area: "Hingna",
        exp: 10,
        rating: 4.6,
        reviews: 48,
        jobs: 140,
        price: 900,
        day: 900,
        headline: "Interior and exterior painting with putty work",
        skills: ["Interior", "Exterior", "Putty", "Texture"],
        travel: { mode: "nearby", maxTripKm: 100, minOutstationOrder: 12000 },
        verified: true,
      },
      {
        id: "rajesh-kumbhare",
        name: "Rajesh Kumbhare",
        trade: "painter",
        city: "Nagpur",
        area: "Dharampeth",
        exp: 6,
        rating: 4.5,
        reviews: 31,
        jobs: 90,
        price: 800,
        day: 850,
        headline: "Neat painting, furniture covered, clean finish",
        skills: ["Interior", "Waterproofing", "Putty"],
        today: true,
      },
      {
        id: "aditya-joshi",
        name: "Aditya Joshi",
        trade: "photographer",
        city: "Nagpur",
        area: "Dharampeth",
        exp: 8,
        rating: 4.9,
        reviews: 74,
        jobs: 210,
        price: 6000,
        day: 12000,
        headline: "Weddings and pre-wedding stories",
        skills: ["Wedding", "Pre-wedding", "Candid", "Drone"],
        travel: {
          mode: "anywhere",
          maxTripKm: 0,
          minOutstationOrder: 25000,
          outstationNote: "Travel and stay for the team paid by customer.",
        },
        verified: true,
        ig: "frames.by.aditya.demo",
        fb: "frames.by.aditya.demo",
        langs: ["Hindi", "Marathi", "English"],
      },
      {
        id: "sneha-pande",
        name: "Sneha Pande",
        trade: "photographer",
        city: "Nagpur",
        area: "Sitabuldi",
        exp: 5,
        rating: 4.8,
        reviews: 52,
        jobs: 120,
        price: 4500,
        day: 9000,
        headline: "Birthdays, baby shoots, product photos",
        skills: ["Birthday", "Baby shoot", "Product", "Portrait"],
        travel: {
          mode: "nearby",
          maxTripKm: 250,
          minOutstationOrder: 12000,
          outstationNote: "Travel by train or car, cost added to quote.",
        },
        verified: true,
        ig: "sneha.clicks.demo",
        langs: ["Hindi", "Marathi", "English"],
        today: true,
      },
      {
        id: "kunal-bawane",
        name: "Kunal Bawane",
        trade: "photographer",
        city: "Nagpur",
        area: "Manish Nagar",
        exp: 3,
        rating: 4.5,
        reviews: 18,
        jobs: 40,
        price: 3500,
        day: 7000,
        headline: "Small events and shop photography in Nagpur",
        skills: ["Small events", "Shop photos", "Portrait"],
        ig: "kunal.lens.demo",
        today: true,
      },
      {
        id: "irfan-khan",
        name: "Irfan Khan",
        trade: "ac-repair",
        city: "Nagpur",
        area: "Sadar",
        exp: 9,
        rating: 4.8,
        reviews: 112,
        jobs: 380,
        price: 400,
        headline: "AC service, gas filling and fridge repair",
        skills: ["AC service", "Gas filling", "Fridge", "Washing machine"],
        verified: true,
        today: true,
        reply: 9,
      },
      {
        id: "rohit-bhagat",
        name: "Rohit Bhagat",
        trade: "ac-repair",
        city: "Nagpur",
        area: "Pratap Nagar",
        exp: 6,
        rating: 4.6,
        reviews: 47,
        jobs: 150,
        price: 350,
        headline: "Split and window AC specialist",
        skills: ["AC service", "Installation", "Cooling issue"],
        travel: { mode: "nearby", maxTripKm: 80, minOutstationOrder: 4000 },
      },
      {
        id: "meena-bai",
        name: "Meena Tai Cleaning Crew",
        trade: "cleaner",
        city: "Nagpur",
        area: "Dharampeth",
        exp: 6,
        rating: 4.8,
        reviews: 96,
        jobs: 300,
        price: 1200,
        headline: "Team of four for deep home cleaning",
        skills: ["Deep clean", "Kitchen", "Bathroom", "Sofa"],
        verified: true,
        today: true,
      },
      {
        id: "raju-packers",
        name: "Raju Shifting Crew",
        trade: "mover",
        city: "Nagpur",
        area: "Itwari",
        exp: 10,
        rating: 4.6,
        reviews: 58,
        jobs: 220,
        price: 1800,
        headline: "Careful shifting with own tempo",
        skills: ["Furniture", "Full house", "Loading"],
        travel: { mode: "nearby", maxTripKm: 200, minOutstationOrder: 8000 },
        verified: true,
      },
      {
        id: "kavya-iyer",
        name: "Kavya Iyer",
        trade: "tutor",
        city: "Nagpur",
        area: "Dharampeth",
        exp: 6,
        rating: 4.9,
        reviews: 64,
        jobs: 150,
        price: 500,
        headline: "Maths and science for classes 6–10",
        skills: ["Maths", "Science", "CBSE", "State board"],
        langs: ["Hindi", "English"],
        today: true,
      },
      {
        id: "ashok-catering",
        name: "Ashok Rasoi Catering",
        trade: "cook",
        city: "Nagpur",
        area: "Sadar",
        exp: 14,
        rating: 4.7,
        reviews: 88,
        jobs: 240,
        price: 4000,
        headline: "Home parties to 300-guest weddings",
        skills: ["Party 20–50", "Wedding", "Tiffin"],
        travel: { mode: "nearby", maxTripKm: 150, minOutstationOrder: 20000 },
        verified: true,
      },
      {
        id: "ramu-mali",
        name: "Ramu Mali",
        trade: "gardener",
        city: "Nagpur",
        area: "Hingna",
        exp: 12,
        rating: 4.5,
        reviews: 26,
        jobs: 110,
        price: 300,
        headline: "Lawn care and terrace gardens",
        skills: ["Lawn", "Terrace garden", "Pruning"],
        today: true,
      },
      {
        id: "suraj-gupta",
        name: "Suraj Gupta",
        trade: "event-helper",
        city: "Nagpur",
        area: "Sitabuldi",
        exp: 4,
        rating: 4.4,
        reviews: 20,
        jobs: 65,
        price: 700,
        headline: "Tent, decor and serving crew of 10",
        skills: ["Decor setup", "Serving", "Tent"],
        today: true,
      },
      // ----- Other cities -----
      {
        id: "rahul-ingole",
        name: "Rahul Ingole",
        trade: "plumber",
        city: "Amravati",
        area: "Camp",
        exp: 8,
        rating: 4.7,
        reviews: 39,
        jobs: 130,
        price: 250,
        headline: "Leak and bathroom specialist",
        skills: ["Leak repair", "Bathroom fitting", "Motor"],
        travel: { mode: "nearby", maxTripKm: 180, minOutstationOrder: 4000 },
      },
      {
        id: "salim-ansari",
        name: "Salim Ansari",
        trade: "electrician",
        city: "Mumbai",
        area: "Andheri",
        exp: 10,
        rating: 4.7,
        reviews: 102,
        jobs: 350,
        price: 400,
        headline: "Flat wiring and fan fitting",
        skills: ["Wiring", "Fan fitting", "Switch & socket"],
        verified: true,
        today: true,
        langs: ["Hindi", "Urdu", "English"],
      },
      {
        id: "prakash-gaikwad",
        name: "Prakash Gaikwad",
        trade: "plumber",
        city: "Mumbai",
        area: "Borivali",
        exp: 9,
        rating: 4.6,
        reviews: 61,
        jobs: 200,
        price: 400,
        headline: "Society plumbing, leak finding",
        skills: ["Leak repair", "Bathroom fitting", "Drain"],
        verified: true,
      },
      {
        id: "ritu-kapoor",
        name: "Ritu Kapoor",
        trade: "photographer",
        city: "Mumbai",
        area: "Bandra",
        exp: 12,
        rating: 4.9,
        reviews: 150,
        jobs: 330,
        price: 15000,
        day: 30000,
        headline: "Luxury weddings and fashion shoots",
        skills: ["Wedding", "Fashion", "Portfolio shoot"],
        travel: {
          mode: "anywhere",
          minOutstationOrder: 60000,
          outstationNote: "Travel, stay and assistants billed separately.",
        },
        verified: true,
        ig: "ritu.kapoor.studio.demo",
        fb: "ritu.kapoor.studio.demo",
        langs: ["Hindi", "English"],
      },
      {
        id: "dinesh-sawant",
        name: "Dinesh Sawant",
        trade: "carpenter",
        city: "Mumbai",
        area: "Dadar",
        exp: 13,
        rating: 4.7,
        reviews: 70,
        jobs: 240,
        price: 500,
        headline: "Space-saving flat furniture",
        skills: ["Modular", "Wardrobe", "Repairs"],
        verified: true,
      },
      {
        id: "ganesh-pawar",
        name: "Ganesh Pawar",
        trade: "plumber",
        city: "Pune",
        area: "Kothrud",
        exp: 8,
        rating: 4.7,
        reviews: 77,
        jobs: 240,
        price: 300,
        headline: "Quick repairs, fair price",
        skills: ["Leak repair", "Bathroom fitting", "Tank"],
        verified: true,
        today: true,
      },
      {
        id: "shruti-deshpande",
        name: "Shruti Deshpande",
        trade: "photographer",
        city: "Pune",
        area: "Baner",
        exp: 6,
        rating: 4.8,
        reviews: 66,
        jobs: 150,
        price: 5000,
        day: 10000,
        headline: "Events, couples and portraits",
        skills: ["Event", "Couple shoot", "Portrait"],
        travel: { mode: "nearby", maxTripKm: 200, minOutstationOrder: 12000 },
        verified: true,
        ig: "shruti.captures.demo",
        langs: ["Hindi", "Marathi", "English"],
      },
      {
        id: "manoj-bhosale",
        name: "Manoj Bhosale",
        trade: "painter",
        city: "Pune",
        area: "Hadapsar",
        exp: 11,
        rating: 4.6,
        reviews: 52,
        jobs: 170,
        price: 950,
        day: 950,
        headline: "Flat and bungalow painting",
        skills: ["Interior", "Exterior", "Texture"],
        verified: true,
      },
      {
        id: "ravi-gowda",
        name: "Ravi Gowda",
        trade: "electrician",
        city: "Bengaluru",
        area: "Indiranagar",
        exp: 8,
        rating: 4.8,
        reviews: 118,
        jobs: 300,
        price: 450,
        headline: "Apartment wiring and smart switches",
        skills: ["Wiring", "Smart switch", "Fan fitting"],
        verified: true,
        today: true,
        langs: ["Kannada", "Hindi", "English"],
      },
      {
        id: "colour-co",
        name: "Colour Co. Crew",
        trade: "painter",
        city: "Bengaluru",
        area: "Jayanagar",
        exp: 9,
        rating: 4.6,
        reviews: 41,
        jobs: 120,
        price: 1100,
        day: 1100,
        headline: "Room painting with clean-up included",
        skills: ["Interior", "Putty", "Texture"],
        langs: ["Kannada", "Hindi", "English"],
      },
      {
        id: "srinivas-reddy",
        name: "Srinivas Reddy",
        trade: "plumber",
        city: "Hyderabad",
        area: "Madhapur",
        exp: 10,
        rating: 4.7,
        reviews: 63,
        jobs: 210,
        price: 350,
        headline: "Apartment plumbing specialist",
        skills: ["Leak repair", "Bathroom fitting", "Motor"],
        verified: true,
        langs: ["Telugu", "Hindi", "English"],
      },
      {
        id: "farhan-qureshi",
        name: "Farhan Qureshi",
        trade: "photographer",
        city: "Hyderabad",
        area: "Banjara Hills",
        exp: 7,
        rating: 4.7,
        reviews: 49,
        jobs: 130,
        price: 7000,
        day: 14000,
        headline: "Weddings and corporate events",
        skills: ["Wedding", "Corporate", "Candid"],
        travel: { mode: "anywhere", minOutstationOrder: 30000 },
        ig: "farhan.films.demo",
        langs: ["Telugu", "Urdu", "Hindi", "English"],
      },
      {
        id: "harpreet-singh",
        name: "Harpreet Singh",
        trade: "carpenter",
        city: "Delhi",
        area: "Dwarka",
        exp: 14,
        rating: 4.8,
        reviews: 92,
        jobs: 310,
        price: 500,
        headline: "Wardrobes and kitchens for flats",
        skills: ["Modular kitchen", "Wardrobe", "Repairs"],
        verified: true,
        langs: ["Hindi", "Punjabi", "English"],
      },
      {
        id: "neha-arora",
        name: "Neha Arora",
        trade: "tutor",
        city: "Delhi",
        area: "Saket",
        exp: 5,
        rating: 4.9,
        reviews: 58,
        jobs: 130,
        price: 600,
        headline: "English and social science, classes 6–12",
        skills: ["English", "Social science", "CBSE"],
        langs: ["Hindi", "English"],
        today: true,
      },
      {
        id: "deepak-verma",
        name: "Deepak Verma",
        trade: "electrician",
        city: "Indore",
        area: "Vijay Nagar",
        exp: 7,
        rating: 4.6,
        reviews: 44,
        jobs: 160,
        price: 300,
        headline: "Home and shop electrical work",
        skills: ["Wiring", "Fan fitting", "MCB"],
        today: true,
      },
      {
        id: "akash-jain",
        name: "Akash Jain",
        trade: "photographer",
        city: "Indore",
        area: "Palasia",
        exp: 6,
        rating: 4.7,
        reviews: 41,
        jobs: 100,
        price: 5500,
        day: 11000,
        headline: "Weddings, birthdays and food shoots",
        skills: ["Wedding", "Birthday", "Food"],
        travel: { mode: "nearby", maxTripKm: 300, minOutstationOrder: 15000 },
        ig: "akash.jain.photo.demo",
      },
    ] satisfies Seed[]
  ).map(build);

/** Demo customers that book the signed-in user once they register as a worker. */
export const SAMPLE_CUSTOMERS = [
  { name: "Anjali Mehta", area: "Dharampeth", note: "Kitchen tap is leaking since morning." },
  {
    name: "Rohit Wankhede",
    area: "Manish Nagar",
    note: "Need to fit two ceiling fans and one light.",
  },
  { name: "Pooja Deshmukh", area: "Sadar", note: "Birthday party at home for 25 people." },
  {
    name: "Vikram Thakre",
    area: "Pratap Nagar",
    note: "Full house, 3 rooms. Need an estimate and a start date.",
  },
] as const;
