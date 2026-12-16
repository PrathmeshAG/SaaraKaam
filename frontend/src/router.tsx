import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { BrandLoader } from "./components/brand-loader";
import { routeTree } from "./routeTree.gen";

/** Shown while the next page loads, so nobody stares at a blank screen. */
function PageSkeleton() {
  return <BrandLoader label="Loading" />;
}

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    scrollRestorationBehavior: "instant",
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: PageSkeleton,
    defaultPendingMs: 120,
    defaultPendingMinMs: 300,
  });

  return router;
};
