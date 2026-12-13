import { describe, expect, it } from "vitest";
import { TRADES } from "@/lib/workers";
import { categoryJobTypes, searchServiceCategories, type ServiceCategoryOption } from "@/lib/worker-category-options";

const legacyCategories: ServiceCategoryOption[] = TRADES.map((trade) => ({
  slug: trade.key,
  name: trade.label,
  pricingLike: trade.key,
  jobTypes: [],
}));

describe("worker registration category options", () => {
  it("restores legacy job type defaults for every one of the 12 built-in categories", () => {
    expect(legacyCategories).toHaveLength(12);
    for (const trade of TRADES) {
      const category = legacyCategories.find((item) => item.slug === trade.key)!;
      expect(categoryJobTypes(category), trade.label).toEqual([...trade.problems]);
      expect(categoryJobTypes(category).length, trade.label).toBeGreaterThan(0);
    }
  });

  it("prefers admin-managed job types and falls back only when the admin list is empty", () => {
    const category = {
      slug: "carpenter",
      name: "Carpenter",
      pricingLike: "carpenter",
      jobTypes: ["  Custom cabinet fitting  ", ""],
    };
    expect(categoryJobTypes(category)).toEqual(["Custom cabinet fitting"]);
    expect(categoryJobTypes({ ...category, jobTypes: [] })).toEqual(TRADES.find((trade) => trade.key === "carpenter")!.problems);
  });

  it("matches small spelling mistakes such as carpainter without hiding other exact matches", () => {
    const results = searchServiceCategories(legacyCategories, "carpainter");
    expect(results.map((item) => item.slug)).toContain("carpenter");
    expect(searchServiceCategories(legacyCategories, "electrician").map((item) => item.slug)).toEqual(["electrician"]);
  });

  it("keeps custom categories searchable even when they have no legacy pricing trade", () => {
    const category = { slug: "pet-grooming", name: "Pet Grooming", keywords: ["animal care"], jobTypes: [] };
    expect(searchServiceCategories([category], "pet groomng")).toEqual([category]);
    expect(categoryJobTypes(category)).toEqual([]);
  });
});
