// Where each service is switched on or off. Staff set the rules; the booking rules read them.
// A rule names a place (state, city, area; empty means "any") and a service ("*" means all services).
// The most specific rule wins; if two rules are equally specific, "off" wins, so a pause is never missed.
import { findCity } from "./geo.js";

export type ZoneRule = {
  id: string;
  state: string;
  city: string;
  area: string;
  /** A trade key like "plumber", or "*" for every service. */
  trade: string;
  open: boolean;
  /** Shown to customers, for example "Paused by the local authority". */
  note: string;
};

export const INDIA_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi NCR",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export type Place = { state?: string; city: string; area?: string };

export type ZoneDecision = { open: boolean; rule: ZoneRule | null };

/** Is this service open at this place? `openByDefault` is what applies when no rule matches. */
export function zoneDecision(
  rules: readonly ZoneRule[],
  openByDefault: boolean,
  place: Place,
  trade: string,
): ZoneDecision {
  const state = place.state || findCity(place.city)?.state || "";
  let best: { rule: ZoneRule; score: number } | null = null;
  for (const rule of rules) {
    if (rule.trade !== "*" && rule.trade !== trade) continue;
    if (rule.state && !same(rule.state, state)) continue;
    if (rule.city && !same(rule.city, place.city)) continue;
    if (rule.area && !same(rule.area, place.area ?? "")) continue;
    const scope = rule.area ? 3 : rule.city ? 2 : rule.state ? 1 : 0;
    const score = scope * 2 + (rule.trade === "*" ? 0 : 1);
    if (!best || score > best.score || (score === best.score && !rule.open && best.rule.open))
      best = { rule, score };
  }
  return best ? { open: best.rule.open, rule: best.rule } : { open: openByDefault, rule: null };
}
export const zoneOpen = (
  rules: readonly ZoneRule[],
  openByDefault: boolean,
  place: Place,
  trade: string,
) => zoneDecision(rules, openByDefault, place, trade).open;

export const zoneMessage = (d: ZoneDecision, where: string) =>
  d.rule?.note?.trim()
    ? `Not available in ${where}: ${d.rule.note.trim()}`
    : `This service is not available in ${where} right now.`;

export const describeZone = (r: Pick<ZoneRule, "state" | "city" | "area" | "trade">) =>
  `${r.trade === "*" ? "All services" : r.trade} · ${[r.area, r.city, r.state].filter(Boolean).join(", ") || "All of India"}`;
