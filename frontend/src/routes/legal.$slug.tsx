import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/pages/legal";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/legal/$slug")({
  head: () => pageHead("Legal | SaaraKaam", "Terms, privacy, refunds and rules."),
  component: function LegalRoute() {
    const { slug } = Route.useParams();
    return <LegalPage slug={slug} />;
  },
});
