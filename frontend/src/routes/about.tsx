import { createFileRoute } from "@tanstack/react-router";
import { AboutPage } from "@/components/pages/about";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/about")({
  head: () =>
    pageHead(
      "About SaaraKaam",
      "Book trusted local workers and find jobs near you. How SaaraKaam works, our plans and our rules.",
      "/about",
    ),
  component: AboutPage,
});
