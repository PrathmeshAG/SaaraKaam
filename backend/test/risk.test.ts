import { describe, expect, it } from "vitest";
import { RISK_HIGH, RISK_MEDIUM, assessRisk, usualBand, type RiskInput } from "../src/domain/risk.js";

const NOW = "2026-11-10T10:00:00.000Z";
const ago = (mins: number) => new Date(Date.parse(NOW) - mins * 60_000).toISOString();
const base = (over: Partial<RiskInput> = {}): RiskInput => ({
  estimate: 1200,
  kind: "fixed",
  trade: "plumber",
  now: NOW,
  customerCreatedAt: ago(60 * 24 * 90),
  customerPhone: "9811122233",
  recent: [],
  otherAccountsOnPhone: 0,
  workerPhones: ["9876543210"],
  ...over,
});

describe("the fraud check on a new booking", () => {
  it("leaves an ordinary booking alone", () => {
    const r = assessRisk(base());
    expect(r).toMatchObject({ score: 0, level: "low", reasons: [] });
  });

  it("knows what a plumbing job usually costs", () => {
    const band = usualBand("plumber")!;
    expect(band.low).toBeGreaterThan(0);
    expect(band.high).toBeGreaterThan(band.low);
  });

  it("flags a price far below or far above the usual, with the usual range in the words", () => {
    const band = usualBand("plumber")!;
    const cheap = assessRisk(base({ estimate: Math.max(1, Math.floor(band.low * 0.2)) }));
    expect(cheap.reasons[0]).toMatch(/Unusually cheap/);
    expect(cheap.reasons[0]).toContain(`₹${band.low}`);
    const dear = assessRisk(base({ estimate: band.high * 3 }));
    expect(dear.reasons[0]).toMatch(/Unusually expensive/);
    expect(dear.score).toBeGreaterThanOrEqual(30);
    // inside the usual range is fine, and a visit booking has no job price to judge
    expect(assessRisk(base({ estimate: band.low })).score).toBe(0);
    expect(assessRisk(base({ kind: "visit", estimate: 1 })).score).toBe(0);
    // no price at all (worker quotes after the visit) is not "unusually cheap"
    expect(assessRisk(base({ estimate: 0 })).score).toBe(0);
  });

  it("a brand-new account with a big booking is a flag, an old account is not", () => {
    const big = usualBand("plumber")!.high; // inside the usual range, but large
    const fresh = assessRisk(base({ estimate: Math.max(big, 20_000), customerCreatedAt: ago(30) }));
    expect(fresh.reasons.some((r) => /new account/.test(r))).toBe(true);
    expect(assessRisk(base({ estimate: Math.max(big, 20_000) })).reasons.some((r) => /new account/.test(r))).toBe(false);
  });

  it("bursts, unpaid pile-ups and cancellations add up", () => {
    const burst = Array.from({ length: 6 }, (_, i) => ({ createdAt: ago(i * 5), status: "Requested" }));
    expect(assessRisk(base({ recent: burst })).reasons.join(" ")).toMatch(/6 bookings in the last hour/);
    const unpaid = Array.from({ length: 4 }, (_, i) => ({ createdAt: ago(60 * (i + 2)), status: "Expired" }));
    expect(assessRisk(base({ recent: unpaid })).reasons.join(" ")).toMatch(/left unpaid/);
    const cancelled = Array.from({ length: 3 }, (_, i) => ({ createdAt: ago(60 * 24 * (i + 1)), status: "Cancelled" }));
    expect(assessRisk(base({ recent: cancelled })).reasons.join(" ")).toMatch(/cancelled this week/);
  });

  it("one phone number on several accounts is a flag that grows with the number of accounts", () => {
    expect(assessRisk(base({ otherAccountsOnPhone: 1 })).score).toBe(20);
    expect(assessRisk(base({ otherAccountsOnPhone: 3 })).score).toBe(35);
    expect(assessRisk(base({ otherAccountsOnPhone: 3 })).level).toBe("medium");
  });

  it("a customer using the worker's own number is high risk straight away", () => {
    const r = assessRisk(base({ workerPhones: ["9811122233"] }));
    expect(r.level).toBe("high");
    expect(r.reasons[0]).toMatch(/worker's own number/);
  });

  it("levels follow the score and the score never passes 100", () => {
    const worst = assessRisk(
      base({
        estimate: 500_000,
        customerCreatedAt: ago(5),
        recent: Array.from({ length: 8 }, (_, i) => ({ createdAt: ago(i), status: "Awaiting payment" })),
        otherAccountsOnPhone: 5,
        workerPhones: ["9811122233"],
      }),
    );
    expect(worst.score).toBe(100);
    expect(worst.level).toBe("high");
    expect(RISK_MEDIUM).toBeLessThan(RISK_HIGH);
  });
});
