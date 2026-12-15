import { useEffect, useState } from "react";
import { findCity, isValidCityName, normalizeCityName } from "@/lib/geo";
import { findServiceCity } from "@/lib/service-cities";
const BROWSE_CITY_KEY = "saarakaam:browse-city";
const BROWSE_LOCATION_KEY = "saarakaam:browse-location";
export type BrowseLocation = { city: string; area: string; state: string; lat: number | null; lng: number | null; source?: "manual" | "gps" };
export function readSavedBrowseLocation(): BrowseLocation | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(BROWSE_LOCATION_KEY);
    if (raw) { const value = JSON.parse(raw) as BrowseLocation; if (value && isValidCityName(value.city)) return value; }
    const cookieCity = document.cookie.split("; ").find((part) => part.startsWith("saarakaam:browse-city="))?.split("=").slice(1).join("=");
    if (cookieCity) { const city = decodeURIComponent(cookieCity); if (isValidCityName(city)) return { city: normalizeCityName(city), area: "", state: findCity(city)?.state ?? "", lat: null, lng: null, source: "manual" }; }
  } catch { /* no saved browse location */ }
  return null;
}
export function clearGpsBrowseLocation(): void {
  const saved = readSavedBrowseLocation();
  if (saved?.source !== "gps" || typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(BROWSE_LOCATION_KEY);
    window.sessionStorage.removeItem(BROWSE_CITY_KEY);
    document.cookie = "saarakaam:browse-city=; Max-Age=0; Path=/; SameSite=Lax";
  } catch { /* leave storage as-is if unavailable */ }
  window.dispatchEvent(new Event("saarakaam:browse-city-change"));
}
export function readBrowseCity(): string {
  if (typeof window !== "undefined") {
    try {
      const saved = window.sessionStorage.getItem(BROWSE_CITY_KEY);
      const cookieCity = document.cookie.split("; ").find((part) => part.startsWith("saarakaam:browse-city="))?.split("=").slice(1).join("=");
      const selected = saved || (cookieCity ? decodeURIComponent(cookieCity) : "");
      if (selected && isValidCityName(selected)) return normalizeCityName(selected);
    } catch { /* no saved browse city */ }
  }
  return "";
}
export function readBrowseLocation(): BrowseLocation | null { return readSavedBrowseLocation(); }

/** Shared reactive view of the single customer browse-location store. */
export function useBrowseLocation(): BrowseLocation | null {
  const [location, setLocation] = useState<BrowseLocation | null>(() => readSavedBrowseLocation());
  useEffect(() => {
    const sync = () => setLocation(readSavedBrowseLocation());
    sync();
    window.addEventListener("saarakaam:browse-city-change", sync);
    return () => window.removeEventListener("saarakaam:browse-city-change", sync);
  }, []);
  return location;
}
export function gpsBrowseCity(cityName: string, known: boolean): string | null { return known ? findCity(cityName)?.name ?? null : null; }
export function writeBrowseLocation(value: BrowseLocation): boolean {
  const city = normalizeCityName(value.city);
  if (!isValidCityName(city) || value.area.length > 80 || value.state.length > 80) return false;
  if ((value.lat === null) !== (value.lng === null)) return false;
  if (value.lat !== null && (!Number.isFinite(value.lat) || !Number.isFinite(value.lng) || value.lat < 6 || value.lat > 38 || value.lng! < 68 || value.lng! > 98)) return false;
  if (typeof window === "undefined") return false;
  try {
    window.sessionStorage.setItem(BROWSE_LOCATION_KEY, JSON.stringify({ ...value, city, source: value.source ?? "manual" }));
    window.sessionStorage.setItem(BROWSE_CITY_KEY, city);
    document.cookie = `saarakaam:browse-city=${encodeURIComponent(city)}; Path=/; SameSite=Lax`;
  } catch { return false; }
  window.dispatchEvent(new Event("saarakaam:browse-city-change"));
  return true;
}
export function writeBrowseCity(value: string): boolean {
  const city = value.trim().replace(/\s+/g, " ");
  return writeBrowseLocation({ city, area: "", state: "", lat: null, lng: null });
}
export function getServiceUrl(trade: string, city: string): string | undefined {
  const normalizedTrade = trade.trim().toLowerCase(), normalizedCity = normalizeCityName(city);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedTrade) || !isValidCityName(normalizedCity) || !findServiceCity(normalizedCity)?.live) return undefined;
  const citySlug = normalizedCity.toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return citySlug ? `/${normalizedTrade}-in-${citySlug}` : undefined;
}
export const seoPathForTrade = getServiceUrl;
