import { createFileRoute } from "@tanstack/react-router";
import { SupportPage } from "@/components/pages/support";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/support")({
  head: () => pageHead("Support | SaaraKaam", "Answers and a demo contact form."),
  component: SupportPage,
});
