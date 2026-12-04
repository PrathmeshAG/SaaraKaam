import { createFileRoute, Link } from "@tanstack/react-router";
import { PageFrame, pageHead } from "@/components/sabkaam-shell";
import { SEO_LANDING_PAGES, SEO_LOCATIONS } from "@/data/seoLocations";

export const Route = createFileRoute("/locations")({
  head: () =>
    pageHead(
      "Service Areas | SaaraKaam",
      "Browse local service pages for plumbers, electricians, carpenters, painters, AC repair and home cleaning.",
      "/locations",
    ),
  component: LocationsPage,
});

function LocationsPage() {
  return (
    <PageFrame
      eyebrow="SaaraKaam service directory"
      title="Local services by area"
      description="Choose a service and location to explore local workman listings, indicative starting prices and booking information."
    >
      <div className="grid gap-5">
        {SEO_LOCATIONS.map((location) => (
          <section key={location.slug} className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <h2 className="text-lg font-bold">{location.displayName}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{location.introduction}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {SEO_LANDING_PAGES.filter((page) => page.location.slug === location.slug).map((page) => (
                <Link
                  key={page.slug}
                  to="/$seoSlug"
                  params={{ seoSlug: page.slug }}
                  className="rounded-full border border-border px-3 py-2 text-sm font-medium transition hover:border-primary hover:text-primary"
                >
                  {page.service.label}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </PageFrame>
  );
}
