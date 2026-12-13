import { createFileRoute, notFound } from "@tanstack/react-router";
import { ServiceAreaPage } from "@/components/seo/ServiceAreaPage";
import { WorkersPage } from "@/components/pages/workers";
import { resolveSeoLandingPage, slugifySeoCity } from "@/data/seoLocations";
import { CITIES } from "@/lib/geo";
import { apiEnabled } from "@/lib/api";
import { getCategories } from "@/lib/use-categories";
import type { Trade } from "@/lib/workers";
const SITE_URL = "https://saarakaam.in";
export const Route = createFileRoute("/$seoSlug")({
  loader: async ({ params }) => {
    if (!apiEnabled) {
      const page = resolveSeoLandingPage(params.seoSlug);
      if (!page) throw notFound();
      return page;
    }
    const slug = params.seoSlug.trim().toLowerCase();
    const categories = await getCategories(true);
    const category = [...categories].sort((a, b) => b.slug.length - a.slug.length)
      .find((item) => slug.startsWith(`${item.slug}-in-`));
    if (!category) throw notFound();
    const citySlug = slug.slice(category.slug.length + 4);
    const city = CITIES.find((item) => slugifySeoCity(item.name) === citySlug);
    if (!city) throw notFound();
    const service: Trade = {
      key: category.slug, label: category.name, hi: category.name, mr: category.name,
      art: "plumber", tone: "mint", unit: "per visit", from: 0,
      blurb: category.subtitle ?? "", keywords: new RegExp(category.keywords.join("|") || category.name, "i"),
      problems: category.jobTypes ?? [],
    };
    return {
      slug, service,
      location: { slug: citySlug, name: city.name, displayName: city.name, city: city.name, state: city.state, introduction: "", nearby: [] },
      isSupported: true,
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const title = `${loaderData.service.label} in ${loaderData.location.displayName} | SaaraKaam`;
    const description = `Find and compare ${loaderData.service.label.toLowerCase()} workers in ${loaderData.location.displayName}. View profiles, availability and booking details on SaaraKaam.`;
    const canonical = `${SITE_URL}/${loaderData.slug}`;
    return { meta: [
      { title }, { name: "description", content: description }, { name: "robots", content: "noindex, follow" },
      { property: "og:site_name", content: "SaaraKaam" }, { property: "og:locale", content: "en_IN" }, { property: "og:type", content: "website" },
      { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:url", content: canonical },
      { property: "og:image", content: `${SITE_URL}/og-image.svg` }, { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title }, { name: "twitter:description", content: description },
    ], links: [{ rel: "canonical", href: canonical }] };
  },
  component: ServiceCityRoute,
});
function ServiceCityRoute() {
  const page = Route.useLoaderData();
  return <WorkersPage key={`${page.service.key}|${page.location.city}`} trade={page.service.key} cityOverride={page.location.city} seoPage seoContent={<ServiceAreaPage page={page} />} />;
}
