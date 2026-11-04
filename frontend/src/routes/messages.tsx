import { createFileRoute } from "@tanstack/react-router";
import { MessagesPage } from "@/components/pages/messages";
import { pageHead } from "@/components/sabkaam-shell";
type MessagesSearch = { c?: string | undefined };
export const Route = createFileRoute("/messages")({
  validateSearch: (search: Record<string, unknown>): MessagesSearch => ({
    c: typeof search["c"] === "string" && search["c"] ? search["c"] : undefined,
  }),
  head: () => pageHead("Messages | SaaraKaam", "Local conversations with employers and providers."),
  component: MessagesRoute,
});
function MessagesRoute() {
  const { c } = Route.useSearch();
  return <MessagesPage key={c ?? "none"} initialConversation={c ?? ""} />;
}
