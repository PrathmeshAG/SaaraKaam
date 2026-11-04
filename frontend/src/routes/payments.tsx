import { createFileRoute } from "@tanstack/react-router";
import { PaymentsPage } from "@/components/pages/payments";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/payments")({
  head: () => pageHead("Payments | SaaraKaam", "Your payments, refunds and receipts."),
  component: PaymentsPage,
});
