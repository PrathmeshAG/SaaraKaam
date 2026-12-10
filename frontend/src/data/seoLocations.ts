export const SEO_SERVICES = [
  { key: "plumber", tradeKey: "plumber", label: "Plumber", joinAsPhrase: "a plumber", pluralLabel: "plumbers" },
  { key: "electrician", tradeKey: "electrician", label: "Electrician", joinAsPhrase: "an electrician", pluralLabel: "electricians" },
  { key: "carpenter", tradeKey: "carpenter", label: "Carpenter", joinAsPhrase: "a carpenter", pluralLabel: "carpenters" },
  { key: "painter", tradeKey: "painter", label: "Painter", joinAsPhrase: "a painter", pluralLabel: "painters" },
  { key: "ac-repair", tradeKey: "ac-repair", label: "AC repair", joinAsPhrase: "an AC repair professional", pluralLabel: "AC repair professionals" },
  { key: "cleaning", tradeKey: "cleaner", label: "Home cleaning", joinAsPhrase: "a home cleaner", pluralLabel: "home cleaners" },
] as const;

export const SEO_LOCATIONS = [
  {
    slug: "wardha",
    name: "Wardha",
    displayName: "Wardha",
    city: "Wardha",
    state: "Maharashtra",
    introduction:
      "Wardha has independent homes, apartment buildings and neighbourhood shops with different maintenance needs. SaaraKaam is building its local network here and inviting service professionals to create profiles for the work they do.",
    nearby: ["hinganghat", "nagpur"],
  },
  {
    slug: "pune",
    name: "Pune",
    displayName: "Pune",
    city: "Pune",
    state: "Maharashtra",
    introduction:
      "Pune's mix of residential societies, independent homes and small businesses creates demand for a range of everyday services. Local professionals can use SaaraKaam to start setting up their service profiles for the city.",
    nearby: ["wagholi-pune"],
  },
  {
    slug: "wagholi-pune",
    name: "Wagholi",
    displayName: "Wagholi, Pune",
    city: "Pune",
    state: "Maharashtra",
    introduction:
      "Wagholi's growing residential neighbourhoods and nearby commercial spaces have varied repair and maintenance requirements. SaaraKaam is inviting local professionals to join and tell us which services and areas they cover.",
    nearby: ["pune"],
  },
  {
    slug: "hinganghat",
    name: "Hinganghat",
    displayName: "Hinganghat, Wardha",
    city: "Hinganghat",
    state: "Maharashtra",
    introduction:
      "Homes, workshops and local businesses in Hinganghat can need help with repairs, upkeep and improvement projects. SaaraKaam is at the local onboarding stage and welcomes service professionals from the area.",
    nearby: ["wardha", "nagpur"],
  },
  {
    slug: "nagpur",
    name: "Nagpur",
    displayName: "Nagpur",
    city: "Nagpur",
    state: "Maharashtra",
    introduction:
      "Nagpur includes established residential areas, new housing and busy commercial localities. SaaraKaam is growing its local professional network and creating a place for service providers to introduce their work.",
    nearby: ["wardha", "hinganghat"],
  },
] as const;

export type SeoService = (typeof SEO_SERVICES)[number];
export type SeoLocation = {
  slug: string;
  name: string;
  displayName: string;
  city: string;
  state: string;
  introduction: string;
  nearby: readonly string[];
};

export type SeoLandingPage = {
  slug: string;
  service: SeoService;
  location: SeoLocation;
  isSupported: boolean;
};

export const SEO_LANDING_PAGES: readonly SeoLandingPage[] = SEO_SERVICES.flatMap((service) =>
  SEO_LOCATIONS.map((location) => ({
    slug: `${service.key}-in-${location.slug}`,
    service,
    location,
    isSupported: true,
  })),
);

export function getSeoLandingPage(slug: string): SeoLandingPage | undefined {
  return SEO_LANDING_PAGES.find((page) => page.slug === slug.toLowerCase());
}

export function seoLandingPath(serviceKey: string, locationSlug: string): string {
  return `/${serviceKey}-in-${locationSlug}`;
}

const cityNameFromSlug = (slug: string) =>
  slug.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");

export function slugifySeoCity(city: string): string {
  return city.trim().toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Resolve any valid service-city slug; only configured service keys can create a landing page. */
export function resolveSeoLandingPage(slug: string): SeoLandingPage | undefined {
  const normalized = slug.toLocaleLowerCase();
  const supported = getSeoLandingPage(normalized);
  if (supported) return supported;

  const service = SEO_SERVICES.find((item) => normalized.startsWith(`${item.key}-in-`));
  if (!service) return undefined;
  const citySlug = normalized.slice(service.key.length + 4);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(citySlug)) return undefined;
  const cityName = cityNameFromSlug(citySlug);
  if (cityName.length < 2 || cityName.length > 80) return undefined;

  return {
    slug: normalized,
    service,
    location: {
      slug: citySlug,
      name: cityName,
      displayName: cityName,
      city: cityName,
      state: "",
      introduction: "",
      nearby: [],
    },
    isSupported: false,
  };
}
