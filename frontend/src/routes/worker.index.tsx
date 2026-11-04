import { createFileRoute } from "@tanstack/react-router";
import {
  WORKER_TABS,
  WorkerDashboardPage,
  type WorkerTab,
} from "@/components/pages/worker-dashboard";
import { pageHead } from "@/components/sabkaam-shell";

type Search = { tab?: WorkerTab };
export const Route = createFileRoute("/worker/")({
  validateSearch: (search: Record<string, unknown>): Search =>
    WORKER_TABS.includes(search["tab"] as WorkerTab) ? { tab: search["tab"] as WorkerTab } : {},
  head: () =>
    pageHead(
      "Worker dashboard | SaaraKaam",
      "Your booking requests, alerts, profile and earnings.",
    ),
  component: WorkerRoute,
});
function WorkerRoute() {
  const { tab } = Route.useSearch();
  return <WorkerDashboardPage tab={tab ?? "requests"} />;
}
