/// <reference types="google.maps" />
// Google Maps is loaded only when a map is actually shown (each load is billed), and only in the browser.
// The key is public by design: restrict it to your website address in Google Cloud (HTTP referrers) and to the
// Maps JavaScript API and Geocoding API.
const KEY = (import.meta.env["VITE_GOOGLE_MAPS_API_KEY"] as string | undefined)?.trim() ?? "";

export const mapsConfigured = KEY !== "";

let loading: Promise<typeof google.maps> | null = null;

/** Resolves with the Google Maps library, or rejects when there is no key or the script cannot load. */
export function loadGoogleMaps(): Promise<typeof google.maps> {
  if (typeof window === "undefined")
    return Promise.reject(new Error("Maps only run in the browser."));
  if (!KEY) return Promise.reject(new Error("Maps are not set up."));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&v=weekly&language=en&region=IN&loading=async&callback=__sabMapsReady`;
    s.async = true;
    (window as unknown as Record<string, () => void>)["__sabMapsReady"] = () =>
      resolve(window.google.maps);
    s.onerror = () => {
      loading = null;
      reject(new Error("Could not load the map."));
    };
    document.head.appendChild(s);
  });
  return loading;
}
