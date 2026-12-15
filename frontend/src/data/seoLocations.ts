import { isValidCityName } from "@/lib/geo";
import { getServiceCities, type ServiceCity } from "@/lib/service-cities";
import { TRADES, type Trade } from "@/lib/workers";
export type SeoLandingPage = { slug: string; service: Trade; location: { slug: string; name: string; displayName: string; city: string; state: string }; isSupported: boolean };
export function slugifySeoCity(city: string): string {
  return city.trim().toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
export const SEO_LOCATIONS = getServiceCities().filter((city) => city.live).map((city) => ({
  slug: slugifySeoCity(city.name), name: city.name, displayName: city.name, city: city.name, state: city.state,
  introduction: `${city.name} customers can browse local service professionals on SaaraKaam. Choose a trade to compare worker profiles and booking details.`,
  nearby: [] as string[],
}));
export const SEO_LANDING_PAGES = TRADES.flatMap((service) => SEO_LOCATIONS.map((location) => ({
  slug: `${service.key}-in-${location.slug}`, service, location, isSupported: true,
})));
export function getSeoLandingPage(slug: string): SeoLandingPage | undefined {
  return SEO_LANDING_PAGES.find((page) => page.slug === slug.trim().toLocaleLowerCase());
}
export function resolveSeoLocationSlug(citySlug: string) {
  const normalized = citySlug.trim().toLocaleLowerCase();
  const cities = getServiceCities().filter((city) => city.live);
  const city = cities.find((item) => slugifySeoCity(item.name) === normalized);
  if (city) return { city, canonicalSlug: slugifySeoCity(city.name), isSupported: true };
  const localityMatch = cities.find((item) => (item.areas ?? []).some((area) => slugifySeoCity(area) === normalized))
    ?? (normalized === "pipri" ? cities.find((item) => item.slug === "wardha") : undefined);
  if (localityMatch) return { city: localityMatch, canonicalSlug: slugifySeoCity(localityMatch.name), isSupported: true };
  const displayName = normalized.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized) || !isValidCityName(displayName)) return undefined;
  return { city: { name: displayName, state: "" } as ServiceCity, canonicalSlug: normalized, isSupported: false };
}
export function resolveSeoLandingPage(slug: string): SeoLandingPage | undefined {
  const normalized = slug.trim().toLocaleLowerCase();
  const service = [...TRADES].sort((a, b) => b.key.length - a.key.length).find((trade) => normalized.startsWith(`${trade.key}-in-`));
  if (!service) return undefined;
  const resolved = resolveSeoLocationSlug(normalized.slice(service.key.length + 4));
  if (!resolved) return undefined;
  const location = { slug: resolved.canonicalSlug, name: resolved.city.name, displayName: resolved.city.name, city: resolved.city.name, state: resolved.city.state };
  return { slug: `${service.key}-in-${resolved.canonicalSlug}`, service, location, isSupported: resolved.isSupported };
}
