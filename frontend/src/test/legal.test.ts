import { describe, expect, it } from "vitest";
import { DEFAULT_PAGES, fillPage } from "@/lib/legal-defaults";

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
});
