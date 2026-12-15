import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { ServiceAreaPage } from "@/components/seo/ServiceAreaPage";
import { WorkersPage } from "@/components/pages/workers";
import { resolveSeoLandingPage, resolveSeoLocationSlug } from "@/data/seoLocations";
import { apiEnabled } from "@/lib/api";
import { getCategories } from "@/lib/use-categories";
import type { Trade } from "@/lib/workers";
const SITE_URL = "https://saarakaam.in";
export const Route = createFileRoute("/$seoSlug")({
  loader: async ({ params }) => {
    const slug = params.seoSlug.trim().toLowerCase();
    if (!apiEnabled) {
      const page = resolveSeoLandingPage(slug);
      if (!page) throw notFound();
      if (page.slug !== slug) throw redirect({ to: "/$seoSlug", params: { seoSlug: page.slug }, replace: true });
      return page;
    }
    const categories = await getCategories(true);
    const category = [...categories].sort((a, b) => b.slug.length - a.slug.length)
      .find((item) => slug.startsWith(`${item.slug}-in-`));
    if (!category) throw notFound();
    const citySlug = slug.slice(category.slug.length + 4);
    const resolved = resolveSeoLocationSlug(citySlug);
    if (!resolved) throw notFound();
    const canonicalSlug = `${category.slug}-in-${resolved.canonicalSlug}`;
    if (canonicalSlug !== slug) throw redirect({ to: "/$seoSlug", params: { seoSlug: canonicalSlug }, replace: true });
    const service: Trade = {
      key: category.slug, label: category.name, hi: category.name, mr: category.name,
      art: "plumber", tone: "mint", unit: "per visit", from: 0,
      blurb: category.subtitle ?? "", keywords: new RegExp(category.keywords.join("|") || category.name, "i"),
      problems: category.jobTypes ?? [],
    };
    return {
      slug, service,
      location: { slug: resolved.canonicalSlug, name: resolved.city.name, displayName: resolved.city.name, city: resolved.city.name, state: resolved.city.state, introduction: "", nearby: [] },
      isSupported: resolved.isSupported,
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
  if (!page.isSupported) return <section className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center gap-4 px-5 text-center"><h1 className="text-2xl font-bold">Yahan abhi service nahi hai</h1><p className="text-sm text-muted-foreground">SaaraKaam abhi {page.location.displayName} mein available nahi hai. Apni serviceable location choose karein.</p><button type="button" className="rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground" onClick={() => window.dispatchEvent(new Event("saarakaam:open-location-picker"))}>Change location</button></section>;
  return <WorkersPage key={`${page.service.key}|${page.location.city}`} trade={page.service.key} cityOverride={page.location.city} seoPage seoContent={<ServiceAreaPage page={page} />} />;
}
