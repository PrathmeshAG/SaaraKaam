// Safe builders and validators for the ways a person can reach a worker or an employer.
// Every external link is rebuilt from validated pieces; user-typed text is never dropped into a URL as-is.

import { normalizeIndianMobile } from "./sabkaam.js";

export const telUrl = (phone: string) => {
  const digits = normalizeIndianMobile(phone);
  return digits ? `tel:+91${digits}` : "";
};
/** `?&body=` is the spelling that opens the SMS app with text filled in on both Android and iOS. */
export const smsUrl = (phone: string, body = "") => {
  const digits = normalizeIndianMobile(phone);
  if (!digits) return "";
  return body ? `sms:+91${digits}?&body=${encodeURIComponent(body)}` : `sms:+91${digits}`;
};
export const whatsappUrl = (phone: string, text = "") => {
  const digits = normalizeIndianMobile(phone);
  if (!digits) return "";
  return `https://wa.me/91${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
};

const IG_HANDLE = /^[A-Za-z0-9._]{1,30}$/;
const FB_HANDLE = /^[A-Za-z0-9.]{5,50}$/;

/** Accepts `@name`, `name` or a pasted profile link; returns the bare handle or null. */
export function parseInstagram(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const fromUrl = raw.match(
    /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]+)\/?(?:\?.*)?$/i,
  );
  const handle = (fromUrl?.[1] ?? raw).replace(/^@/, "");
  return IG_HANDLE.test(handle) && !/^\.|\.$|\.\./.test(handle) ? handle : null;
}
export function parseFacebook(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const fromUrl = raw.match(
    /^(?:https?:\/\/)?(?:www\.|m\.)?(?:facebook\.com|fb\.com)\/([A-Za-z0-9.]+)\/?(?:\?.*)?$/i,
  );
  const handle = fromUrl?.[1] ?? raw.replace(/^@/, "");
  return FB_HANDLE.test(handle) ? handle : null;
}
export const instagramUrl = (handle: string) =>
  parseInstagram(handle) ? `https://www.instagram.com/${parseInstagram(handle)}/` : "";
export const facebookUrl = (handle: string) =>
  parseFacebook(handle) ? `https://www.facebook.com/${parseFacebook(handle)}` : "";

/** Keep only digits for display fields so "98 22-1" style typing never reaches storage. */
export const digitsOnly = (value: string, max = 10) => value.replace(/\D/g, "").slice(0, max);
export const formatPhone = (phone: string) => {
  const digits = normalizeIndianMobile(phone);
  return digits ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : phone;
};
/** 98XXXXX210 — used until a booking is confirmed so numbers cannot be scraped from public pages. */
export const maskPhone = (phone: string) => {
  const digits = normalizeIndianMobile(phone);
  return digits ? `+91 ${digits.slice(0, 2)}XXX XX${digits.slice(-3)}` : "—";
};

/** Strips control characters and collapses whitespace in free text before it is stored. */
/**
 * "Expected pay" is a free text box, but a number in it must be a real monthly pay: up to 7 digits (under one crore). That stops
 * absurd values, and a 10-digit mobile number typed there to dodge the contact rules.
 */
export const EXPECTED_PAY_MAX = 9_999_999;
export function expectedPayProblem(value: string): string | null {
  const runs = value.replace(/[,\s]/g, "").match(/\d+/g) ?? [];
  if (runs.some((n) => n.length > 7 || Number(n) > EXPECTED_PAY_MAX))
    return "Enter a realistic pay, for example ₹12,000 / month (up to ₹99,99,999).";
  return null;
}

export const cleanText = (value: string, max = 300) =>
  value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, max);

/** A phone number typed into free text (a job description, a note) is a common way to dodge fees. */
export const containsPhoneNumber = (text: string) =>
  /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/.test(text);

const WORD_DIGITS: Record<string, string> = {
  zero: "0",
  shunya: "0",
  one: "1",
  ek: "1",
  two: "2",
  do: "2",
  three: "3",
  teen: "3",
  four: "4",
  char: "4",
  chaar: "4",
  five: "5",
  paanch: "5",
  panch: "5",
  six: "6",
  chhe: "6",
  che: "6",
  seven: "7",
  saat: "7",
  sat: "7",
  eight: "8",
  aath: "8",
  ath: "8",
  nine: "9",
  nau: "9",
};
const PLATFORMS =
  /\b(insta(?:gram)?|ig|whats\s?app|whatsap|wa\.me|telegram|t\.me|snap(?:chat)?|facebook|fb|messenger|signal|imo|truecaller|upi id|gpay|phonepe|paytm)\b/;

export type LeakKind = "phone" | "email" | "link" | "handle" | "app";
/**
 * Finds the ways people take a booking off the platform inside a chat message:
 * phone numbers (also spaced, dotted, in Devanagari digits or spelled out), emails, links, @handles,
 * and "DM me on insta / WhatsApp" style hints. Returns the kind, or null when the text is clean.
 */
export function findContactLeak(raw: string): LeakKind | null {
  const text = raw
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/[\u0966-\u096f]/g, (d) => String(d.charCodeAt(0) - 0x966))
    .toLowerCase();
  // Digits split by anything that is not a letter: "98 76-54.32 10" still counts as ten digits.
  const digitRuns = text.match(/\d(?:[^a-z\d\u0900-\u097f]{0,3}\d){7,}/g) ?? [];
  if (digitRuns.some((r) => r.replace(/\D/g, "").length >= 8)) return "phone";
  const words = text.split(/[^a-z]+/).filter(Boolean);
  let run = 0;
  for (const w of words) {
    run = WORD_DIGITS[w] ? run + 1 : 0;
    if (run >= 7) return "phone";
  }
  if (
    /[a-z0-9._%+-]+\s?(?:@|\(at\)|\[at\])\s?[a-z0-9-]+\s?(?:\.|\(dot\)|\[dot\])\s?[a-z]{2,}/.test(
      text,
    )
  )
    return "email";
  if (/(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|in|me|io|co|app|link|ly|net|org)\b/.test(text))
    return "link";
  if (/(?:^|\s)@[a-z0-9._]{3,30}\b/.test(text)) return "handle";
  // Usernames such as aman_gupta or rahul.k_91 (letters, an underscore, more letters or digits).
  if (/(?:^|[^a-z0-9])[a-z][a-z0-9]{1,}_[a-z0-9_]{2,}(?:$|[^a-z0-9])/.test(text)) return "handle";
  if (PLATFORMS.test(text)) return "app";
  return null;
}
/**
 * A number sent in pieces ("34", "98", "21"...) over several short messages. `before` is this person's
 * earlier messages (oldest first). Digits of the recent, mostly-numeric messages are joined and counted.
 */
export function findSplitLeak(before: string[], now: string): LeakKind | null {
  const digitsOf = (t: string) =>
    t
      .normalize("NFKC")
      .replace(/[\u0966-\u096f]/g, (d) => String(d.charCodeAt(0) - 0x966))
      .replace(/\D/g, "");
  const mostlyNumeric = (t: string) => t.replace(/[\d\s,.\-+()]/g, "").length <= 3 && /\d/.test(t);
  const recent = [...before.slice(-12), now];
  let run = "";
  let best = 0;
  for (const t of recent) {
    if (mostlyNumeric(t)) {
      run += digitsOf(t);
      best = Math.max(best, run.length);
    } else run = "";
  }
  return best >= 8 ? "phone" : null;
}

/** Before a booking is paid and accepted, people can only pick ready-made messages. */
const COMMON_CHAT_TEMPLATES: readonly string[] = [
  "Hello! Are you available?",
  "Are you available today?",
  "Are you available tomorrow?",
  "What is your visit charge?",
  "What will the work cost roughly?",
  "Can you come this evening?",
  "Can you come in the morning?",
  "Do you work in my area?",
  "Please accept my booking.",
  "Thank you!",
];

const CATEGORY_CHAT_TEMPLATES: Record<string, readonly string[]> = {
  plumber: [
    "I have a leaking tap or pipe. Can you repair it?",
    "My drain is blocked. Can you inspect it?",
    "Can you repair a toilet flush or water tank?",
    "Do you bring the required plumbing parts?",
    "Can you check the issue before sharing the final price?",
  ],
  electrician: [
    "I have a switch or socket problem. Can you fix it?",
    "Can you install a fan or light?",
    "There is a wiring or power issue. Can you inspect it?",
    "Can you check an MCB or inverter problem?",
    "Will you bring the required electrical materials?",
  ],
  carpenter: [
    "I need a door or window repaired. Can you help?",
    "Can you repair a bed, sofa or cupboard?",
    "Can you make or assemble furniture?",
    "Can you visit and measure before sharing the price?",
    "Do you bring the required tools and materials?",
  ],
  painter: [
    "I need one room painted. Can you take this work?",
    "Can you do putty and wall repairs?",
    "Do you provide paint and other materials?",
    "Can you visit and estimate the area first?",
    "How many days will this painting work take?",
  ],
  photographer: [
    "Are you available for my event date?",
    "Do you cover birthdays and small events?",
    "Does your package include edited photos?",
    "Do you provide both photography and video?",
    "Can you share your event package details here?",
  ],
  "ac-repair": [
    "My AC is not cooling. Can you inspect it?",
    "Do you service split and window ACs?",
    "Can you repair a fridge or washing machine?",
    "Is inspection included in the visit charge?",
    "Will you confirm parts cost before starting repairs?",
  ],
  cleaner: [
    "I need a deep home cleaning. Can you help?",
    "Do you clean kitchens and bathrooms?",
    "Can you clean sofas or carpets too?",
    "Do you bring your own cleaning materials?",
    "How much time will this cleaning take?",
  ],
  mover: [
    "I need to shift household items within the city. Can you help?",
    "Can you arrange packing and loading?",
    "Do you provide a vehicle and helpers?",
    "Can you estimate the cost after checking the items?",
    "Can you handle fragile furniture and appliances?",
  ],
  tutor: [
    "Which school subjects and classes do you teach?",
    "Do you offer home tuition in my area?",
    "Can you take a demo class first?",
    "How many classes per week do you recommend?",
    "Do you teach spoken English too?",
  ],
  cook: [
    "I need a cook for daily home meals. Are you available?",
    "Can you arrange food for a small party?",
    "How many people can you cook for?",
    "Can you prepare food according to our menu?",
    "Do you bring ingredients or should we arrange them?",
  ],
  gardener: [
    "Can you maintain plants and a home garden?",
    "Do you provide lawn mowing and trimming?",
    "Can you help set up a terrace garden?",
    "Do you bring gardening tools and materials?",
    "Can you suggest a regular maintenance schedule?",
  ],
  "event-helper": [
    "I need helpers for an event. Are you available?",
    "Can you arrange serving staff or waiters?",
    "Do you help with tent and decoration setup?",
    "How many helpers can you provide?",
    "Can you confirm the team size and charges here?",
  ],
};

const CATEGORY_ALIASES: Record<string, string> = {
  "plumber": "plumber",
  "electrician": "electrician",
  "carpenter": "carpenter",
  "painter": "painter",
  "photographer": "photographer",
  "ac & appliance repair": "ac-repair",
  "home cleaning": "cleaner",
  "packers & movers": "mover",
  "home tutor": "tutor",
  "cook & catering": "cook",
  "gardener": "gardener",
  "event helpers": "event-helper",
};

const categoryKey = (topic: string) => {
  const value = (topic.toLowerCase().split("·")[0] ?? "").trim();
  return CATEGORY_ALIASES[value] ?? "";
};

export const chatTemplatesFor = (topic: string): readonly string[] => [
  ...COMMON_CHAT_TEMPLATES,
  ...(CATEGORY_CHAT_TEMPLATES[categoryKey(topic)] ?? []),
];

/** Accept only exact ready-made options before a booking is paid and accepted. */
export const CHAT_TEMPLATES: readonly string[] = [
  ...COMMON_CHAT_TEMPLATES,
  ...Object.values(CATEGORY_CHAT_TEMPLATES).flat(),
];
export const isChatTemplate = (text: string, topic = "") =>
  CHAT_TEMPLATES.includes(text.trim()) &&
  (COMMON_CHAT_TEMPLATES.includes(text.trim()) ||
    !topic ||
    chatTemplatesFor(topic).includes(text.trim()));
/**
 * Statuses that mean the two people have a live booking, so free typing is allowed.
 * When a booking is completed, declined, cancelled or goes to dispute, typing closes again and only the ready-made messages remain.
 */
export const CHAT_OPEN_STATUSES: readonly string[] = [
  "Requested",
  "Confirmed",
  "Quote sent",
  "In progress",
  "Awaiting confirmation",
];
export const TEMPLATE_ONLY_MESSAGE =
  "Before your booking is confirmed you can send only the ready-made messages. Book to chat freely.";

export const LEAK_MESSAGE =
  "Contact details cannot be shared in chat. Book here: you are protected, the visit charge is safe and you get a receipt. Once the booking is confirmed, use the Call button.";
