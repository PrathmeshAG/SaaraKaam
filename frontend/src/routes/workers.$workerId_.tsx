import { createFileRoute } from "@tanstack/react-router";
import { WorkerDetailPage } from "@/components/pages/worker-detail";
import { pageHead } from "@/components/sabkaam-shell";

export function validateWorkerProfileSearch(search: Record<string, unknown>): { again?: string; urgent?: boolean } {
  return {
    ...(typeof search["again"] === "string" ? { again: search["again"].slice(0, 60) } : {}),
    ...(search["urgent"] === true || search["urgent"] === "true" ? { urgent: true } : {}),
  };
}

export const Route = createFileRoute("/workers/$workerId_")({
  head: () =>
    pageHead(
      "Worker profile | SaaraKaam",
      "See a worker's profile, prices and reviews, then book.",
    ),
  // Legacy ?city= links remain valid; city is intentionally ignored in favour of the shared profile location.
  validateSearch: validateWorkerProfileSearch,
  component: WorkerDetailRoute,
});
function WorkerDetailRoute() {
  const { workerId } = Route.useParams();
  const { again, urgent } = Route.useSearch();
  return (
    <WorkerDetailPage
      key={`${workerId}-${urgent ? "urgent" : "normal"}`}
      workerId={workerId}
      again={again}
      urgent={urgent}
    />
  );
}
