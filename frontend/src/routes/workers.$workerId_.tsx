import { createFileRoute } from "@tanstack/react-router";
import { WorkerDetailPage } from "@/components/pages/worker-detail";
import { pageHead } from "@/components/sabkaam-shell";

export const Route = createFileRoute("/workers/$workerId_")({
  head: () =>
    pageHead(
      "Worker profile | SaaraKaam",
      "See a worker's profile, prices and reviews, then book.",
    ),
  validateSearch: (
    search: Record<string, unknown>,
  ): { again?: string; urgent?: boolean; city?: string } => ({
    ...(typeof search["again"] === "string" ? { again: search["again"].slice(0, 60) } : {}),
    ...(search["urgent"] === true || search["urgent"] === "true" ? { urgent: true } : {}),
    ...(typeof search["city"] === "string" ? { city: search["city"].slice(0, 80) } : {}),
  }),
  component: WorkerDetailRoute,
});
function WorkerDetailRoute() {
  const { workerId } = Route.useParams();
  const { again, urgent, city } = Route.useSearch();
  return (
    <WorkerDetailPage
      key={`${workerId}-${urgent ? "urgent" : "normal"}-${city ?? ""}`}
      workerId={workerId}
      again={again}
      urgent={urgent}
      searchCity={city}
    />
  );
}
