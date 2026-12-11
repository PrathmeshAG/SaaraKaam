import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { WorkersPage } from "@/components/pages/workers";
import { pageHead } from "@/components/sabkaam-shell";
import { getServiceUrl } from "@/lib/browse-location";
import { isValidCityName } from "@/lib/geo";
import { isTradeKey } from "@/lib/workers";
type WorkersSearch = { trade?: string | undefined; q?: string | undefined; city?: string | undefined };
const getBrowseCityCookieHeader = createServerFn({ method: "GET" }).handler(
  () => getRequestHeader("cookie") ?? "",
);
function selectedBrowseCityFromCookie(cookieHeader: string): string {
  const raw = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith("saarakaam:browse-city="))?.slice("saarakaam:browse-city=".length);
  if (!raw) return "Wardha";
  try { const city = decodeURIComponent(raw); return isValidCityName(city) ? city : "Wardha"; } catch { return "Wardha"; }
}
export const Route = createFileRoute("/workers/")({
  validateSearch: (search: Record<string, unknown>): WorkersSearch => ({
    trade: typeof search["trade"] === "string" && search["trade"] ? search["trade"] : undefined,
    q: typeof search["q"] === "string" && search["q"] ? search["q"].slice(0, 80) : undefined,
    city: typeof search["city"] === "string" && search["city"] ? search["city"].slice(0, 80) : undefined,
  }),
  beforeLoad: async ({ search }) => {
    if (!search.trade) return;
    if (!isTradeKey(search.trade)) throw notFound();
    const cookieHeader = await getBrowseCityCookieHeader();
    const city = search.city?.trim() || selectedBrowseCityFromCookie(cookieHeader);
    if (!isValidCityName(city)) throw notFound();
    const href = getServiceUrl(search.trade, city);
    if (!href) throw notFound();
    throw redirect({ href, statusCode: 301 });
  },
  head: () => pageHead("Book a worker | SaaraKaam", "Find local workmen across all SaaraKaam services."),
  component: WorkersRoute,
});
function WorkersRoute() { const { q } = Route.useSearch(); return <WorkersPage q={q} />; }
