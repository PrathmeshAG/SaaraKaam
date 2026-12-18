import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { bookingProblem, buildBooking, expire } from "../src/domain/engine.js";
import { defaultAdminSettings } from "../src/shared/admin-data.js";
import { haversineKm } from "../src/shared/geo.js";
import { cityForPoint, effectiveRadiusKm } from "../src/shared/service-cities.js";
import { seedWorkers, serveabilityAtPoint, type Worker, type TravelMode } from "../src/shared/workers.js";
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
  it.each(radiusOptions)("applies each home radius (%i km) across Nagpur, Kamthi, Umred, Ramtek and Katol for all travel options", (radius) => {
    for (const mode of ["local", "nearby", "anywhere"] as const) {
      const worker = makeWorker(mode, radius);
      for (const town of towns) {
        const distance = haversineKm(home, town);
        const fit = serveabilityAtPoint(worker, town, 500, town.name, "");
        const effectiveRadius = effectiveRadiusKm(radius, "Nagpur");
        if (distance <= effectiveRadius) {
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
      const farInput = {
        city: "Nagpur", area: "", address: "Far address outside the travel radius",
        lat: farPoint.lat, lng: farPoint.lng, estimate: 0,
      };
      expect(bookingProblem(makeWorker("local", radius), "customer-1", farInput, defaultAdminSettings(), false)).toContain("works within");
      expect(bookingProblem(makeWorker("nearby", radius, 75), "customer-1", farInput, defaultAdminSettings(), false)).toContain("travels up to 75 km");
    }
  });

  it("shows the outstation minimum but requires server-validated customer consent, without changing the estimate", () => {
    const point = towns.find((town) => town.name === "Katol")!;
    for (const mode of ["nearby", "anywhere"] as const) {
      const worker = makeWorker(mode, 10, 75);
      const fit = serveabilityAtPoint(worker, point, 0, "Katol", "");
      expect(fit.ok, `${mode}: ${fit.distanceKm} km — ${fit.message}`).toBe(true);
      expect(fit.needsBudget).toBe(true);
      expect(fit.minOrder).toBe(500);
      expect(fit.message).toContain("₹500");
      const belowMinimum = serveabilityAtPoint(worker, point, 499, "Katol", "");
      expect(belowMinimum.ok).toBe(true);
      expect(belowMinimum.needsBudget).toBe(true);

      const input = {
        city: "Katol", area: "", address: "Main market, Katol",
        lat: point.lat, lng: point.lng, estimate: 499,
      };
      expect(bookingProblem(worker, "customer-1", input, defaultAdminSettings(), false)).toBeNull();

      const base = {
        id: "booking-location-1", at: "2026-10-27T10:00:00.000Z", ...input,
        kind: "fixed" as const, urgent: true, date: "2026-10-27", time: "ASAP",
        sizeLabel: "Small", problem: "Repair a leaking pipe", note: "",
      };
      const missingConsent = buildBooking(worker, { id: "customer-1", name: "Customer", phone: "9000000001" },
        base, defaultAdminSettings(), "booking-location-1", "group-location-1");
      expect("error" in missingConsent ? missingConsent.error : "").toContain("accept");

      const underAcceptedAmount = buildBooking(worker, { id: "customer-1", name: "Customer", phone: "9000000001" },
        { ...base, outstationMinimumAccepted: true, outstationMinimumOrder: 499 },
        defaultAdminSettings(), "booking-location-1", "group-location-1");
      expect("error" in underAcceptedAmount ? underAcceptedAmount.error : "").toContain("accept");

      const accepted = buildBooking(worker, { id: "customer-1", name: "Customer", phone: "9000000001" },
        { ...base, outstationMinimumAccepted: true, outstationMinimumOrder: 500 },
        defaultAdminSettings(), "booking-location-1", "group-location-1");
      expect("error" in accepted ? accepted.error : accepted.booking.status).toBe("Requested");
      if (!("error" in accepted)) {
        expect(accepted.booking.servicePrice).toBe(499);
        expect(accepted.booking.outstation).toBe(true);
        expect(accepted.booking.outstationMinimumAccepted).toBe(true);
        expect(accepted.booking.outstationMinimumOrder).toBe(500);
        expect(accepted.notice.text).toContain("customer accepted minimum order ₹500");
      }
    }
  });


  it("returns applied referral credit when an accepted booking expires unpaid, without refunding uncharged money or taking a lead", () => {
    const point = towns.find((town) => town.name === "Katol")!;
    const worker = makeWorker("anywhere", 10, 75);
    const built = buildBooking(worker, { id: "customer-1", name: "Customer", phone: "9000000001" }, {
      id: "booking-credit-expiry", at: "2026-10-27T10:00:00.000Z",
      city: "Katol", area: "", address: "Main market, Katol",
      lat: point.lat, lng: point.lng, estimate: 499, kind: "fixed", urgent: true,
      date: "2026-10-27", time: "ASAP", sizeLabel: "Small",
      problem: "Repair a leaking pipe", note: "",
      outstationMinimumAccepted: true, outstationMinimumOrder: 500,
    }, defaultAdminSettings(), "booking-credit-expiry", "group-credit-expiry");
    expect("error" in built).toBe(false);
    if ("error" in built) return;

    const unpaid = {
      ...built.booking,
      status: "Awaiting payment" as const,
      payBy: "2026-10-27T11:00:00.000Z",
      creditUsed: 1,
    };
    const outcome = expire(unpaid, "2026-10-28T11:00:00.000Z");
    expect(outcome?.ok).toBe(true);
    if (!outcome || !outcome.ok) return;
    expect(outcome.booking.status).toBe("Expired");
    expect(outcome.effects.creditBack).toBe(1);
    expect(outcome.effects.refunds).toHaveLength(0);
    expect(outcome.effects.worker.leadCredits).toBeUndefined();
  });

  it("matches pin-based workers only inside live service cities and Venawadi village (unlisted in the city table)", () => {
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
      const point = { lat: place.lat, lng: place.lng };
      const worker = { ...makeWorker("local", 10), city: placeName, lat: place.lat, lng: place.lng };
      const fit = serveabilityAtPoint(worker, point, 0, placeName, "");
      const liveCity = cityForPoint(point);
      if (!liveCity) {
        expect(fit.ok, place.name).toBe(false);
        expect(fit.kind, place.name).toBe("none");
        expect(fit.message, place.name).toContain("not live");
        continue;
      }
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
      outstationMinimumAccepted: true, outstationMinimumOrder: 500,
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
    const closerOwner = await s.login("9000000192");
    const closer = await s.core.saveWorker(closerOwner.id, {
      trade: "plumber",
      city: "Nagpur",
      area: "Dharampeth",
      lat: 21.2328,
      lng: 79.1995,
      price: 250,
      accepting: true,
      travel: { mode: "nearby", localRadiusKm: 25, maxTripKm: 75, minOutstationOrder: 500, outstationNote: "" },
    });
    const response = await s.call("GET", "/workers?city=Kamthi&trade=plumber&lat=21.2333&lng=79.2", null);
    expect(response.status).toBe(200);
    const rows = response.body["workers"] as Record<string, unknown>[];
    const listed = rows.find((item) => item["id"] === worker.id);
    expect(listed?.["matchKind"]).toBe("local");
    expect(listed).not.toHaveProperty("matchMinOrder");
    expect(listed).toHaveProperty("matchDistanceKm");
    expect(listed).not.toHaveProperty("lat");
    expect(listed).not.toHaveProperty("lng");
    expect(rows[0]?.["id"]).toBe(closer.id);
    expect(rows.findIndex((item) => item["id"] === closer.id)).toBeLessThan(rows.findIndex((item) => item["id"] === worker.id));
  });

  it("uses an exact custom home radius for discovery and booking, and persists edits", async () => {
    const custom = makeWorker("local", 35);
    const effectiveRadius = effectiveRadiusKm(35, "Nagpur");
    const within = { lat: home.lat + (effectiveRadius * 0.8) / 111, lng: home.lng };
    const outside = { lat: home.lat + (effectiveRadius * 1.2) / 111, lng: home.lng };
    expect(haversineKm(home, within)).toBeLessThan(effectiveRadius);
    expect(haversineKm(home, outside)).toBeGreaterThan(effectiveRadius);
    expect(serveabilityAtPoint(custom, within, 0, "Nagpur", "").ok).toBe(true);
    expect(serveabilityAtPoint(custom, outside, 0, "Nagpur", "").ok).toBe(false);
    const withinBooking = { city: "Nagpur", area: "", address: "Near home", lat: within.lat, lng: within.lng, estimate: 300 };
    const outsideBooking = { ...withinBooking, lat: outside.lat, lng: outside.lng };
    expect(bookingProblem(custom, "customer-custom", withinBooking, defaultAdminSettings(), false)).toBeNull();
    expect(bookingProblem(custom, "customer-custom", outsideBooking, defaultAdminSettings(), false)).toContain(`${effectiveRadius} km`);

    config.seedSample = false;
    const s = await setup("memory");
    const owner = await s.login("9000000192");
    const saved = await s.core.saveWorker(owner.id, {
      trade: "plumber", city: "Nagpur", area: "Dharampeth",
      travel: { mode: "local", localRadiusKm: 20, maxTripKm: 0, minOutstationOrder: 0, outstationNote: "" },
    });
    expect(saved.travel.localRadiusKm).toBe(20);
    const edited = await s.core.saveWorker(owner.id, { travel: { ...saved.travel, localRadiusKm: 25 } });
    expect(edited.travel.localRadiusKm).toBe(25);
    const persisted = await s.store.get<Worker>("workers", saved.id);
    expect(persisted?.travel.localRadiusKm).toBe(25);
    await expect(s.core.saveWorker(owner.id, {
      travel: { ...edited.travel, localRadiusKm: 26 },
    })).rejects.toThrow("up to 25 km");
    for (const invalid of [0, 1.5, 201]) {
      await expect(s.core.saveWorker(owner.id, {
        travel: { ...edited.travel, localRadiusKm: invalid },
      })).rejects.toThrow("Enter a distance between 1 and 200 km");
    }
  });
  it("ignores legacy saved mohallas for same-city discovery and booking", () => {
    const legacy = { ...makeWorker("local", 25), serviceAreas: ["Other Mohalla"] };
    const fit = serveabilityAtPoint(legacy, home, 250, "Nagpur", "Dharampeth");
    expect(fit.ok).toBe(true);
    expect(fit.kind).toBe("local");
    const input = {
      city: "Nagpur", area: "Dharampeth", address: "Near main market",
      lat: home.lat, lng: home.lng, estimate: 250,
    };
    expect(bookingProblem(legacy, "customer-legacy-area", input, defaultAdminSettings(), false)).toBeNull();
  });
});

