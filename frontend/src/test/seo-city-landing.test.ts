import { describe, expect, it } from "vitest";
import { resolveSeoLandingPage, SEO_LANDING_PAGES } from "@/data/seoLocations";
import { seoPathForTrade } from "@/lib/browse-location";

describe("service-city SEO destinations", () => {
  it("keeps exactly 30 supported service-city landing pages", () => {
    expect(SEO_LANDING_PAGES).toHaveLength(30);
    expect(SEO_LANDING_PAGES.every((page) => page.isSupported)).toBe(true);
  });

  it("resolves unsupported cities without adding them to the supported sitemap set", () => {
    for (const city of ["goa", "nagpur"]) {
      const page = resolveSeoLandingPage(`plumber-in-${city}`);
      expect(page?.isSupported).toBe(false);
      expect(page?.location.displayName).toBe(city[0].toUpperCase() + city.slice(1));
      expect(SEO_LANDING_PAGES.some((item) => item.slug === page?.slug)).toBe(false);
    }
  });

  it("keeps invalid service slugs as not found", () => {
    expect(resolveSeoLandingPage("abc-in-wardha")).toBeUndefined();
  });

  it("builds clean service URLs for unsupported cities", () => {
    expect(seoPathForTrade("plumber", "Goa")).toBe("/plumber-in-goa");
    expect(seoPathForTrade("plumber", "Nagpur")).toBe("/plumber-in-nagpur");
    expect(seoPathForTrade("cleaner", "Goa")).toBe("/cleaning-in-goa");
    expect(seoPathForTrade("photographer", "Goa")).toBeUndefined();
  });
});
