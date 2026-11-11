import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/pages/legal";
import { pageHead } from "@/components/sabkaam-shell";

export const Route = createFileRoute("/legal/")({
  head: () => pageHead("Policies & Legal Centre | SaaraKaam", "Terms, privacy, refunds, platform rules and grievance information in one place."),
  component: () => <LegalPage />,
});
