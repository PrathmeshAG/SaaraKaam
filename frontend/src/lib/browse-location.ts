import { findCity, isValidCityName, normalizeCityName } from "@/lib/geo";
import { TRADES } from "@/lib/workers";
const BROWSE_CITY_KEY = "saarakaam:browse-city";
export function readBrowseCity(profileCity: string): string {
  if (typeof window !== "undefined") {
    try {
      const saved = window.sessionStorage.getItem(BROWSE_CITY_KEY);
      const cookieCity = document.cookie.split("; ").find((part) => part.startsWith("saarakaam:browse-city="))?.split("=").slice(1).join("=");
      const selected = saved || (cookieCity ? decodeURIComponent(cookieCity) : "");
      if (selected && isValidCityName(selected)) return normalizeCityName(selected);
    } catch { /* use profile fallback */ }
  }
  return profileCity.trim();
}
export function gpsBrowseCity(cityName: string, known: boolean): string | null { return known ? findCity(cityName)?.name ?? null : null; }
export function writeBrowseCity(value: string): boolean {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!isValidCityName(normalized) || typeof window === "undefined") return false;
  try {
    window.sessionStorage.setItem(BROWSE_CITY_KEY, normalized);
    document.cookie = `saarakaam:browse-city=${encodeURIComponent(normalized)}; Path=/; SameSite=Lax`;
  } catch { return false; }
  window.dispatchEvent(new Event("saarakaam:browse-city-change"));
  return true;
}
/** Build the single canonical service-city URL from the app trade config and browse-city rules. */
export function getServiceUrl(trade: string, city: string): string | undefined {
  const normalizedTrade = trade.trim().toLowerCase();
  const normalizedCity = normalizeCityName(city);
  if (!TRADES.some((item) => item.key === normalizedTrade) || !isValidCityName(normalizedCity)) return undefined;
  const citySlug = normalizedCity.toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return citySlug ? `/${normalizedTrade}-in-${citySlug}` : undefined;
}
export const seoPathForTrade = getServiceUrl;
