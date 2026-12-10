import { createFileRoute, redirect } from "@tanstack/react-router";
import { WorkersPage } from "@/components/pages/workers";
import { pageHead } from "@/components/sabkaam-shell";
import { SEO_LANDING_PAGES } from "@/data/seoLocations";
type WorkersSearch = { trade?: string | undefined; q?: string | undefined; city?: string | undefined };
export const Route = createFileRoute("/workers/")({
  validateSearch: (search: Record<string, unknown>): WorkersSearch => ({
    trade: typeof search["trade"] === "string" && search["trade"] ? search["trade"] : undefined,
    q: typeof search["q"] === "string" && search["q"] ? search["q"].slice(0, 80) : undefined,
    city: typeof search["city"] === "string" && search["city"] ? search["city"].slice(0, 80) : undefined,
  }),
  beforeLoad: ({ search }) => {
    if (!search.trade || !search.city) return;
    const landingPage = SEO_LANDING_PAGES.find(
      (page) =>
        page.service.tradeKey === search.trade?.toLowerCase() &&
        [page.location.city, page.location.name, page.location.displayName].some(
          (cityName) => cityName.toLowerCase() === search.city?.trim().toLowerCase(),
        ),
    );
    if (landingPage) {
      throw redirect({
        to: "/$seoSlug",
        params: { seoSlug: landingPage.slug },
        replace: true,
      });
    }
  },
  head: ({ search }) =>
    pageHead(
      "Book a worker | SaaraKaam",
      "Find plumbers, electricians, carpenters, painters and photographers near you.",
      "/workers",
      !search.trade && !search.q && !search.city,
    ),
  component: WorkersRoute,
});
function WorkersRoute() {
  const { trade, q } = Route.useSearch();
  return <WorkersPage key={`${trade ?? ""}|${q ?? ""}`} trade={trade} q={q} />;
}
