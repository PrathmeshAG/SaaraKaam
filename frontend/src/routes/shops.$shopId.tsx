import { createFileRoute } from "@tanstack/react-router";
import { ShopPage } from "@/components/pages/shop";
import { pageHead } from "@/components/sabkaam-shell";

export const Route = createFileRoute("/shops/$shopId")({
  head: () =>
    pageHead("Shop profile | SaaraKaam", "A shop's photos, timing, openings and reviews.", undefined, false),
  component: ShopRoute,
});
function ShopRoute() {
  const { shopId } = Route.useParams();
  return <ShopPage key={shopId} shopId={shopId} />;
}
