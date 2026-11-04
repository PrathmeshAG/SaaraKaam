import { createFileRoute } from "@tanstack/react-router";
import { NotificationsPage } from "@/components/pages/notifications";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/notifications")({
  head: () => pageHead("Notifications | SaaraKaam", "Updates about your local work and plans."),
  component: NotificationsPage,
});
