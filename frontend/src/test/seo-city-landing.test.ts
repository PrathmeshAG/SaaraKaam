import { describe, expect, it } from "vitest";
import { getServiceCities } from "@/lib/service-cities";
import { getServiceUrl } from "@/lib/browse-location";
import { TRADES } from "@/lib/workers";
import { resolveSeoLandingPage, resolveSeoLocationSlug, SEO_LANDING_PAGES } from "@/data/seoLocations";
describe("single WorkersPage service-city destinations", () => {
  it("uses every configured trade and supported picker city for sitemap destinations", () => {
    expect(SEO_LANDING_PAGES).toHaveLength(TRADES.length * getServiceCities().filter((city) => city.live).length);
    expect(SEO_LANDING_PAGES.every((page) => page.isSupported)).toBe(true);
    expect(SEO_LANDING_PAGES.some((page) => page.slug === "cook-in-wardha")).toBe(true);
  });
  it("resolves valid custom cities but does not add them to the supported sitemap set", () => {
    const goa = resolveSeoLandingPage("plumber-in-goa");
    expect(goa?.isSupported).toBe(false);
    expect(goa?.location.city).toBe("Goa");
    expect(SEO_LANDING_PAGES.some((item) => item.slug === goa?.slug)).toBe(false);
    const nagpur = resolveSeoLandingPage("plumber-in-nagpur");
    expect(nagpur?.isSupported).toBe(true);
    expect(nagpur?.location.city).toBe("Nagpur");
  });
  it("redirects known Wardha localities to the Wardha service-city URL", () => {
    for (const locality of ["pipri", "sawangi", "salod"]) {
      const page = resolveSeoLandingPage(`cook-in-${locality}`);
      expect(page?.slug).toBe("cook-in-wardha");
      expect(page?.location.city).toBe("Wardha");
      expect(page?.isSupported).toBe(true);
    }
  });
  it.each(["pipri", "sawangi", "salod"])("canonicalizes %s in both API-enabled and API-disabled SEO resolution", (locality) => {
    // API disabled: the local SEO page resolver supplies the canonical route.
    expect(resolveSeoLandingPage(`cook-in-${locality}")?.slug).toBe("cook-in-wardha");
    // API enabled: the API category slug is combined with the shared live-city resolver.
    expect(resolveSeoLocationSlug(locality)?.canonicalSlug).toBe("wardha");
    expect(resolveSeoLocationSlug(locality)?.city.name).toBe("Wardha");
  });

  it("accepts every configured trade and rejects unknown trades or invalid city slugs", () => {
    expect(resolveSeoLandingPage("cook-in-wardha")?.service.key).toBe("cook");
    expect(resolveSeoLandingPage("gardener-in-wardha")?.service.key).toBe("gardener");
    expect(resolveSeoLandingPage("abc-in-wardha")).toBeUndefined();
    expect(resolveSeoLandingPage("plumber-in-123")).toBeUndefined();
  });
  it("builds one canonical URL for each configured trade and a valid picker city", () => {
    expect(getServiceUrl("cook", "Wardha")).toBe("/cook-in-wardha");
    expect(getServiceUrl("plumber", "Goa")).toBeUndefined();
    expect(getServiceUrl("plumber", "Nagpur")).toBe("/plumber-in-nagpur");
    expect(getServiceUrl("pet-grooming", "Wardha")).toBe("/pet-grooming-in-wardha");
    expect(getServiceUrl("plumber", "???")).toBeUndefined();
  });
});
