import { createFileRoute } from "@tanstack/react-router";
import { PostJobPage } from "@/components/pages/post-job";
import { pageHead } from "@/components/sabkaam-shell";
export const Route = createFileRoute("/post-job")({
  head: () =>
    pageHead("Post a job | SaaraKaam", "Hire local staff for your shop, restaurant or event team.", undefined, false),
  component: PostJobPage,
});
