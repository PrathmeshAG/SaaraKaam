import { createFileRoute, notFound } from "@tanstack/react-router";
import { ServiceAreaPage } from "@/components/seo/ServiceAreaPage";
import { getSeoLandingPage } from "@/data/seoLocations";

const SITE_URL = "https://saarakaam.in";

export const Route = createFileRoute("/$seoSlug")({
  loader: ({ params }) => {
    const page = getSeoLandingPage(params.seoSlug);
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const title = `${loaderData.service.label} in ${loaderData.location.displayName} | Local ${loaderData.service.pluralLabel} Near You - SaaraKaam`;
    const description =
      `Find ${loaderData.service.label.toLowerCase()} services in ${loaderData.location.displayName}, Maharashtra. Compare local worker profiles, skills and starting prices on SaaraKaam, and check availability for your next home repair.`.slice(0, 160);
    const canonical = `${SITE_URL}/${loaderData.slug}`;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { name: "robots", content: "index, follow, max-image-preview:large" },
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
