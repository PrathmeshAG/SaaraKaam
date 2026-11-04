import { createFileRoute } from "@tanstack/react-router";
import { ActivityPage } from "@/components/pages/activity";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/activity")({
  head: () =>
    pageHead("Activity | SaaraKaam", "Applications, work posts and bookings in one place."),
  component: ActivityPage,
});
