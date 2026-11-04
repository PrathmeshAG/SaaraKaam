import { createFileRoute } from "@tanstack/react-router";
import { HistoryPage } from "@/components/pages/history";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/history")({
  head: () =>
    pageHead("Booking history | SaaraKaam", "Every booking you made, with amounts and status."),
  component: HistoryPage,
});
