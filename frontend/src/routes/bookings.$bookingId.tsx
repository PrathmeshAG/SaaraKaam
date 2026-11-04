import { createFileRoute } from "@tanstack/react-router";
import { BookingDetailPage } from "@/components/pages/booking-detail";
import { pageHead } from "@/components/sabkaam-shell";

export const Route = createFileRoute("/bookings/$bookingId")({
  head: () =>
    pageHead(
      "Your booking | SaaraKaam",
      "Track your booking, contact your worker and see your payment.",
    ),
  component: BookingRoute,
});
function BookingRoute() {
  const { bookingId } = Route.useParams();
  return <BookingDetailPage key={bookingId} bookingId={bookingId} />;
}
