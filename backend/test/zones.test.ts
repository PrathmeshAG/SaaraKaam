import { describe, expect, it } from "vitest";
import { slotsFor } from "../src/shared/schedule.js";
import { type ZoneRule, zoneOpen } from "../src/shared/zones.js";
import {
  GeoIndex, decodeGeohash, dispatchPlan, distanceDecay, encodeGeohash, etaMinutes, geohashRing, nearestCity, workerPoint,
} from "../src/shared/ranking.js";
import { CITIES } from "../src/shared/geo.js";
import { setup } from "./helpers.js";

const rule = (o: Partial<ZoneRule>): ZoneRule => ({ id: "z" + Math.random(), state: "", city: "", area: "", trade: "*", open: true, note: "", ...o });

describe("service zones", () => {
  it("most specific rule wins and 'off' wins a tie", () => {
    const rules = [
      rule({ city: "Nagpur", open: false }),
      rule({ city: "Nagpur", area: "Dharampeth", open: true }),
      rule({ city: "Pune", trade: "plumber", open: false }),
      rule({ state: "Karnataka", open: false }),
      rule({ city: "Delhi", open: true }),
      rule({ city: "Delhi", open: false }),
    ];
    expect(zoneOpen(rules, true, { city: "Nagpur", area: "Sadar" }, "plumber")).toBe(false);
    expect(zoneOpen(rules, true, { city: "Nagpur", area: "Dharampeth" }, "plumber")).toBe(true);
    expect(zoneOpen(rules, true, { city: "Pune" }, "plumber")).toBe(false);
    expect(zoneOpen(rules, true, { city: "Pune" }, "electrician")).toBe(true);
    expect(zoneOpen(rules, true, { city: "Bengaluru" }, "plumber")).toBe(false); // state rule via the city's state
    expect(zoneOpen(rules, true, { city: "Delhi" }, "plumber")).toBe(false); // tie → off
    expect(zoneOpen([], false, { city: "Jaipur" }, "plumber")).toBe(false); // default closed
  });

  it("a paused area refuses bookings and the pause is audited", async () => {
    const s = await setup("memory");
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const w = await s.login("9400000001");
    const wid = (await s.call("PUT", "/me/worker", w.token, {
      name: "Zone Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
      experienceYears: 5, languages: ["Hindi"], skills: ["Leaks"], price: 300, dayRate: 0, responseMins: 10, accepting: true,
      availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
    })).body["worker"].id;
    const c = await s.login("9400000002");
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const body = { workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "Some address here", lat: 21.1458, lng: 79.0882, date, time: slotsFor(wk, date, new Date(s.clock.t))[0], estimate: 300, kind: "fixed" };
    await s.core.saveSettings({ zones: [rule({ id: "z_1", city: "Nagpur", area: "Dharampeth", trade: "plumber", open: false, note: "Paused by local authority" })] }, "Boss <boss@sab.in>");
    const blocked = await s.call("POST", "/bookings", c.token, { ...body, id: "bk_zone_1" });
    expect(JSON.stringify(blocked.body)).toContain("Paused by local authority");
    await s.core.saveSettings({ zones: [] }, "Boss <boss@sab.in>");
    const ok = await s.call("POST", "/bookings", c.token, { ...body, id: "bk_zone_2" });
    expect(ok.body["bookings"]).toHaveLength(1);
    const audit = JSON.stringify(await s.core.auditLog());
    expect(audit).toContain("Paused plumber · Dharampeth, Nagpur");
    expect(audit).toContain("Removed rule");
  });
});

describe("ranking maths", () => {
  it("geohash round-trips and the ring has 9 cells", () => {
    const nagpur = { lat: 21.1458, lng: 79.0882 };
    const h = encodeGeohash(nagpur, 6);
    const d = decodeGeohash(h);
    expect(Math.abs(d.lat - nagpur.lat)).toBeLessThan(0.01);
    expect(Math.abs(d.lng - nagpur.lng)).toBeLessThan(0.01);
    expect(geohashRing(encodeGeohash(nagpur, 5))).toHaveLength(9);
  });
  it("finds only what is near, nearest first", () => {
    const idx = new GeoIndex<string>();
    const here = { lat: 21.1458, lng: 79.0882 };
    idx.set("a", { lat: 21.15, lng: 79.09 }, "close");
    idx.set("b", { lat: 21.2, lng: 79.15 }, "mid");
    idx.set("c", { lat: 19.076, lng: 72.8777 }, "mumbai");
    expect(idx.near(here, 3).map((x) => x.item)).toEqual(["close"]);
    expect(idx.near(here, 15).map((x) => x.item)).toEqual(["close", "mid"]);
    idx.remove("a");
    expect(idx.near(here, 3)).toEqual([]);
  });
  it("decay, eta, city detection and dispatch order", () => {
    expect(distanceDecay(0)).toBe(1);
    expect(distanceDecay(4)).toBeCloseTo(0.5);
    expect(distanceDecay(2)).toBeGreaterThan(distanceDecay(8));
    expect(etaMinutes(0)).toBe(5);
    expect(etaMinutes(5)).toBeGreaterThan(etaMinutes(2));
    expect(nearestCity({ lat: 21.16, lng: 79.1 }, CITIES)?.name).toBe("Nagpur");
    expect(nearestCity({ lat: 26.9, lng: 75.8 }, CITIES)).toBeNull(); // Jaipur: not a listed city
    expect(dispatchPlan([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }], 3, 30)).toEqual([
      { id: "a", offerAfterSecs: 0, expiresAfterSecs: 30 },
      { id: "b", offerAfterSecs: 30, expiresAfterSecs: 60 },
      { id: "c", offerAfterSecs: 60, expiresAfterSecs: 90 },
    ]);
    const p1 = workerPoint({ city: "Nagpur", area: "Sadar" });
    const p2 = workerPoint({ city: "Nagpur", area: "Hingna" });
    expect(p1).not.toEqual(p2);
    expect(workerPoint({ city: "Nowhere", area: "x" })).toBeNull();
  });
});
