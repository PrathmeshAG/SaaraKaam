import { describe, expect, it } from "vitest";
import { resolveSeoLandingPage, SEO_LANDING_PAGES } from "@/data/seoLocations";
import { seoPathForTrade } from "@/lib/browse-location";

describe("service-city SEO destinations", () => {
  it("keeps exactly 30 supported service-city landing pages", () => {
    expect(SEO_LANDING_PAGES).toHaveLength(30);
    expect(SEO_LANDING_PAGES.every((page) => page.isSupported)).toBe(true);
  });

  it("keeps configured cities supported and resolves other cities without adding them to the sitemap set", () => {
    const nagpur = resolveSeoLandingPage("plumber-in-nagpur");
    expect(nagpur?.isSupported).toBe(true);
    expect(SEO_LANDING_PAGES.some((item) => item.slug === nagpur?.slug)).toBe(true);

    const goa = resolveSeoLandingPage("plumber-in-goa");
    expect(goa?.isSupported).toBe(false);
    expect(goa?.location.displayName).toBe("Goa");
    expect(SEO_LANDING_PAGES.some((item) => item.slug === goa?.slug)).toBe(false);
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
