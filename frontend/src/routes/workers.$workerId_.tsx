import { createFileRoute } from "@tanstack/react-router";
import { WorkerDetailPage } from "@/components/pages/worker-detail";
import { pageHead } from "@/components/sabkaam-shell";

export const Route = createFileRoute("/workers/$workerId_")({
  head: () =>
    pageHead(
      "Worker profile | SaaraKaam",
      "See a worker's profile, prices and reviews, then book.",
    ),
  validateSearch: (search: Record<string, unknown>): { again?: string } =>
    typeof search["again"] === "string" ? { again: search["again"].slice(0, 60) } : {},
  component: WorkerDetailRoute,
});
function WorkerDetailRoute() {
  const { workerId } = Route.useParams();
  const { again } = Route.useSearch();
  return <WorkerDetailPage key={workerId} workerId={workerId} again={again} />;
}
