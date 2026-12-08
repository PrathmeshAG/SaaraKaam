import { createFileRoute } from "@tanstack/react-router";
import { CheckoutPage } from "@/components/pages/checkout";
import { pageHead } from "@/components/sabkaam-shell";
type CheckoutSearch = { booking?: string | undefined };
export const Route = createFileRoute("/checkout")({
  validateSearch: (search: Record<string, unknown>): CheckoutSearch => ({
    booking:
      typeof search["booking"] === "string" && search["booking"] ? search["booking"] : undefined,
  }),
  head: () => pageHead("Checkout | SaaraKaam", "Review your booking and complete payment securely."),
  component: CheckoutRoute,
});
function CheckoutRoute() {
  const { booking } = Route.useSearch();
  return <CheckoutPage key={booking ?? "latest"} {...(booking ? { bookingId: booking } : {})} />;
}
