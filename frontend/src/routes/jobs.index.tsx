import { createFileRoute } from "@tanstack/react-router";
import { JobsPage } from "@/components/pages/jobs";
import { pageHead } from "@/components/sabkaam-shell";

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);
type JobsSearch = {
  q?: string | undefined;
  type?: string | undefined;
  category?: string | undefined;
};

export const Route = createFileRoute("/jobs/")({
  validateSearch: (search: Record<string, unknown>): JobsSearch => ({
    q: text(search["q"]),
    type: text(search["type"]),
    category: text(search["category"]),
  }),
  head: () =>
    pageHead(
      "Find work | SaaraKaam",
      "Explore local jobs, flexible shifts and work opportunities nearby.",
      "/jobs",
      false,
    ),
  component: JobsRoute,
});

function JobsRoute() {
  const search = Route.useSearch();
  return (
    <JobsPage
      key={`${search.q}|${search.type}|${search.category}`}
      initialQuery={search.q ?? ""}
      initialType={search.type ?? "All work"}
      initialCategory={search.category ?? ""}
    />
  );
}
