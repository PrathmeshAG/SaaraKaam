import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/pages/home";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "SaaraKaam | Local work and services",
      "Book trusted local workmen and everyday services in one place.",
      "/",
    ),
  component: HomePage,
});
