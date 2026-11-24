import { createFileRoute } from "@tanstack/react-router";
import { ExplorePage } from "@/components/pages/explore";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/explore")({
  head: () => pageHead("Explore | SaaraKaam", "Browse local work and service categories.", "/explore"),
  component: ExplorePage,
});
