import { createFileRoute } from "@tanstack/react-router";
import { BusinessPage } from "@/components/pages/business";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/business")({
  head: () =>
    pageHead(
      "Business workspace | SaaraKaam",
      "A sample business workspace with openings and applicants.",
      undefined,
      false,
    ),
  component: BusinessPage,
});
