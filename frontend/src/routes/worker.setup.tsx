import { createFileRoute } from "@tanstack/react-router";
import { WorkerSetupPage } from "@/components/pages/worker-setup";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/worker/setup")({
  head: () =>
    pageHead(
      "Become a worker | SaaraKaam",
      "Create your worker profile and start getting bookings.",
    ),
  component: WorkerSetupPage,
});
