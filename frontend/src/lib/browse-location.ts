import { CITIES, findCity } from "@/lib/geo";

const BROWSE_CITY_KEY = "saarakaam:browse-city";

export function readBrowseCity(profileCity: string): string {
  if (typeof window !== "undefined") {
    try {
      const saved = window.sessionStorage.getItem(BROWSE_CITY_KEY);
      const supported = saved ? findCity(saved) : undefined;
      if (supported) return supported.name;
    } catch { /* use profile fallback */ }
  }
  return profileCity.trim();
}

export function gpsBrowseCity(cityName: string, known: boolean): string | null {
  return known ? findCity(cityName)?.name ?? null : null;
}

export function writeBrowseCity(value: string): boolean {
  const normalized = value.trim().replace(/\s+/g, " ");
  const city = CITIES.find((item) => item.name.toLocaleLowerCase() === normalized.toLocaleLowerCase());
  if (!city || typeof window === "undefined") return false;
  try { window.sessionStorage.setItem(BROWSE_CITY_KEY, city.name); } catch { return false; }
  window.dispatchEvent(new Event("saarakaam:browse-city-change"));
  return true;
}
