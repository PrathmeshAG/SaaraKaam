import { createFileRoute, Link } from "@tanstack/react-router";
import { PageFrame, pageHead } from "@/components/sabkaam-shell";
import { SEO_LANDING_PAGES, SEO_LOCATIONS } from "@/data/seoLocations";

export const Route = createFileRoute("/locations")({
  head: () =>
    pageHead(
      "Local Service Areas | SaaraKaam",
      "Explore SaaraKaam's local service pages and join as a plumber, electrician, carpenter, painter, AC repair professional or home cleaner.",
      "/locations",
    ),
  component: LocationsPage,
});

function LocationsPage() {
  return (
    <PageFrame
      eyebrow="SaaraKaam local network"
      title="Explore services and areas"
      description="SaaraKaam is onboarding local service professionals in these areas. Choose a category to learn about joining and indicative price ranges."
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
                  Join as {page.service.joinAsPhrase}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </PageFrame>
  );
}
