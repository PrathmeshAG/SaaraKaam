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

/** Before a booking is paid and accepted, people can only pick one of these ready-made messages. */
export const CHAT_TEMPLATES: readonly string[] = [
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
  "Yes, I am available.",
  "Sorry, I am busy today.",
  "Please book me from the app and I will confirm.",
];
export const isChatTemplate = (text: string) => CHAT_TEMPLATES.includes(text.trim());
/** Statuses that mean the two people have a real booking, so free chat is allowed. */
export const CHAT_OPEN_STATUSES: readonly string[] = [
  "Requested",
  "Confirmed",
  "Quote sent",
  "In progress",
  "Awaiting confirmation",
  "Completed",
  "Disputed",
];
export const TEMPLATE_ONLY_MESSAGE =
  "Before your booking is confirmed you can send only the ready-made messages. Book to chat freely.";

export const LEAK_MESSAGE =
  "Contact details cannot be shared in chat. Book here: you are protected, the visit charge is safe and you get a receipt. Once the booking is confirmed, use the Call button.";
