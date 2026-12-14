import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";
import { Route as SeoSlugRoute } from "@/routes/$seoSlug";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  const routes = [
    "/",
    "/jobs",
    "/jobs/store-associate",
    "/post-job",
    "/workers",
    "/workers/anything",
    "/worker",
    "/worker/setup",
    "/bookings/bk-1",
    "/payments",
    "/checkout",
    "/activity",
    "/explore",
    "/messages",
    "/notifications",
    "/profile",
    "/business",
    "/settings",
    "/support",
    "/welcome",
    "/staff",
    "/admin",
    "/admin/users",
    "/admin/workers",
    "/admin/listings",
    "/admin/categories",
    "/admin/reports",
    "/admin/bookings",
    "/admin/payments",
    "/admin/analytics",
    "/admin/settings",
  ];

  it.each(routes)("matches a page for %s", (path) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    expect(router.matchRoutes(path).at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("rejects an unknown SEO slug with notFound", async () => {
    const loader = SeoSlugRoute.options.loader as unknown as (context: {
      params: { seoSlug: string };
    }) => Promise<unknown>;

    await expect(loader({ params: { seoSlug: "not-a-page" } })).rejects.toMatchObject({
      isNotFound: true,
    });
  });
});
