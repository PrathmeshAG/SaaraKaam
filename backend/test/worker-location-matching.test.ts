import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { bookingProblem, buildBooking } from "../src/domain/engine.js";
import { defaultAdminSettings } from "../src/shared/admin-data.js";
import { haversineKm } from "../src/shared/geo.js";
import { isValidLocalRadiusKm, seedWorkers, serveabilityAtPoint, type Worker, type TravelMode } from "../src/shared/workers.js";
import { setup } from "./helpers.js";

const home = { lat: 21.1458, lng: 79.0882 }; // Nagpur
const towns = [
  { name: "Nagpur", lat: 21.1458, lng: 79.0882 },
  { name: "Kamthi", lat: 21.2333, lng: 79.2 },
  { name: "Umred", lat: 20.85, lng: 79.33 },
  { name: "Ramtek", lat: 21.4, lng: 79.33 },
  { name: "Katol", lat: 21.27, lng: 78.58 },
];
const radiusOptions = [10, 25, 50, 75] as const;
const makeWorker = (mode: TravelMode, localRadiusKm: number, maxTripKm = 75): Worker => ({
  ...seedWorkers()[0]!,
  id: "location-test-worker",
  ownerId: "worker-owner",
  city: "Nagpur",
  area: "Dharampeth",
  lat: home.lat,
  lng: home.lng,
  price: 250,
  accepting: true,
  leadCredits: 1,
  status: "Live",
  travel: {
    mode,
    localRadiusKm,
    maxTripKm,
    minOutstationOrder: mode === "local" ? 0 : 500,
    outstationNote: "",
  },
});

const oldSeedSample = config.seedSample;
afterEach(() => { config.seedSample = oldSeedSample; });

describe("pin-based worker discovery", () => {
  it("validates custom home radii as whole kilometres from 1 through 200", () => {
    for (const value of [1, 37, 199, 200]) expect(isValidLocalRadiusKm(value)).toBe(true);
    for (const value of [0, 201, 1.5, -1, "37", Number.NaN]) expect(isValidLocalRadiusKm(value)).toBe(false);
  });

  it("uses the exact custom home radius for customer matching and the booking re-check", () => {
    const worker = makeWorker("local", 32);
    const inside = { lat: home.lat + 0.25, lng: home.lng };
    const outside = { lat: home.lat + 0.31, lng: home.lng };
    expect(haversineKm(home, inside)).toBeLessThan(32);
    expect(haversineKm(home, outside)).toBeGreaterThan(32);
    expect(serveabilityAtPoint(worker, inside, 0, "Nagpur", "").ok).toBe(true);
    expect(serveabilityAtPoint(worker, outside, 0, "Nagpur", "").ok).toBe(false);
    const bookingInput = {
      city: "Nagpur", area: "", address: "12 Ring Road, Nagpur",
      lat: outside.lat, lng: outside.lng, estimate: 300,
    };
    expect(bookingProblem(worker, "customer-custom-radius", bookingInput, defaultAdminSettings(), false))
      .toContain("32 km");
  });

  it.each(radiusOptions)("applies each home radius (%i km) across Nagpur, Kamthi, Umred, Ramtek and Katol for all travel options", (radius) => {
    for (const mode of ["local", "nearby", "anywhere"] as const) {
      const worker = makeWorker(mode, radius);
      for (const town of towns) {
        const distance = haversineKm(home, town);
        const fit = serveabilityAtPoint(worker, town, 500, town.name, "");
        if (distance <= radius) {
          expect(fit.ok, `${mode} / ${radius} km / ${town.name}`).toBe(true);
          expect(fit.kind).toBe("local");
        } else if (mode === "local") {
          expect(fit.ok, `${mode} / ${radius} km / ${town.name}`).toBe(false);
        } else if (mode === "nearby") {
          expect(fit.ok, `${mode} / ${radius} km / ${town.name}`).toBe(distance <= 75);
          if (fit.ok) {
            expect(fit.kind).toBe("outstation");
            expect(fit.minOrder).toBe(500);
          }
        } else {
          expect(fit.ok, `${mode} / ${radius} km / ${town.name}`).toBe(true);
          expect(fit.kind).toBe("outstation");
          expect(fit.minOrder).toBe(500);
        }
      }
    }
  });

  it("enforces the Nearby distance cap while Anywhere can go farther for its minimum order", () => {
    const farPoint = { lat: 22.1, lng: 79.0882 }; // roughly 106 km north of Nagpur
    for (const radius of radiusOptions) {
      const local = serveabilityAtPoint(makeWorker("local", radius), farPoint, 0, "Nagpur", "");
      const nearby = serveabilityAtPoint(makeWorker("nearby", radius, 75), farPoint, 0, "Nagpur", "");
      const anywhere = serveabilityAtPoint(makeWorker("anywhere", radius), farPoint, 0, "Nagpur", "");
      expect(local.ok).toBe(false);
      expect(nearby.ok).toBe(false);
      expect(anywhere.ok).toBe(true);
      expect(anywhere.needsBudget).toBe(true);
      expect(anywhere.minOrder).toBe(500);
    }
  });

  it("labels nearby and anywhere travel with the minimum order and rejects under-budget bookings", () => {
    const point = towns.find((town) => town.name === "Katol")!;
    for (const mode of ["nearby", "anywhere"] as const) {
      const worker = makeWorker(mode, 10, 75);
      const fit = serveabilityAtPoint(worker, point, 0, "Katol", "");
      expect(fit.ok, `${mode}: ${fit.distanceKm} km — ${fit.message}`).toBe(true);
      expect(fit.needsBudget).toBe(true);
      expect(fit.minOrder).toBe(500);
      expect(fit.message).toContain("₹500");

      const input = {
        city: "Katol", area: "", address: "Main market, Katol",
        lat: point.lat, lng: point.lng, estimate: 499,
      };
      expect(bookingProblem(worker, "customer-1", input, defaultAdminSettings(), false)).toContain("₹500");
      expect(bookingProblem(worker, "customer-1", { ...input, estimate: 500 }, defaultAdminSettings(), false)).toBeNull();
      const built = buildBooking(worker, { id: "customer-1", name: "Customer", phone: "9000000001" }, {
        id: "booking-location-1", at: "2026-10-27T10:00:00.000Z", ...input,
        estimate: 500, kind: "fixed", urgent: true, date: "2026-10-27", time: "ASAP",
        sizeLabel: "Small", problem: "Repair a leaking pipe", note: "",
      }, defaultAdminSettings(), "booking-location-1", "group-location-1");
      expect("error" in built ? built.error : built.booking.status).toBe("Requested");
    }
  });

  it("matches pin-based workers across major Indian cities and Venawadi village (unlisted in the city table)", () => {
    const places = [
      { name: "Pune", lat: 18.5204, lng: 73.8567 },
      { name: "Delhi", lat: 28.6139, lng: 77.209 },
      { name: "Chennai", lat: 13.0827, lng: 80.2707 },
      { name: "Guwahati", lat: 26.1445, lng: 91.7362 },
      // Venawadi, a village in Bhor taluka, Pune district; intentionally absent from CITIES.
      { name: "Venawadi village", lat: 18.1457, lng: 73.8245 },
    ];
    for (const place of places) {
      const placeName = place.name === "Venawadi village" ? "" : place.name;
      const worker = { ...makeWorker("local", 10), city: placeName, lat: place.lat, lng: place.lng };
      const fit = serveabilityAtPoint(worker, { lat: place.lat, lng: place.lng }, 0, placeName, "");
      expect(fit.ok, place.name).toBe(true);
      expect(fit.kind, place.name).toBe("local");
      expect(fit.distanceKm, place.name).toBe(0);
    }
  });

  it("matches a Nearby worker across state borders using coordinates alone", () => {
    // Kolhapur, Maharashtra -> Sankeshwar, Karnataka: a short cross-state trip.
    const workerPin = { lat: 16.705, lng: 74.243 };
    const customerPin = { lat: 16.26, lng: 74.48 };
    const distance = haversineKm(workerPin, customerPin);
    expect(distance).toBeLessThan(75);
    const worker = {
      ...makeWorker("nearby", 10, 75),
      city: "Kolhapur",
      lat: workerPin.lat,
      lng: workerPin.lng,
    };
    const fit = serveabilityAtPoint(worker, customerPin, 500, "Sankeshwar", "");
    expect(fit.ok).toBe(true);
    expect(fit.kind).toBe("outstation");
    expect(fit.minOrder).toBe(500);
    const input = {
      city: "Sankeshwar", area: "", address: "Main road, Sankeshwar",
      lat: customerPin.lat, lng: customerPin.lng, estimate: 500,
    };
    expect(bookingProblem(worker, "customer-cross-state", input, defaultAdminSettings(), false)).toBeNull();
    const built = buildBooking(worker, { id: "customer-cross-state", name: "Customer", phone: "9000000002" }, {
      id: "booking-cross-state", at: "2026-10-27T10:00:00.000Z", ...input,
      kind: "fixed", urgent: true, date: "2026-10-27", time: "ASAP",
      sizeLabel: "Small", problem: "Repair a leaking pipe", note: "",
    }, defaultAdminSettings(), "booking-cross-state", "group-cross-state");
    expect("error" in built ? built.error : built.booking.status).toBe("Requested");
  });

  it("keeps legacy workers without coordinates discoverable by city", () => {
    const legacy = { ...makeWorker("local", 25), lat: undefined, lng: undefined, city: "Nagpur" };
    const fit = serveabilityAtPoint(legacy, home, 0, "Nagpur", "");
    expect(fit.ok).toBe(true);
    expect(fit.kind).toBe("local");
  });

  it("returns approximate distance metadata but never the worker's home coordinates from the public API", async () => {
    config.seedSample = false;
    const s = await setup("memory");
    await s.core.saveSettings({ requireWorkerReview: false }, "location-test");
    const owner = await s.login("9000000191");
    const worker = await s.core.saveWorker(owner.id, {
      trade: "plumber",
      city: "Nagpur",
      area: "Dharampeth",
      lat: home.lat,
      lng: home.lng,
      price: 250,
      accepting: true,
      travel: { mode: "nearby", localRadiusKm: 25, maxTripKm: 75, minOutstationOrder: 500, outstationNote: "" },
    });
    const customRadiusSave = await s.call("PUT", "/me/worker", owner.token, {
      travel: { mode: "nearby", localRadiusKm: 37, maxTripKm: 75, minOutstationOrder: 500, outstationNote: "" },
    });
    expect(customRadiusSave.status).toBe(200);
    expect((await s.store.get<Worker>("workers", worker.id))?.travel.localRadiusKm).toBe(37);
    for (const invalidRadius of [0, 201, 37.5]) {
      const invalid = await s.call("PUT", "/me/worker", owner.token, {
        travel: { mode: "nearby", localRadiusKm: invalidRadius, maxTripKm: 75, minOutstationOrder: 500, outstationNote: "" },
      });
      expect(invalid.status).toBe(400);
    }
    const response = await s.call("GET", "/workers?city=Kamthi&trade=plumber&lat=21.2333&lng=79.2", null);
    expect(response.status).toBe(200);
    const listed = (response.body["workers"] as Record<string, unknown>[]).find((item) => item["id"] === worker.id);
    expect(listed?.["matchKind"]).toBe("local");
    expect(listed).not.toHaveProperty("matchMinOrder");
    expect(listed).toHaveProperty("matchDistanceKm");
    expect(listed).not.toHaveProperty("lat");
    expect(listed).not.toHaveProperty("lng");
  });
});
