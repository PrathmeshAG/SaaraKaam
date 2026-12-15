// Live service cities. Staff decide which cities are open and how far a worker may go inside each one.
// Same file is used by the website and the server, so a booking is judged by one rule everywhere.
import { haversineKm, setExtraCities } from "./geo";

export type ServiceCity = {
  /** Stable id, for example "nagpur". */
  slug: string;
  name: string;
  state: string;
  /** City centre. */
  lat: number;
  lng: number;
  /** Farthest a worker based in this city may travel for local work, and how far the city's map reaches. */
  maxRadiusKm: number;
  /** Only live cities take local bookings. */
  live: boolean;
  areas?: string[] | undefined;
};

const city = (name: string, lat: number, lng: number, maxRadiusKm: number, areas: string[] = []): ServiceCity => ({
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
  name,
  state: "Maharashtra",
  lat,
  lng,
  maxRadiusKm,
  live: true,
  areas,
});

/** Used until staff save their own list. Nagpur, Pune, Chandrapur, Wardha and the other Vidarbha cities. */
export const DEFAULT_SERVICE_CITIES: readonly ServiceCity[] = [
  city("Nagpur", 21.1458, 79.0882, 25, ["Dharampeth", "Sitabuldi", "Manish Nagar", "Sadar", "Itwari", "Pratap Nagar", "Wardha Road", "Hingna", "Kamptee"]),
  city("Pune", 18.5204, 73.8567, 35, ["Kothrud", "Hadapsar", "Wakad", "Baner", "Viman Nagar"]),
  city("Chandrapur", 19.9615, 79.2961, 15),
  city("Wardha", 20.7453, 78.6022, 12, ["Civil Lines", "Station Road", "Ramnagar", "Sawangi", "Pipri", "Salod"]),
  city("Amravati", 20.9374, 77.7796, 15, ["Camp", "Rajapeth", "Badnera Road", "Gadge Nagar"]),
  city("Akola", 20.7096, 77.0082, 12),
  city("Yavatmal", 20.3899, 78.1307, 10),
  city("Gondia", 21.4624, 80.1961, 10),
  city("Bhandara", 21.167, 79.65, 10),
  city("Gadchiroli", 20.1849, 79.9948, 8),
  city("Buldhana", 20.5292, 76.1842, 8),
  city("Washim", 20.1039, 77.1333, 8),
  city("Hinganghat", 20.5484, 78.8411, 8),
  city("Katol", 21.27, 78.58, 8),
  city("Umred", 20.85, 79.33, 8),
  city("Ramtek", 21.4, 79.33, 8),
];

let registry: readonly ServiceCity[] = DEFAULT_SERVICE_CITIES;
const syncGeo = () =>
  setExtraCities(registry.map((c) => ({ name: c.name, state: c.state, lat: c.lat, lng: c.lng, areas: c.areas ?? [] })));
syncGeo();

const validCity = (c: Partial<ServiceCity> | null | undefined): c is ServiceCity =>
  Boolean(c) &&
  typeof c!.slug === "string" && c!.slug.length > 0 &&
  typeof c!.name === "string" && c!.name.trim().length >= 2 &&
  Number.isFinite(c!.lat) && Number.isFinite(c!.lng) &&
  Number.isFinite(c!.maxRadiusKm) && (c!.maxRadiusKm as number) >= 1;

/** Replace the list with what the server sent. An empty or broken list keeps the built-in one. */
export function setServiceCities(list: readonly Partial<ServiceCity>[] | null | undefined) {
  const clean = (list ?? []).filter(validCity).map((c) => ({ ...c, live: c.live !== false }));
  registry = clean.length ? clean : DEFAULT_SERVICE_CITIES;
  syncGeo();
}
export const getServiceCities = (): readonly ServiceCity[] => registry;
export const liveServiceCities = (): ServiceCity[] => registry.filter((c) => c.live);
export const findServiceCity = (name: string | undefined | null): ServiceCity | undefined => {
  const key = (name ?? "").trim().toLowerCase();
  return key ? registry.find((c) => c.name.toLowerCase() === key) : undefined;
};

type Point = { lat: number; lng: number };

/** The live city this spot belongs to (inside the city's radius), or null. The most central match wins. */
export function cityForPoint(point: Point): { city: ServiceCity; km: number } | null {
  let best: { city: ServiceCity; km: number; ratio: number } | null = null;
  for (const c of registry) {
    if (!c.live) continue;
    const km = haversineKm(point, c);
    if (km > c.maxRadiusKm) continue;
    const ratio = km / c.maxRadiusKm;
    if (!best || ratio < best.ratio) best = { city: c, km, ratio };
  }
  return best ? { city: best.city, km: Math.round(best.km) } : null;
}
/** Match a Google Places locality against the canonical live-city area registry. */
export function cityForArea(areaName: string): ServiceCity | null {
  const keys = areaName.split(",").map((part) => part.trim().toLocaleLowerCase()).filter(Boolean);
  if (!keys.length) return null;
  const match = registry.find((candidate) =>
    candidate.live && (candidate.areas ?? []).some((area) => keys.includes(area.trim().toLocaleLowerCase())),
  );
  return match ?? null;
}

/** Prefer an explicitly recognized locality; otherwise require the point to be inside a live city radius. */
export function resolveServiceCityForPlace(point: Point, areaName = ""): { city: ServiceCity; km: number } | null {
  const areaCity = cityForArea(areaName);
  if (areaCity) return { city: areaCity, km: Math.round(haversineKm(point, areaCity)) };
  return cityForPoint(point);
}
\n/** The closest live city, however far. For a helpful "nearest live city is ..." message. */
export function nearestLiveCity(point: Point): { city: ServiceCity; km: number } | null {
  let best: { city: ServiceCity; km: number } | null = null;
  for (const c of registry) {
    if (!c.live) continue;
    const km = haversineKm(point, c);
    if (!best || km < best.km) best = { city: c, km };
  }
  return best ? { city: best.city, km: Math.round(best.km) } : null;
}
/** Is this spot inside this city's radius? */
export const insideCity = (point: Point, c: ServiceCity) => haversineKm(point, c) <= c.maxRadiusKm;

/** Distance choices a worker may pick in a city, never above the city's limit. */
export function radiusChoices(c: ServiceCity | undefined): number[] {
  const cap = c?.maxRadiusKm ?? 10;
  return [...[3, 5, 10, 15, 20, 25, 30].filter((km) => km < cap), Math.floor(cap)];
}
export const defaultRadiusKm = (c: ServiceCity | undefined) => Math.min(10, Math.floor(c?.maxRadiusKm ?? 10));
/** A worker's radius, never above their city's limit. Unknown (older) cities get a safe 15 km. */
export function effectiveRadiusKm(radiusKm: number, cityName: string): number {
  const cap = findServiceCity(cityName)?.maxRadiusKm ?? 15;
  return Math.max(1, Math.min(Number.isFinite(radiusKm) ? radiusKm : 10, cap));
}
/** A box around the city, for keeping a map and search inside it. */
export function cityBounds(c: ServiceCity, extraKm = 2) {
  const km = c.maxRadiusKm + extraKm;
  const dLat = km / 111;
  const dLng = km / (111 * Math.max(0.2, Math.cos((c.lat * Math.PI) / 180)));
  return { south: c.lat - dLat, north: c.lat + dLat, west: c.lng - dLng, east: c.lng + dLng };
}
export const liveCityNames = () => liveServiceCities().map((c) => c.name).join(", ");
