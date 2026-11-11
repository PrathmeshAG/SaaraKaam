import { describe, expect, it } from "vitest";
import {
  MAX_VISIT_FEE,
  MIN_VISIT_FEE,
  startFrom,
  visitCharge,
  visitFor,
  visitParts,
} from "../lib/workers";

const w = (
  over: Partial<{
    rating: number;
    reviews: number;
    jobsDone: number;
    failedJobs: number;
    visitFee: number;
    travel: { localRadiusKm: number };
  }> = {},
) => ({
  rating: 4.5,
  reviews: 3,
  jobsDone: 2,
  travel: { localRadiusKm: 10 },
  ...over,
});

describe("the visit charge is worked out between ₹100 and ₹500", () => {
  it("does not add distance to a new or low-history worker", () => {
    expect(visitCharge(w(), 1)).toBe(100);
    expect(visitCharge(w(), 25)).toBe(100);
    expect(visitCharge(w(), null)).toBe(100);
    expect(visitParts(w(), 25)).toMatchObject({
      base: 100, distance: 0, experience: 0, rating: 0, total: 100,
    });
  });

  it("counts distance only up to the worker's chosen local radius", () => {
    const established = w({ rating: 4.5, reviews: 20, jobsDone: 20 });
    expect(visitParts(established, 10).distance).toBe(49);
    expect(visitParts(established, 25).distance).toBe(49);
    expect(visitParts(established, 100).distance).toBe(49);
    expect(visitParts(established, null).distance).toBe(0);
    const shortRange = w({ rating: 4.5, reviews: 20, jobsDone: 20, travel: { localRadiusKm: 5 } });
    expect(visitParts(shortRange, 10).distance).toBe(14);
  });

  it("does not assume a travel radius for legacy profiles that have none", () => {
    expect(visitParts({ rating: 4.8, reviews: 30, jobsDone: 30 }, 25).distance).toBe(0);
  });

  it("caps the platform's distance component at 25 km", () => {
    const longRange = w({ rating: 4.5, reviews: 20, jobsDone: 20, travel: { localRadiusKm: 25 } });
    expect(visitParts(longRange, 3).distance).toBe(0);
    expect(visitParts(longRange, 10).distance).toBe(49);
    expect(visitParts(longRange, 25).distance).toBe(154);
    expect(visitParts(longRange, 80).distance).toBe(154);
  });

  it("rewards established workers for completed work and strong reviews", () => {
    const veteran = w({ rating: 4.9, reviews: 60, jobsDone: 100 });
    const p = visitParts(veteran, 1);
    expect(p.experience).toBe(60);
    expect(p.rating).toBeGreaterThan(30);
    expect(visitCharge(veteran, 1)).toBeGreaterThan(visitCharge(w(), 1));
    expect(visitCharge(veteran, 1)).toBeLessThanOrEqual(MAX_VISIT_FEE);
  });

  it("reduces the quality premium when jobs fail or complaints are upheld", () => {
    const good = w({ rating: 4.9, reviews: 60, jobsDone: 100, failedJobs: 0 });
    const shaky = { ...good, failedJobs: 30 };
    const bad = { ...good, failedJobs: 80 };
    expect(visitCharge(shaky, 1)).toBeLessThan(visitCharge(good, 1));
    expect(visitCharge(bad, 1)).toBe(MIN_VISIT_FEE);
    expect(visitParts(bad, 1).reliability).toBeLessThan(0);
  });

  it("is always between ₹100 and ₹500 in steps of ₹10", () => {
    for (const km of [null, 0, 2, 5, 12, 30, 200])
      for (const jobsDone of [0, 3, 40, 500])
        for (const rating of [3, 4.2, 5]) {
          const amount = visitCharge(w({ rating, reviews: 80, jobsDone }), km);
          expect(amount).toBeGreaterThanOrEqual(MIN_VISIT_FEE);
          expect(amount).toBeLessThanOrEqual(MAX_VISIT_FEE);
          expect(amount % 10).toBe(0);
        }
  });

  it("caps the worker-requested amount at the quality-based maximum", () => {
    const established = w({ rating: 5, reviews: 100, jobsDone: 100, travel: { localRadiusKm: 25 } });
    const automatic = visitParts(established, 25).total;
    expect(visitCharge({ ...established, visitFee: 220 }, 25)).toBe(Math.min(220, automatic));
    expect(visitCharge({ ...established, visitFee: 500 }, 25)).toBe(automatic);
    expect(visitCharge({ ...established, visitFee: 75 }, 25)).toBe(MIN_VISIT_FEE);
    expect(visitCharge({ ...established, visitFee: 99999 }, 25)).toBe(automatic);
    expect(visitCharge({ ...established, visitFee: 0 }, 25)).toBe(automatic);
  });

  it("does not allow a new worker's manual amount to add distance", () => {
    expect(visitCharge(w({ visitFee: 500 }), 100)).toBe(MIN_VISIT_FEE);
  });

  it("makes the first 3 visits free", () => {
    expect(visitFor(w({ jobsDone: 0 }), 3, 25)).toBe(0);
    expect(visitFor(w({ jobsDone: 2 }), 3, 25)).toBe(0);
    expect(visitFor(w({ jobsDone: 3 }), 3, 25)).toBeGreaterThan(0);
  });
});

describe("the one 'Start from' price on a worker card", () => {
  it("is the base price when there are no tiers", () => {
    expect(startFrom({ price: 257 })).toEqual({ amount: 257, tier: "" });
  });
  it("is the lowest of the base price and every tier the worker added", () => {
    const tiers = [
      { label: "20 to 50 people", from: 10000 },
      { label: "50 to 100 people", from: 3000 },
      { label: "1000 or more", from: 6000 },
    ];
    expect(startFrom({ price: 0, priceTiers: tiers })).toEqual({ amount: 3000, tier: "50 to 100 people" });
    expect(startFrom({ price: 5000, priceTiers: tiers })).toEqual({ amount: 3000, tier: "50 to 100 people" });
    expect(startFrom({ price: 2500, priceTiers: tiers })).toEqual({ amount: 2500, tier: "" });
  });
  it("ignores empty tiers and shows 0 when there is no price", () => {
    expect(startFrom({ price: 0, priceTiers: [{ label: "x", from: 0 }] })).toEqual({ amount: 0, tier: "" });
  });
});
