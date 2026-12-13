// Finding where the person is: live location (asked for, never assumed), and naming a spot on the map.
import { CITIES, areasOf } from "./geo";
import { loadGoogleMaps } from "./google-maps";
import { nearestCity } from "./ranking";

export type Located = { lat: number; lng: number };

/** True only for a finite pin inside India. */
export function validPin(p: Located): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    p.lat >= 6 && p.lat <= 38 && p.lng >= 68 && p.lng <= 98;
}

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

export type PlaceHit = { lat: number; lng: number; label: string; area?: string; city?: string };
export type Reversed = { area: string; city: string; line: string };

const geocode = async (req: google.maps.GeocoderRequest): Promise<google.maps.GeocoderResult[]> => {
  const maps = await loadGoogleMaps();
  const res = await new maps.Geocoder().geocode(req);
  return res.results;
};
const part = (r: google.maps.GeocoderResult, ...types: string[]) =>
  types
    .map((t) => r.address_components.find((c) => c.types.includes(t))?.long_name)
    .find(Boolean) ?? "";

/**
 * Turns a map position into words (area, city and an address line) using Google's Geocoding service.
 * Never throws: when it cannot, the person simply types the address.
 */
export async function reverseGeocode(p: Located): Promise<Reversed | null> {
  try {
    const results = await geocode({ location: { lat: p.lat, lng: p.lng }, region: "IN" });
    const r = results[0];
    if (!r) return null;
    const area = part(r, "sublocality_level_1", "sublocality", "neighborhood", "locality");
    const city = part(r, "locality", "administrative_area_level_2");
    const line = r.formatted_address.replace(/, India$/, "");
    return { area, city, line };
  } catch {
    return null;
  }
}

/** Finds a place by name or address inside India. Returns [] when nothing matches or Google is unreachable. */
export async function searchPlaces(query: string): Promise<PlaceHit[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    const results = await geocode({ address: q, componentRestrictions: { country: "IN" } });
    const usefulTypes = new Set(["street_address", "premise", "subpremise", "establishment", "point_of_interest", "route", "intersection", "neighborhood", "sublocality", "sublocality_level_1", "locality", "administrative_area_level_3"]);
    const useful = results.filter((r) => r.types.some((t) => usefulTypes.has(t)));
    const source = useful.length ? useful : results;
    const seen = new Set<string>();
    return source.filter((r) => {
      const key = r.formatted_address.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 3).map((r) => {
      const area = part(r, "sublocality_level_1", "sublocality", "neighborhood", "locality");
      const city = part(r, "locality", "administrative_area_level_2");
      return {
        lat: r.geometry.location.lat(),
        lng: r.geometry.location.lng(),
        label: r.formatted_address.replace(/, India$/, ""),
        area,
        city,
      };
    });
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
