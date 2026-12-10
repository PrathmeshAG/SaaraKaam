import { createFileRoute } from "@tanstack/react-router";
import { WorkersPage } from "@/components/pages/workers";
import { pageHead } from "@/components/sabkaam-shell";
import { seoPathForTrade } from "@/lib/browse-location";
type WorkersSearch = { trade?: string | undefined; q?: string | undefined; city?: string | undefined };
export const Route = createFileRoute("/workers/")({
  validateSearch: (search: Record<string, unknown>): WorkersSearch => ({
    trade: typeof search["trade"] === "string" && search["trade"] ? search["trade"] : undefined,
    q: typeof search["q"] === "string" && search["q"] ? search["q"].slice(0, 80) : undefined,
    city: typeof search["city"] === "string" && search["city"] ? search["city"].slice(0, 80) : undefined,
  }),
  head: ({ search }) => {
    const canonicalPath = search.trade && search.city
      ? seoPathForTrade(search.trade, search.city)
      : undefined;
    return pageHead(
      "Book a worker | SaaraKaam",
      "Find plumbers, electricians, carpenters, painters and photographers near you.",
      canonicalPath,
    );
  },
  component: WorkersRoute,
});
function WorkersRoute() {
  const { trade, q, city } = Route.useSearch();
  return <WorkersPage key={`${trade ?? ""}|${q ?? ""}|${city ?? ""}`} trade={trade} q={q} cityOverride={city} />;
}
