import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/pages/settings";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/settings")({
  head: () => pageHead("Settings | SaaraKaam", "Language, notifications and account settings."),
  component: SettingsPage,
});
