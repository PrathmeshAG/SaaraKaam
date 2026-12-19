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
    freeVisitsUsed: number;
    failedJobs: number;
    visitFee: number;
  }> = {},
) => ({
  rating: 4.5,
  reviews: 3,
  jobsDone: 2,
  ...over,
});

describe("the distance-independent visit charge", () => {
  it("keeps the ₹50 base for a new or low-history worker", () => {
    expect(visitCharge(w())).toBe(50);
    expect(visitParts(w())).toMatchObject({
      base: 50, experience: 0, rating: 0, total: 50,
    });
  });

  it("rewards established workers for completed work and strong reviews", () => {
    const veteran = w({ rating: 4.9, reviews: 60, jobsDone: 100 });
    const p = visitParts(veteran);
    expect(p.experience).toBe(75);
    expect(p.rating).toBeGreaterThan(40);
    expect(visitCharge(veteran)).toBeGreaterThan(visitCharge(w()));
    expect(visitCharge(veteran)).toBeLessThanOrEqual(MAX_VISIT_FEE);
  });

  it("reduces the quality premium when jobs fail or complaints are upheld", () => {
    const good = w({ rating: 4.9, reviews: 60, jobsDone: 100, failedJobs: 0 });
    const shaky = { ...good, failedJobs: 30 };
    const bad = { ...good, failedJobs: 80 };
    expect(visitCharge(shaky)).toBeLessThan(visitCharge(good));
    expect(visitCharge(bad)).toBe(MIN_VISIT_FEE);
    expect(visitParts(bad).reliability).toBeLessThan(0);
  });

  it("reaches ₹200 at 100 jobs with a top rating and never goes above it", () => {
    expect(visitCharge(w({ rating: 5, reviews: 80, jobsDone: 100 }))).toBe(200);
    expect(visitCharge(w({ rating: 5, reviews: 300, jobsDone: 500 }))).toBe(200);
    expect(MAX_VISIT_FEE).toBe(200);
  });

  it("is always between ₹50 and ₹200 in steps of ₹10", () => {
    for (const jobsDone of [0, 3, 40, 500])
      for (const rating of [3, 4.2, 5]) {
        const amount = visitCharge(w({ rating, reviews: 80, jobsDone }));
        expect(amount).toBeGreaterThanOrEqual(MIN_VISIT_FEE);
        expect(amount).toBeLessThanOrEqual(MAX_VISIT_FEE);
        expect(amount % 10).toBe(0);
      }
  });

  it("caps the worker-requested amount at the quality-based maximum", () => {
    const established = w({ rating: 5, reviews: 100, jobsDone: 100 });
    const automatic = visitParts(established).total;
    expect(visitCharge({ ...established, visitFee: 220 })).toBe(Math.min(220, automatic));
    expect(visitCharge({ ...established, visitFee: 500 })).toBe(automatic);
    expect(visitCharge({ ...established, visitFee: 75 })).toBe(80); // rounded to ₹10
    expect(visitCharge({ ...established, visitFee: 30 })).toBe(MIN_VISIT_FEE);
    expect(visitCharge({ ...established, visitFee: 99999 })).toBe(automatic);
    expect(visitCharge({ ...established, visitFee: 0 })).toBe(automatic);
  });

  it("uses customer-confirmed free arrivals rather than requiring job completion", () => {
    expect(visitFor(w({ jobsDone: 0, freeVisitsUsed: 0 }), 3)).toBe(0);
    expect(visitFor(w({ jobsDone: 0, freeVisitsUsed: 2 }), 3)).toBe(0);
    expect(visitFor(w({ jobsDone: 0, freeVisitsUsed: 3 }), 3)).toBeGreaterThan(0);
  });

  it("falls back to legacy completed-job counts for existing workers", () => {
    expect(visitFor(w({ jobsDone: 2 }), 3)).toBe(0);
    expect(visitFor(w({ jobsDone: 3 }), 3)).toBeGreaterThan(0);
  });
});

describe("the one 'Start from' price on a worker card", () => {
  it("returns the smallest saved job price", () => {
    expect(startFrom({ jobPrices: { small: 257, medium: 1250, large: 900 } })).toBe(257);
  });

  it("ignores invalid job prices when finding the smallest valid amount", () => {
    expect(startFrom({ jobPrices: { zero: 0, negative: -5, tooHigh: 100001, valid: 850 } })).toBe(850);
  });

  it("returns null when no valid job price is saved", () => {
    expect(startFrom({ jobPrices: {} })).toBeNull();
    expect(startFrom({ jobPrices: { zero: 0, invalid: 100001 } })).toBeNull();
  });
});
