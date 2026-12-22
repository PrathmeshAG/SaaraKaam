import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { createIsomorphicFn, createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { WorkerDetailPage } from "@/components/pages/worker-detail";
import { API_BASE, apiEnabled } from "@/lib/api";
import { resolveWorkerProfileUrl, workerSeoMetadata, workerIdCandidates, workerProfileRedirectHref } from "@/lib/worker-seo";
import type { Worker } from "@/lib/workers";

// Only the server build keeps this body; the browser gets a no-op.
const markNotFound = createIsomorphicFn().server(() => setResponseStatus(404));

const loadPublicWorker = createServerFn({ method: "GET" })
  .validator((value: string) => value.slice(0, 300))
  .handler(async ({ data }): Promise<Worker | null> => {
    if (!API_BASE) return null;
    for (const id of workerIdCandidates(data)) {
      const response = await fetch(`${API_BASE}/workers/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (response.status === 404) continue;
      if (!response.ok) throw new Error(`Could not load worker profile (HTTP ${response.status}).`);
      const payload = (await response.json()) as { worker?: Worker };
      if (payload.worker?.id === id) return payload.worker;
    }
    return null;
  });

export function validateWorkerProfileSearch(search: Record<string, unknown>): { again?: string; urgent?: boolean } {
  return {
    ...(typeof search["again"] === "string" ? { again: search["again"].slice(0, 60) } : {}),
    ...(search["urgent"] === true || search["urgent"] === "true" ? { urgent: true } : {}),
  };
}

export const Route = createFileRoute("/workers/$workerId_")({
  validateSearch: validateWorkerProfileSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ params, deps }) => {
    const worker = await loadPublicWorker({ data: params.workerId });
    // A non-Live profile returns 404 to anonymous viewers. Defer that decision to the
    // authenticated browser request so the owner can still open their own profile.
    if (!worker) {
      // Preserve a real HTTP 404 for unknown and anonymous non-Live profiles.
      // The client can still hydrate and retry with the owner's auth token.
      markNotFound();
    }
    if (worker) {
      const resolution = resolveWorkerProfileUrl(params.workerId, worker);
      if (!resolution) throw notFound();
      if (resolution.redirect) {
        throw redirect({ href: workerProfileRedirectHref(resolution.canonicalPath, deps), statusCode: 301 });
      }
    }
    return { worker };
  },
  head: ({ loaderData }) => {
    const worker = loaderData?.worker;
    if (!worker) return { meta: [{ name: "robots", content: "noindex, nofollow" }] };
    const seo = workerSeoMetadata(worker);
    return {
      meta: [
        { title: seo.title }, { name: "description", content: seo.description },
        { name: "robots", content: "index, follow, max-image-preview:large" },
        { property: "og:site_name", content: "SaaraKaam" }, { property: "og:type", content: "profile" },
        { property: "og:title", content: seo.title }, { property: "og:description", content: seo.description },
        { property: "og:url", content: seo.canonical }, { property: "og:image", content: "https://saarakaam.in/og-image.svg" },
        { name: "twitter:card", content: "summary_large_image" }, { name: "twitter:title", content: seo.title },
        { name: "twitter:description", content: seo.description },
      ],
      links: [{ rel: "canonical", href: seo.canonical }],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(seo.structuredData) }],
    };
  },
  component: WorkerDetailRoute,
});
function WorkerDetailRoute() {
  const { workerId } = Route.useParams();
  const { again, urgent } = Route.useSearch();
  const { worker } = Route.useLoaderData();
  return <WorkerDetailPage key={`${worker?.id ?? workerId}-${urgent ? "urgent" : "normal"}`} workerId={workerId} initialWorker={worker ?? undefined} again={again} urgent={urgent} />;
}
