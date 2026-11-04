import { describe, expect, it } from "vitest";
import { DEFAULT_PAGES, fillPage } from "@/lib/legal-defaults";
import { visitCharge } from "@/lib/workers";

describe("legal drafts and visit fee", () => {
  it("has every page and fills placeholders", () => {
    expect(DEFAULT_PAGES.map((p) => p.id)).toEqual([
      "terms",
      "privacy",
      "refund",
      "disclaimer",
      "rules",
      "grievance",
    ]);
    for (const p of DEFAULT_PAGES)
      expect(
        fillPage(p.body, {
          companyName: "X",
          companyAddress: "Y",
          gstin: "G",
          jurisdiction: "J",
          grievanceName: "N",
          grievanceEmail: "E",
          grievancePhone: "P",
          freeCancelHours: 2,
        }),
      ).not.toContain("{{");
  });
  it("lets a worker pick any visit fee, free to 2000, else automatic", () => {
    expect(visitCharge({ price: 300, visitFee: 0 })).toBe(0);
    expect(visitCharge({ price: 300, visitFee: 75 })).toBe(75);
    expect(visitCharge({ price: 300, visitFee: 99999 })).toBe(2000);
    expect(visitCharge({ price: 300 })).toBe(200);
  });
});
