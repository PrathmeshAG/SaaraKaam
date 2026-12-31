import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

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

  it("matches /not-a-page to the SEO slug route and its loader returns not found", async () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes("/not-a-page");
    const seoMatch = matches.at(-1);

    expect(seoMatch?.routeId).toBe("/$seoSlug");

    const loader = router.routesById["/$seoSlug"].options.loader as ((context: never) => Promise<unknown>) | undefined;
    expect(loader).toBeTypeOf("function");
    await expect(loader?.({ params: { seoSlug: "not-a-page" } } as never))
      .rejects.toMatchObject({ isNotFound: true });
  });
});
