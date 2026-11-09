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
  }> = {},
) => ({
  rating: 4.5,
  reviews: 3,
  jobsDone: 2,
  ...over,
});

describe("the visit charge is worked out by the platform, between ₹100 and ₹500", () => {
  it("a new worker close by pays only the base", () => {
    expect(visitCharge(w(), 1)).toBe(100);
    expect(visitParts(w(), 1)).toMatchObject({ base: 100, distance: 0, experience: 0, rating: 0 });
  });

  it("distance adds ₹7 for every km after the first 3, up to 25 km", () => {
    expect(visitParts(w(), 10).distance).toBe(49);
    expect(visitParts(w(), 25).distance).toBe(154);
    expect(visitParts(w(), 80).distance).toBe(154);
    expect(visitParts(w(), null).distance).toBe(20);
    expect(visitCharge(w(), 10)).toBe(150);
  });

  it("an experienced, well-rated worker charges more than a newcomer at the same distance", () => {
    const veteran = w({ rating: 4.9, reviews: 60, jobsDone: 100 });
    const p = visitParts(veteran, 1);
    expect(p.experience).toBe(60);
    expect(p.rating).toBeGreaterThan(30);
    expect(visitCharge(veteran, 1)).toBeGreaterThan(visitCharge(w(), 1));
    expect(visitCharge(veteran, 1)).toBeLessThanOrEqual(MAX_VISIT_FEE);
  });

  it("a worker whose jobs often fail loses the extras", () => {
    const good = w({ rating: 4.9, reviews: 60, jobsDone: 100, failedJobs: 0 });
    const shaky = { ...good, failedJobs: 30 }; // 77% success
    const bad = { ...good, failedJobs: 80 }; // 56% success
    expect(visitCharge(shaky, 1)).toBeLessThan(visitCharge(good, 1));
    expect(visitCharge(bad, 1)).toBe(MIN_VISIT_FEE);
    expect(visitParts(bad, 1).reliability).toBeLessThan(0);
  });

  it("is always between ₹100 and ₹500, in steps of ₹10", () => {
    for (const km of [null, 0, 2, 5, 12, 30, 200])
      for (const jobsDone of [0, 3, 40, 500])
        for (const rating of [3, 4.2, 5]) {
          const v = visitCharge(w({ rating, reviews: 80, jobsDone }), km);
          expect(v).toBeGreaterThanOrEqual(MIN_VISIT_FEE);
          expect(v).toBeLessThanOrEqual(MAX_VISIT_FEE);
          expect(v % 10).toBe(0);
        }
  });

  it("a worker may set their own amount within ₹100 to ₹500, and old zero or empty values mean automatic", () => {
    expect(visitCharge(w({ visitFee: 340 }), 30)).toBe(340);
    expect(visitCharge(w({ visitFee: 75 }), 1)).toBe(100);
    expect(visitCharge(w({ visitFee: 99999 }), 1)).toBe(500);
    expect(visitCharge(w({ visitFee: 0 }), 10)).toBe(150);
  });

  it("the first visits of a new worker are free, whatever the charge would be", () => {
    expect(visitFor(w({ jobsDone: 0 }), 3, 10)).toBe(0);
    expect(visitFor(w({ jobsDone: 5 }), 3, 10)).toBeGreaterThan(0);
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
    expect(startFrom({ price: 0, priceTiers: tiers })).toEqual({
      amount: 3000,
      tier: "50 to 100 people",
    });
    expect(startFrom({ price: 5000, priceTiers: tiers })).toEqual({
      amount: 3000,
      tier: "50 to 100 people",
    });
    expect(startFrom({ price: 2500, priceTiers: tiers })).toEqual({ amount: 2500, tier: "" });
  });
  it("ignores empty tiers and shows 0 when the worker has no price at all", () => {
    expect(startFrom({ price: 0, priceTiers: [{ label: "x", from: 0 }] })).toEqual({
      amount: 0,
      tier: "",
    });
  });
});
