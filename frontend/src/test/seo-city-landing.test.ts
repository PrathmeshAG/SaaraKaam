import { describe, expect, it } from "vitest";
import { resolveSeoLandingPage, SEO_LANDING_PAGES } from "@/data/seoLocations";
import { seoPathForTrade } from "@/lib/browse-location";

describe("service-city SEO destinations", () => {
  it("keeps exactly 30 supported service-city landing pages", () => {
    expect(SEO_LANDING_PAGES).toHaveLength(30);
    expect(SEO_LANDING_PAGES.every((page) => page.isSupported)).toBe(true);
  });

  it("resolves an unsupported city to a noindex-capable landing page", () => {
    const page = resolveSeoLandingPage("plumber-in-goa");
    expect(page?.isSupported).toBe(false);
    expect(page?.location.displayName).toBe("Goa");
  });

  it("keeps invalid service slugs as not found", () => {
    expect(resolveSeoLandingPage("abc-in-wardha")).toBeUndefined();
  });

  it("builds clean service URLs for unsupported cities", () => {
    expect(seoPathForTrade("plumber", "Goa")).toBe("/plumber-in-goa");
    expect(seoPathForTrade("cleaner", "Goa")).toBe("/cleaning-in-goa");
    expect(seoPathForTrade("photographer", "Goa")).toBeUndefined();
  });
});
