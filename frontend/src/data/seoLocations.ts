import { CITIES, isValidCityName } from "@/lib/geo";
import { TRADES, type Trade } from "@/lib/workers";
export type SeoLandingPage = { slug: string; service: Trade; location: { slug: string; name: string; displayName: string; city: string; state: string }; isSupported: boolean };
export function slugifySeoCity(city: string): string {
  return city.trim().toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
export const SEO_LANDING_PAGES = TRADES.flatMap((service) => CITIES.map((city) => ({
  slug: `${service.key}-in-${slugifySeoCity(city.name)}`, service,
  location: { slug: slugifySeoCity(city.name), name: city.name, displayName: city.name, city: city.name, state: city.state },
  isSupported: true,
})));
export function getSeoLandingPage(slug: string): SeoLandingPage | undefined {\n  return SEO_LANDING_PAGES.find((page) => page.slug === slug.trim().toLocaleLowerCase());\n}\nexport function resolveSeoLandingPage(slug: string): SeoLandingPage | undefined {
  const normalized = slug.trim().toLocaleLowerCase();
  const service = [...TRADES].sort((a, b) => b.key.length - a.key.length).find((trade) => normalized.startsWith(`${trade.key}-in-`));
  if (!service) return undefined;
  const citySlug = normalized.slice(service.key.length + 4);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(citySlug)) return undefined;
  const city = citySlug.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
  if (!isValidCityName(city)) return undefined;
  const configuredCity = CITIES.find((item) => slugifySeoCity(item.name) === citySlug);
  return { slug: normalized, service, location: { slug: citySlug, name: city, displayName: city, city, state: configuredCity?.state ?? "" }, isSupported: Boolean(configuredCity) };
}
