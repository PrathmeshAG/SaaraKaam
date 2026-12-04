import { describe, expect, it } from "vitest";
import { GST_ENABLED, gstIncludedBreakdown, gstOn, withGst } from "../src/shared/payments.js";

describe("GST disabled while preserving established customer totals", () => {
  it("uses one off-switch and does not report GST", () => {
    expect(GST_ENABLED).toBe(false);
    expect(gstOn(423)).toBe(0);
    expect(withGst(423)).toEqual({ base: 499, gst: 0, total: 499 });
    expect(withGst(847)).toEqual({ base: 999, gst: 0, total: 999 });
    expect(withGst(1694)).toEqual({ base: 1999, gst: 0, total: 1999 });
  });

  it("records the full charged amount as the base for new records", () => {
    expect(gstIncludedBreakdown(129)).toEqual({ base: 129, gst: 0, total: 129 });
    expect(gstIncludedBreakdown(199)).toEqual({ base: 199, gst: 0, total: 199 });
    expect(gstIncludedBreakdown(499)).toEqual({ base: 499, gst: 0, total: 499 });
  });
});
