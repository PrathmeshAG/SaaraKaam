import { CITIES, findCity, isValidCityName, normalizeCityName } from "@/lib/geo";
import { SEO_SERVICES, slugifySeoCity } from "@/data/seoLocations";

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

export function gpsBrowseCity(cityName: string, known: boolean): string | null {
  return known ? findCity(cityName)?.name ?? null : null;
}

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

/** Build the one canonical service-city URL for every valid city and SEO-listed service. */
export function seoPathForTrade(tradeKey: string, cityName: string): string | undefined {
  const service = SEO_SERVICES.find((item) => item.tradeKey === tradeKey.trim().toLowerCase());
  const citySlug = slugifySeoCity(cityName);
  if (!service || !citySlug || !isValidCityName(cityName)) return undefined;
  return `/${service.key}-in-${citySlug}`;
}
