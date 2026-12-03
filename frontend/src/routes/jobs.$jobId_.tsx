import { createFileRoute } from "@tanstack/react-router";
import { JobDetailPage } from "@/components/pages/jobs";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/jobs/$jobId_")({
  head: ({ params }) =>
    pageHead(
      `${params.jobId.replaceAll("-", " ")} | SaaraKaam`,
      "Explore an example local job and apply in the SaaraKaam demo.",
      undefined,
      false,
    ),
  component: JobDetailRoute,
});
function JobDetailRoute() {
  const { jobId } = Route.useParams();
  return <JobDetailPage key={jobId} jobId={jobId} />;
}
