// Cities, areas and Google Maps link helpers. Pure functions, no network.
// We deliberately use plain Google Maps *links* (not the Maps JavaScript API), so there is no API key,
// no billing and nothing to secure on the client.

export type City = {
  name: string;
  state: string;
  lat: number;
  lng: number;
  areas: readonly string[];
};

export const CITIES: readonly City[] = [
  {
    name: "Nagpur",
    state: "Maharashtra",
    lat: 21.1458,
    lng: 79.0882,
    areas: [
      "Dharampeth",
      "Sitabuldi",
      "Manish Nagar",
      "Sadar",
      "Itwari",
      "Pratap Nagar",
      "Wardha Road",
      "Hingna",
    ],
  },
  {
    name: "Kamthi",
    state: "Maharashtra",
    lat: 21.2333,
    lng: 79.2,
    areas: [],
  },
  {
    name: "Kamptee",
    state: "Maharashtra",
    lat: 21.2333,
    lng: 79.2,
    areas: [],
  },
  {
    name: "Umred",
    state: "Maharashtra",
    lat: 20.85,
    lng: 79.33,
    areas: [],
  },
  {
    name: "Ramtek",
    state: "Maharashtra",
    lat: 21.4,
    lng: 79.33,
    areas: [],
  },
  {
    name: "Katol",
    state: "Maharashtra",
    lat: 21.27,
    lng: 78.58,
    areas: [],
  },
  {
    name: "Wardha",
    state: "Maharashtra",
    lat: 20.7453,
    lng: 78.6022,
    areas: ["Civil Lines", "Station Road", "Ramnagar", "Sawangi"],
  },
  {
    name: "Hinganghat",
    state: "Maharashtra",
    lat: 20.5484,
    lng: 78.8411,
    areas: [],
  },
  {
    name: "Amravati",
    state: "Maharashtra",
    lat: 20.9374,
    lng: 77.7796,
    areas: ["Camp", "Rajapeth", "Badnera Road", "Gadge Nagar"],
  },
  {
    name: "Mumbai",
    state: "Maharashtra",
    lat: 19.076,
    lng: 72.8777,
    areas: ["Andheri", "Bandra", "Borivali", "Dadar", "Powai", "Thane"],
  },
  {
    name: "Pune",
    state: "Maharashtra",
    lat: 18.5204,
    lng: 73.8567,
    areas: ["Kothrud", "Hadapsar", "Wakad", "Baner", "Viman Nagar"],
  },
  {
    name: "Nashik",
    state: "Maharashtra",
    lat: 19.9975,
    lng: 73.7898,
    areas: ["College Road", "Nashik Road", "Panchavati", "Satpur"],
  },
  {
    name: "Indore",
    state: "Madhya Pradesh",
    lat: 22.7196,
    lng: 75.8577,
    areas: ["Vijay Nagar", "Palasia", "Rajwada", "Bhawarkuan"],
  },
  {
    name: "Bengaluru",
    state: "Karnataka",
    lat: 12.9716,
    lng: 77.5946,
    areas: ["Indiranagar", "Koramangala", "HSR Layout", "Whitefield", "Jayanagar"],
  },
  {
    name: "Hyderabad",
    state: "Telangana",
    lat: 17.385,
    lng: 78.4867,
    areas: ["Madhapur", "Gachibowli", "Banjara Hills", "Kukatpally", "Secunderabad"],
  },
  {
    name: "Delhi",
    state: "Delhi NCR",
    lat: 28.6139,
    lng: 77.209,
    areas: ["Dwarka", "Rohini", "Saket", "Laxmi Nagar", "Janakpuri"],
  },
];

// Suggestions only. The city field remains free text for every Indian city or town.
export const CITY_NAMES: readonly string[] = [...new Set([
  ...CITIES.map((c) => c.name),
  "Agra", "Ahmedabad", "Ajmer", "Akola", "Aligarh", "Amritsar", "Aurangabad",
  "Bareilly", "Belagavi", "Bhopal", "Bhubaneswar", "Chandigarh", "Chennai",
  "Coimbatore", "Cuttack", "Dehradun", "Dhanbad", "Faridabad", "Gandhinagar",
  "Ghaziabad", "Gorakhpur", "Gurugram", "Guwahati", "Gwalior", "Howrah",
  "Jabalpur", "Jaipur", "Jalandhar", "Jammu", "Jamnagar", "Jamshedpur",
  "Jhansi", "Jodhpur", "Kanpur", "Kochi", "Kolhapur", "Kolkata", "Kota",
  "Kozhikode", "Latur", "Lucknow", "Ludhiana", "Madurai", "Mangaluru",
  "Meerut", "Mysuru", "Navi Mumbai", "Noida", "Panaji", "Patna", "Prayagraj",
  "Raipur", "Rajkot", "Ranchi", "Rourkela", "Salem", "Sangli", "Shimla",
  "Siliguri", "Solapur", "Srinagar", "Surat", "Thane", "Thiruvananthapuram",
  "Tiruchirappalli", "Udaipur", "Ujjain", "Vadodara", "Varanasi", "Vasai-Virar",
  "Vijayawada", "Visakhapatnam"
])];
export const DEFAULT_CITY = "";
export const DEFAULT_AREA = "";

/** Cities staff switched on (see service-cities). They count as known cities too. */
let extraCities: readonly City[] = [];
export const setExtraCities = (list: readonly City[]) => {
  extraCities = list;
};
export const findCity = (name: string): City | undefined => {
  const key = name.trim().toLowerCase();
  return CITIES.find((c) => c.name.toLowerCase() === key) ?? extraCities.find((c) => c.name.toLowerCase() === key);
};
export const areasOf = (city: string): readonly string[] =>
  findCity(city)?.areas ?? [];

/** Normalize a user-entered Indian city/town without restricting it to the suggestion list. */
export const normalizeCityName = (value: string): string =>
  value.trim().replace(/\s+/g, " ");

export const isValidCityName = (value: string): boolean => {
  const city = normalizeCityName(value);
  return city.length >= 2 && city.length <= 80 && /^[\p{L}][\p{L} .'-]*[\p{L}]$|^[\p{L}]{2}$/u.test(city);
};

const editDistance = (a: string, b: string): number => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length]!;
};

/** Suggest a likely typo only; callers must ask the user before applying it. */
export const suggestCityName = (value: string): string | undefined => {
  const city = normalizeCityName(value);
  if (city.length < 4 || !isValidCityName(city)) return undefined;
  const lower = city.toLocaleLowerCase();
  let best: { name: string; distance: number } | undefined;
  for (const name of CITY_NAMES) {
    const distance = editDistance(lower, name.toLocaleLowerCase());
    if (distance > Math.max(1, Math.floor(lower.length * 0.2))) continue;
    if (!best || distance < best.distance) best = { name, distance };
  }
  return best && best.name.toLocaleLowerCase() !== lower ? best.name : undefined;
};

type Point = { lat: number; lng: number };
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Great-circle distance in km. Roads are longer, so callers treat it as "at least this far". */
export function haversineKm(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Straight-line distance between two city centres in whole km, or null for an unknown city. */
export function cityDistanceKm(a: string, b: string): number | null {
  const from = findCity(a);
  const to = findCity(b);
  if (!from || !to) return null;
  return Math.round(haversineKm(from, to));
}

/** Jobs and applicants must be within this many km of each other. */
export const MAX_JOB_KM = 200;
/** Distance between the person's city and a job location such as "Nagpur, Sitabuldi"; null when unknown. */
export function jobDistanceKm(fromCity: string, location: string): number | null {
  for (const part of location.split(/[,·\-|/]/)) {
    const km = cityDistanceKm(fromCity, part.trim());
    if (km !== null) return km;
  }
  return null;
}

// ---------- Google Maps links ----------
export type GeoPoint = { lat: number; lng: number };
const validPoint = (p: GeoPoint) =>
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lng) <= 180;
const coord = (n: number) => n.toFixed(6);

/** Opens Google Maps with a pin at the point. */
export const mapsPinUrl = (p: GeoPoint) =>
  validPoint(p)
    ? `https://www.google.com/maps/search/?api=1&query=${coord(p.lat)},${coord(p.lng)}`
    : "";
/** Opens turn-by-turn directions to the point or the address text. */
export const mapsDirectionsUrl = (to: GeoPoint | string) =>
  typeof to === "string"
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}`
    : validPoint(to)
      ? `https://www.google.com/maps/dir/?api=1&destination=${coord(to.lat)},${coord(to.lng)}`
      : "";
/** Searches Google Maps for an address typed by a person. */
export const mapsSearchUrl = (text: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text.trim())}`;

const MAPS_HOSTS = new Set([
  "www.google.com",
  "google.com",
  "maps.google.com",
  "www.google.co.in",
  "google.co.in",
]);
const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl"]);
/**
 * True only for https links that really point at Google Maps. Used before showing a pasted
 * "share location" link as a button, so a person cannot slip in a phishing address.
 */
export function isSafeMapsUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || url.username || url.password) return false;
    if (MAPS_HOSTS.has(url.hostname)) return url.pathname.startsWith("/maps");
    if (SHORT_HOSTS.has(url.hostname))
      return url.hostname === "maps.app.goo.gl" || url.pathname.startsWith("/maps");
    return false;
  } catch {
    return false;
  }
}

/** The link the worker taps: a pasted safe link wins, then exact coordinates, then an address search. */
export function bestMapsLink(input: {
  lat?: number;
  lng?: number;
  pasted?: string;
  address?: string;
}) {
  if (input.pasted && isSafeMapsUrl(input.pasted)) return input.pasted.trim();
  if (input.lat !== undefined && input.lng !== undefined) {
    const pin = mapsPinUrl({ lat: input.lat, lng: input.lng });
    if (pin) return pin;
  }
  return input.address?.trim() ? mapsSearchUrl(input.address) : "";
}
