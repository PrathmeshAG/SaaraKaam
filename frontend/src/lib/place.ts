// Finding where the person is: live location (asked for, never assumed), and naming a spot on the map.
import { CITIES, areasOf } from "./geo";
import { nearestCity } from "./ranking";

export type Located = { lat: number; lng: number };

/** Asks the browser for a position. Rejects with a short sentence a person can act on. */
export function locate(): Promise<Located> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator))
      return reject(new Error("This browser cannot share a location. Type your area instead."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? "Location is blocked for this site. Allow it in the browser, or type your area."
              : "Could not get your location. Type your area instead.",
          ),
        ),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  });
}

/** What the profile should become for a live position. Outside every listed city the city is left for the person to type. */
export function placeFromPosition(
  p: Located,
  current: { city: string; locality: string },
): { city: string; locality: string; lat: number; lng: number; known: boolean } {
  const hit = nearestCity(p, CITIES);
  if (!hit) return { ...current, ...p, known: false };
  return {
    city: hit.name,
    locality: hit.name === current.city ? current.locality : (areasOf(hit.name)[0] ?? ""),
    ...p,
    known: true,
  };
}

export type PlaceHit = { lat: number; lng: number; label: string };
export type Reversed = { area: string; city: string; line: string };

const NOMINATIM = "https://nominatim.openstreetmap.org";
const get = async (url: string) => {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(7000),
    headers: { Accept: "application/json" },
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};

/**
 * Turns a map position into words (area, city and an address line), using OpenStreetMap's free service.
 * Never throws: when it cannot, the person simply types the address.
 */
export async function reverseGeocode(p: Located): Promise<Reversed | null> {
  try {
    const j = (await get(
      `${NOMINATIM}/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=en&lat=${p.lat}&lon=${p.lng}`,
    )) as {
      address?: Record<string, string>;
    };
    const a = j.address ?? {};
    const area =
      a["suburb"] ??
      a["neighbourhood"] ??
      a["quarter"] ??
      a["city_district"] ??
      a["village"] ??
      a["town"] ??
      a["road"] ??
      "";
    const city =
      a["city"] ?? a["town"] ?? a["municipality"] ?? a["county"] ?? a["state_district"] ?? "";
    const line = [
      [a["house_number"], a["road"]].filter(Boolean).join(" "),
      a["suburb"] ?? a["neighbourhood"],
      city,
      a["postcode"],
    ]
      .filter(Boolean)
      .join(", ");
    return { area, city, line };
  } catch {
    return null;
  }
}

/** Finds a place by name or address inside India. Returns [] when nothing matches or the service is unreachable. */
export async function searchPlaces(query: string): Promise<PlaceHit[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    const j = (await get(
      `${NOMINATIM}/search?format=jsonv2&limit=5&countrycodes=in&accept-language=en&q=${encodeURIComponent(q)}`,
    )) as {
      lat: string;
      lon: string;
      display_name: string;
    }[];
    return j
      .map((x) => ({ lat: Number(x.lat), lng: Number(x.lon), label: x.display_name }))
      .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));
  } catch {
    return [];
  }
}

/** The pin must be a real spot in India. Keeps (0,0) and mistakes out; the server checks the same rule. */
export const validPin = (
  p: { lat: number; lng: number } | null | undefined,
): p is { lat: number; lng: number } =>
  Boolean(p) &&
  Number.isFinite(p!.lat) &&
  Number.isFinite(p!.lng) &&
  p!.lat >= 6 &&
  p!.lat <= 38 &&
  p!.lng >= 68 &&
  p!.lng <= 98;

/** Google Maps link for a pin, so the worker can open it in their own maps app. */
export const pinLink = (p: { lat: number; lng: number }) =>
  `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
/** Turn-by-turn directions to the pin. */
export const directionsLink = (p: { lat: number; lng: number }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
