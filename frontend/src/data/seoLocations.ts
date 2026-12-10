import { CITIES, isValidCityName } from "@/lib/geo";
import { TRADES, type Trade } from "@/lib/workers";
export type SeoLandingPage = { slug: string; service: Trade; location: { slug: string; name: string; displayName: string; city: string; state: string }; isSupported: boolean };
export function slugifySeoCity(city: string): string {
  return city.trim().toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
export const SEO_LOCATIONS = CITIES.map((city) => ({
  slug: slugifySeoCity(city.name),
  name: city.name,
  displayName: city.name,
  city: city.name,
  state: city.state,
  introduction: `${city.name} customers can browse local service professionals on SaaraKaam. Choose a trade to compare worker profiles and booking details.`,
  nearby: [] as string[],
}));
export const SEO_LANDING_PAGES = TRADES.flatMap((service) => SEO_LOCATIONS.map((location) => ({
  slug: `${service.key}-in-${location.slug}`, service, location, isSupported: true,
})));
export function getSeoLandingPage(slug: string): SeoLandingPage | undefined {
  return SEO_LANDING_PAGES.find((page) => page.slug === slug.trim().toLocaleLowerCase());
}
export function resolveSeoLandingPage(slug: string): SeoLandingPage | undefined {
  const normalized = slug.trim().toLocaleLowerCase();
  const service = [...TRADES].sort((a, b) => b.key.length - a.key.length).find((trade) => normalized.startsWith(`${trade.key}-in-`));
  if (!service) return undefined;
  const citySlug = normalized.slice(service.key.length + 4);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(citySlug)) return undefined;
  const city = citySlug.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
  if (!isValidCityName(city)) return undefined;
  const configuredCity = SEO_LOCATIONS.find((item) => item.slug === citySlug);
  const location = configuredCity ?? { slug: citySlug, name: city, displayName: city, city, state: "", introduction: "", nearby: [] as string[] };
  return { slug: normalized, service, location, isSupported: Boolean(configuredCity) };
}
