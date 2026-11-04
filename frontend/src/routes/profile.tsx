import { createFileRoute } from "@tanstack/react-router";
import { ProfilePage } from "@/components/pages/profile";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/profile")({
  head: () => pageHead("Profile | SaaraKaam", "Your demo profile."),
  component: ProfilePage,
});
