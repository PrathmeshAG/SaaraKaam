// Ranking and nearness maths. Pure functions, no network. Names of the ideas, for the curious:
//  - Haversine distance and a geohash grid with its 8 neighbours (the same "look only in nearby cells" trick
//    delivery and ride apps use, so a search never scans every worker in India).
//  - Exponential distance decay: closer is better, but a far worker with a great record is not buried.
//  - ETA from distance with a road factor and a city speed (what ride apps show as "arrives in").
//  - Bayesian average rating (see workers.ts) so one 5-star review does not beat 120 good ones.
//  - Fair exposure: a few places in every list for newer workers (see fairOrder in workers.ts).
//  - Dispatch order: best few workers are offered the job one by one, each with a short time to say yes.
import { type GeoPoint, findCity, haversineKm } from "./geo.js";

const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";

export function encodeGeohash(p: GeoPoint, precision = 5): string {
  let latLo = -90;
  let latHi = 90;
  let lngLo = -180;
  let lngHi = 180;
  let hash = "";
  let bits = 0;
  let ch = 0;
  let even = true;
  while (hash.length < precision) {
    if (even) {
      const mid = (lngLo + lngHi) / 2;
      if (p.lng >= mid) {
        ch = (ch << 1) | 1;
        lngLo = mid;
      } else {
        ch <<= 1;
        lngHi = mid;
      }
    } else {
      const mid = (latLo + latHi) / 2;
      if (p.lat >= mid) {
        ch = (ch << 1) | 1;
        latLo = mid;
      } else {
        ch <<= 1;
        latHi = mid;
      }
    }
    even = !even;
    bits += 1;
    if (bits === 5) {
      hash += BASE32[ch];
      bits = 0;
      ch = 0;
    }
  }
  return hash;
}
export function decodeGeohash(hash: string): GeoPoint & { latErr: number; lngErr: number } {
  let latLo = -90;
  let latHi = 90;
  let lngLo = -180;
  let lngHi = 180;
  let even = true;
  for (const c of hash) {
    const v = BASE32.indexOf(c);
    for (let mask = 16; mask > 0; mask >>= 1) {
      if (even) {
        const mid = (lngLo + lngHi) / 2;
        if (v & mask) lngLo = mid;
        else lngHi = mid;
      } else {
        const mid = (latLo + latHi) / 2;
        if (v & mask) latLo = mid;
        else latHi = mid;
      }
      even = !even;
    }
  }
  return {
    lat: (latLo + latHi) / 2,
    lng: (lngLo + lngHi) / 2,
    latErr: (latHi - latLo) / 2,
    lngErr: (lngHi - lngLo) / 2,
  };
}
/** The cell and the 8 around it. */
export function geohashRing(hash: string): string[] {
  const c = decodeGeohash(hash);
  const out = new Set<string>();
  for (const dLat of [-2, 0, 2])
    for (const dLng of [-2, 0, 2]) {
      const lat = c.lat + dLat * c.latErr;
      const lng = ((((c.lng + dLng * c.lngErr + 180) % 360) + 360) % 360) - 180;
      if (lat >= -90 && lat <= 90) out.add(encodeGeohash({ lat, lng }, hash.length));
    }
  return [...out];
}

/** Cells of about 5 km (precision 5) → find everything near a point by looking at 9 cells, then measuring. */
export class GeoIndex<T> {
  private cells = new Map<string, Map<string, { p: GeoPoint; item: T }>>();
  private where = new Map<string, string>();
  constructor(private readonly precision = 5) {}
  set(id: string, p: GeoPoint, item: T) {
    this.remove(id);
    const cell = encodeGeohash(p, this.precision);
    if (!this.cells.has(cell)) this.cells.set(cell, new Map());
    this.cells.get(cell)!.set(id, { p, item });
    this.where.set(id, cell);
  }
  remove(id: string) {
    const cell = this.where.get(id);
    if (!cell) return;
    this.cells.get(cell)?.delete(id);
    this.where.delete(id);
  }
  /** Items within `km`, nearest first. Looks at rings of cells until the radius is covered (about 5 km per ring at precision 5). */
  near(p: GeoPoint, km: number): { item: T; km: number }[] {
    const rings = Math.max(1, Math.ceil(km / 4));
    let seen = new Set([encodeGeohash(p, this.precision)]);
    for (let r = 0; r < rings; r += 1) {
      const next = new Set(seen);
      for (const c of seen) for (const n of geohashRing(c)) next.add(n);
      seen = next;
    }
    const out: { item: T; km: number }[] = [];
    for (const cell of seen)
      for (const { p: q, item } of this.cells.get(cell)?.values() ?? []) {
        const d = haversineKm(p, q);
        if (d <= km) out.push({ item, km: d });
      }
    return out.sort((a, b) => a.km - b.km);
  }
}

/** 1 at the same spot, 0.5 at `halfKm`, and it keeps falling smoothly. */
export const distanceDecay = (km: number, halfKm = 4) => Math.pow(0.5, Math.max(0, km) / halfKm);
/** Minutes to arrive: straight line × road factor, at a typical city speed, plus a few minutes to get going. */
export const etaMinutes = (km: number, kmh = 22, roadFactor = 1.35) =>
  Math.max(5, Math.round(((km * roadFactor) / kmh) * 60 + 4));
export const etaLabel = (km: number) => {
  const m = etaMinutes(km);
  return m < 60 ? `~${m} min away` : `~${Math.round(m / 6) / 10} h away`;
};

/** Small, stable shift (up to ~3 km) so workers in different areas of one city are not all on the same dot. */
function areaOffset(area: string): GeoPoint {
  let h = 2166136261;
  for (const ch of area.toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const a = ((h >>> 0) % 3600) / 10;
  const r = 0.4 + (((h >>> 12) % 100) / 100) * 2.6;
  return {
    lat: (r * Math.cos((a * Math.PI) / 180)) / 111,
    lng: (r * Math.sin((a * Math.PI) / 180)) / 108,
  };
}
/** Where a worker is, best guess: their own pin if they set one, otherwise the city centre moved by their area. */
export function workerPoint(w: {
  city: string;
  area: string;
  lat?: number | undefined;
  lng?: number | undefined;
}): GeoPoint | null {
  // A worker's own pin is only ever used to about 1 km, so nobody can work out where they live.
  if (typeof w.lat === "number" && typeof w.lng === "number")
    return { lat: Math.round(w.lat * 100) / 100, lng: Math.round(w.lng * 100) / 100 };
  const c = findCity(w.city);
  if (!c) return null;
  const o = areaOffset(w.area || "centre");
  return { lat: c.lat + o.lat, lng: c.lng + o.lng };
}
/** Which known city is this point in (within `maxKm` of its centre)? */
export function nearestCity(
  p: GeoPoint,
  cities: readonly { name: string; lat: number; lng: number }[],
  maxKm = 45,
) {
  let best: { name: string; km: number } | null = null;
  for (const c of cities) {
    const km = haversineKm(p, c);
    if (km <= maxKm && (!best || km < best.km)) best = { name: c.name, km };
  }
  return best;
}

/**
 * Offer order for an urgent job: the top `k` by score, with the offer going to one worker at a time.
 * `offerSecs` is how long each has to say yes before the next one hears about it.
 */
export function dispatchPlan<T extends { id: string }>(
  ranked: readonly T[],
  k = 3,
  offerSecs = 45,
): { id: string; offerAfterSecs: number; expiresAfterSecs: number }[] {
  return ranked.slice(0, k).map((w, i) => ({
    id: w.id,
    offerAfterSecs: i * offerSecs,
    expiresAfterSecs: (i + 1) * offerSecs,
  }));
}
