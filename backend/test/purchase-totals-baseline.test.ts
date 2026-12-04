import { describe, expect, it } from "vitest";
import { defaultAdminSettings } from "../src/shared/admin-data.js";
import {
  DEFAULT_JOB_PLANS,
  DEFAULT_WORKER_PLAN_PRICING,
  planQuote,
  visitQuote,
  withGst,
} from "../src/shared/payments.js";

const paise = (rupees: number) => Math.round(rupees * 100);

describe("purchase totals baseline — current main behaviour", () => {
  it("freezes worker-plan totals at the exact current customer prices", () => {
    const prices = Object.values(DEFAULT_WORKER_PLAN_PRICING).map((plan) => paise(plan.actualPrice));
    expect(prices).toEqual([12900, 19900, 49900]);
  });

  it("freezes lead-pack and both Worker Pro purchase totals using today's withGst formula", () => {
    const settings = defaultAdminSettings();
    // Current main formula: total = base + round(base * 0.18).
    expect(paise(withGst(settings.leadPackPrice).total)).toBe(11700);
    expect(paise(withGst(settings.proPrice).total)).toBe(23500);
    expect(paise(withGst(settings.proWeekPrice).total)).toBe(11700);
  });

  it("freezes every configured job plan at today's full-price and first-listing quote totals", () => {
    // Values are derived from main's planQuote -> withGst behaviour, including its
    // per-post first-listing discount rounding; keep the plan IDs/order in sync.
    const fullPrice = DEFAULT_JOB_PLANS.map((plan) => ({
      id: plan.id,
      totalPaise: paise(planQuote(plan, false, 50).total),
    }));
    const firstListing = DEFAULT_JOB_PLANS.map((plan) => ({
      id: plan.id,
      totalPaise: paise(planQuote(plan, true, 50).total),
    }));

    expect(fullPrice).toEqual([
      { id: "basic", totalPaise: 49900 },
      { id: "pro", totalPaise: 99900 },
      { id: "premium", totalPaise: 199900 },
    ]);
    expect(firstListing).toEqual([
      { id: "basic", totalPaise: 37400 },
      { id: "pro", totalPaise: 89900 },
      { id: "premium", totalPaise: 191500 },
    ]);
  });

  it("freezes booking visit and platform charges without changing the booking quote", () => {
    const settings = defaultAdminSettings();
    const quote = visitQuote(100, settings.platformCharge);
    expect({
      visitPaise: paise(quote.advance),
      platformPaise: paise(quote.fee),
      chargedPaise: paise(quote.payNow),
    }).toEqual({
      visitPaise: 10000,
      platformPaise: 5900,
      chargedPaise: 15900,
    });
  });
});
