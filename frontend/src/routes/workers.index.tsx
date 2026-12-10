import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { WorkersPage } from "@/components/pages/workers";
import { pageHead } from "@/components/sabkaam-shell";
import { readBrowseCity, seoPathForTrade } from "@/lib/browse-location";
type WorkersSearch = { trade?: string | undefined; q?: string | undefined; city?: string | undefined };
export const Route = createFileRoute("/workers/")({
  validateSearch: (search: Record<string, unknown>): WorkersSearch => ({
    trade: typeof search["trade"] === "string" && search["trade"] ? search["trade"] : undefined,
    q: typeof search["q"] === "string" && search["q"] ? search["q"].slice(0, 80) : undefined,
    city: typeof search["city"] === "string" && search["city"] ? search["city"].slice(0, 80) : undefined,
  }),
  head: ({ search }) => {
    const head = pageHead(
      "Book a worker | SaaraKaam",
      "Find plumbers, electricians, carpenters, painters and photographers near you.",
      "/workers",
      !search.trade && !search.q && !search.city,
    );
    if (!search.trade && !search.q && !search.city) return head;
    return {
      ...head,
      meta: head.meta.map((item) =>
        "name" in item && item.name === "robots" ? { ...item, content: "noindex, follow" } : item,
      ),
    };
  },
  component: WorkersRoute,
});
function WorkersRoute() {
  const { trade, q } = Route.useSearch();
  const navigate = useNavigate();
  useEffect(() => {
    if (!trade) return;
    const city = readBrowseCity("");
    const seoPath = seoPathForTrade(trade, city);
    if (seoPath) navigate({ to: seoPath, replace: true });
  }, [trade, navigate]);
  return <WorkersPage key={`${trade ?? ""}|${q ?? ""}`} trade={trade} q={q} />;
}
