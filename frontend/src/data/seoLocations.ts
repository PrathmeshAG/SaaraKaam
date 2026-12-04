export const SEO_SERVICES = [
  { key: "plumber", tradeKey: "plumber", label: "Plumber" },
  { key: "electrician", tradeKey: "electrician", label: "Electrician" },
  { key: "carpenter", tradeKey: "carpenter", label: "Carpenter" },
  { key: "painter", tradeKey: "painter", label: "Painter" },
  { key: "ac-repair", tradeKey: "ac-repair", label: "AC repair" },
  { key: "cleaning", tradeKey: "cleaner", label: "Home cleaning" },
] as const;

export const SEO_LOCATIONS = [
  {
    slug: "wardha",
    name: "Wardha",
    displayName: "Wardha",
    city: "Wardha",
    state: "Maharashtra",
    introduction:
      "Across Wardha, homes, apartments and local shops can have very different repair and maintenance needs. Find the relevant service category, compare available workmen and confirm the job details before booking.",
    nearby: ["hinganghat", "nagpur"],
  },
  {
    slug: "pune",
    name: "Pune",
    displayName: "Pune",
    city: "Pune",
    state: "Maharashtra",
    introduction:
      "Pune has a mix of apartments, independent homes, offices and neighbourhood businesses. SaaraKaam helps you explore the right local service category and check which workmen list coverage for your location.",
    nearby: ["wagholi-pune"],
  },
  {
    slug: "wagholi-pune",
    name: "Wagholi",
    displayName: "Wagholi, Pune",
    city: "Pune",
    state: "Maharashtra",
    introduction:
      "For homes and businesses in Wagholi and the eastern side of Pune, the right service often depends on the exact task and the workman's travel area. Browse the matching category and confirm availability for your address.",
    nearby: ["pune"],
  },
  {
    slug: "hinganghat",
    name: "Hinganghat",
    displayName: "Hinganghat, Wardha",
    city: "Hinganghat",
    state: "Maharashtra",
    introduction:
      "Households and local businesses in Hinganghat may need help with both everyday fixes and larger maintenance jobs. Use the service category to compare workman profiles and discuss the scope before confirming a booking.",
    nearby: ["wardha", "nagpur"],
  },
  {
    slug: "nagpur",
    name: "Nagpur",
    displayName: "Nagpur",
    city: "Nagpur",
    state: "Maharashtra",
    introduction:
      "From residential streets to shops and offices across Nagpur, service requirements can range from a quick repair to planned work. Browse the relevant category, review workman details and check coverage for your locality.",
    nearby: ["wardha", "hinganghat"],
  },
] as const;

export type SeoService = (typeof SEO_SERVICES)[number];
export type SeoLocation = (typeof SEO_LOCATIONS)[number];

export type SeoLandingPage = {
  slug: string;
  service: SeoService;
  location: SeoLocation;
};

export const SEO_LANDING_PAGES: readonly SeoLandingPage[] = SEO_SERVICES.flatMap((service) =>
  SEO_LOCATIONS.map((location) => ({
    slug: `${service.key}-in-${location.slug}`,
    service,
    location,
  })),
);

export function getSeoLandingPage(slug: string): SeoLandingPage | undefined {
  return SEO_LANDING_PAGES.find((page) => page.slug === slug.toLowerCase());
}

export function seoLandingPath(serviceKey: string, locationSlug: string): string {
  return `/${serviceKey}-in-${locationSlug}`;
}
