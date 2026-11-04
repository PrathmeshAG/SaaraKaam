import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/services/$serviceId_")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/workers", search: { trade: params.serviceId } });
  },
});
