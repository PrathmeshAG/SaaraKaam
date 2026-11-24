import { createFileRoute } from "@tanstack/react-router";
import { CareersPage } from "@/components/pages/legal";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/careers")({
  head: () => pageHead("Careers | SaaraKaam", "Open roles at SaaraKaam.", "/careers"),
  component: CareersPage,
});
