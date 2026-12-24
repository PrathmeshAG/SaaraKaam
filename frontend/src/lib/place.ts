// Finding where the person is: live location (asked for, never assumed), and naming a spot on the map.
import { loadGoogleMaps } from "./google-maps";

export type Located = { lat: number; lng: number };

/** Asks the browser for a position. Rejects with a short sentence a person can act on. */
export function locate(options: PositionOptions = {}): Promise<Located> {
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
      { enableHighAccuracy: options.enableHighAccuracy ?? false, timeout: options.timeout ?? 10_000, maximumAge: options.maximumAge ?? 300_000 },
    );
  });
}

export type PlaceHit = { lat: number; lng: number };

const geocode = async (req: google.maps.GeocoderRequest): Promise<google.maps.GeocoderResult[]> => {
  const maps = await loadGoogleMaps();
  const res = await new maps.Geocoder().geocode(req);
  return res.results;
};
/** Search result coordinates are transient: callers may use them to centre the Google map only. */
export async function searchPlaces(
  query: string,
  bias?: { south: number; west: number; north: number; east: number },
): Promise<PlaceHit[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    const request: google.maps.GeocoderRequest = { address: q, componentRestrictions: { country: "IN" } };
    if (bias) {
      const maps = await loadGoogleMaps();
      request.bounds = new maps.LatLngBounds({ lat: bias.south, lng: bias.west }, { lat: bias.north, lng: bias.east });
    }
    const results = await geocode(request);
    // Use the first geocoder result as a temporary map centre only; do not filter or display its content.
    // Do not return formatted addresses or address components to the UI/profile layer.
    return results.slice(0, 1).map((r) => ({
      lat: r.geometry.location.lat(),
      lng: r.geometry.location.lng(),
    }));
  } catch {
    return [];
  }
}

/** One row of the address list. Shown on screen only; neither the text nor the spot is saved. */
export type PlaceSuggestion = { id: string; label: string; point: () => Promise<PlaceHit | null> };

let session: google.maps.places.AutocompleteSessionToken | undefined;

/** Address choices while typing. Uses Places autocomplete, or the geocoder if Places is not enabled on the key. */
export async function suggestPlaces(
  query: string,
  bias?: { south: number; west: number; north: number; east: number },
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    const maps = await loadGoogleMaps();
    const { AutocompleteSuggestion, AutocompleteSessionToken } = (await maps.importLibrary(
      "places",
    )) as google.maps.PlacesLibrary;
    session ??= new AutocompleteSessionToken();
    const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: q,
      includedRegionCodes: ["in"],
      sessionToken: session,
      ...(bias ? { locationRestriction: bias } : {}),
    });
    const rows = suggestions.flatMap(({ placePrediction: p }) =>
      p
        ? [{
            id: p.placeId,
            label: p.text.toString(),
            point: async () => {
              try {
                const place = p.toPlace();
                await place.fetchFields({ fields: ["location"] });
                session = undefined;
                return place.location ? { lat: place.location.lat(), lng: place.location.lng() } : null;
              } catch {
                return null;
              }
            },
          }]
        : [],
    );
    if (rows.length) return rows;
  } catch {
    // Places is unavailable: fall through to the geocoder.
  }
  try {
    const request: google.maps.GeocoderRequest = { address: q, componentRestrictions: { country: "IN" } };
    if (bias) {
      const maps = await loadGoogleMaps();
      request.bounds = new maps.LatLngBounds({ lat: bias.south, lng: bias.west }, { lat: bias.north, lng: bias.east });
    }
    return (await geocode(request)).slice(0, 5).map((r) => ({
      id: r.place_id,
      label: r.formatted_address,
      point: async () => ({ lat: r.geometry.location.lat(), lng: r.geometry.location.lng() }),
    }));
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
