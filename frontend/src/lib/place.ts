// Finding where the person is: live location (asked for, never assumed) or a typed address.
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
