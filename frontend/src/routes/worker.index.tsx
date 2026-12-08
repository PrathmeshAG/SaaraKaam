import { createFileRoute } from "@tanstack/react-router";
import {
  normalizeWorkerTab,
  WorkerDashboardPage,
  type WorkerTab,
} from "@/components/pages/worker-dashboard";
import { pageHead } from "@/components/sabkaam-shell";

type Search = { tab?: WorkerTab };
export const Route = createFileRoute("/worker/")({
  validateSearch: (search: Record<string, unknown>): Search => {
    const tab = normalizeWorkerTab(search["tab"]);
    return tab ? { tab } : {};
  },
  head: () =>
    pageHead(
      "Worker dashboard | SaaraKaam",
      "Your bookings, profile, alerts and earnings.",
    ),
  component: WorkerRoute,
});
function WorkerRoute() {
  const { tab } = Route.useSearch();
  return <WorkerDashboardPage tab={tab ?? "home"} />;
}
