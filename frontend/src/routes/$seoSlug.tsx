import { createFileRoute, notFound } from "@tanstack/react-router";
import { ServiceAreaPage } from "@/components/seo/ServiceAreaPage";
import { WorkersPage } from "@/components/pages/workers";
import { resolveSeoLandingPage } from "@/data/seoLocations";

const SITE_URL = "https://saarakaam.in";

export const Route = createFileRoute("/$seoSlug")({
  loader: ({ params }) => {
    const page = resolveSeoLandingPage(params.seoSlug);
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const title = `${loaderData.service.label} in ${loaderData.location.displayName} | SaaraKaam`;
    const description = `Compare ${loaderData.service.label.toLowerCase()} worker profiles, skills and availability in ${loaderData.location.displayName} on SaaraKaam.`;
    const canonical = `${SITE_URL}/${loaderData.slug}`;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { name: "robots", content: loaderData.isSupported ? "index, follow, max-image-preview:large" : "noindex, follow" },
        { property: "og:site_name", content: "SaaraKaam" },
        { property: "og:locale", content: "en_IN" },
        { property: "og:type", content: "website" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: canonical },
        { property: "og:image", content: `${SITE_URL}/og-image.svg` },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: SeoLandingRoute,
});

function SeoLandingRoute() {
  const page = Route.useLoaderData();
  return (
    <WorkersPage
      key={`${page.service.tradeKey}|${page.location.city}`}
      trade={page.service.tradeKey}
      cityOverride={page.location.city}
      seoPage
      seoSupported={page.isSupported}
      seoContent={<ServiceAreaPage page={page} />}
    />
  );
}
