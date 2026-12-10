import { createFileRoute, notFound } from "@tanstack/react-router";
import { ServiceAreaPage } from "@/components/seo/ServiceAreaPage";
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
    const title = loaderData.isSupported
      ? `${loaderData.service.label} in ${loaderData.location.displayName} | Local ${loaderData.service.pluralLabel} Near You - SaaraKaam`
      : `SaaraKaam is not available in ${loaderData.location.displayName} yet | SaaraKaam`;
    const rawDescription = loaderData.isSupported
      ? `Find ${loaderData.service.label.toLowerCase()} services in ${loaderData.location.displayName}, Maharashtra. Compare worker profiles, skills and prices on SaaraKaam, and check local availability before booking online.`
      : `SaaraKaam is not available in ${loaderData.location.displayName} yet. See when local services launch and browse available services in Wardha.`;
    const description = rawDescription.length <= 160
      ? rawDescription
      : rawDescription.slice(0, 160).slice(0, rawDescription.slice(0, 160).lastIndexOf(" "));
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
  return <ServiceAreaPage page={page} />;
}
