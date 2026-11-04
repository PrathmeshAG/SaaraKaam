import { createFileRoute, redirect } from "@tanstack/react-router";

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);
export const Route = createFileRoute("/services/")({
  validateSearch: (search: Record<string, unknown>) => ({ q: text(search["q"]) }),
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/workers", search: search.q ? { q: search.q } : {} });
  },
});
