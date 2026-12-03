import { createFileRoute } from "@tanstack/react-router";
import { WelcomePage } from "@/components/pages/welcome";
import { pageHead } from "@/components/sabkaam-shell";
type Search = { next?: string };
/** Only same-site paths are accepted, so a crafted link cannot send someone to another website after sign-in. */
export const safeNext = (value: unknown): string | undefined =>
  typeof value === "string" && /^\/(?!\/)[\w\-./$?=&%]*$/.test(value) && value.length < 200
    ? value
    : undefined;
export const Route = createFileRoute("/welcome")({
  validateSearch: (search: Record<string, unknown>): Search => {
    const next = safeNext(search["next"]);
    return next ? { next } : {};
  },
  head: () => pageHead("Welcome | SaaraKaam", "Sign in to manage your SaaraKaam account and bookings."),
  component: WelcomePage,
});
