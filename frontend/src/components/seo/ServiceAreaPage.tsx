import { Link } from "@tanstack/react-router";
import { ArrowRight, MapPin, ShieldCheck, Clock3, IndianRupee } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageFrame } from "@/components/sabkaam-shell";
import { JOB_SIZES, TRADES } from "@/lib/workers";
import { formatINR } from "@/lib/sabkaam";
import { SEO_LOCATIONS, type SeoLandingPage } from "@/data/seoLocations";

const SITE_URL = "https://saarakaam.in";

function makeFaqs(page: SeoLandingPage, startingPrice: number, unit: string) {
  const serviceName = page.service.label.toLowerCase();
  const areaName = page.location.displayName;

  return [
    {
      question: `Can I book a ${serviceName} in ${areaName}?`,
      answer: `You can browse ${serviceName} workmen on SaaraKaam and check the profiles available for ${areaName}. Availability and travel coverage depend on each workman's current listing.`,
    },
    {
      question: `How do I book ${serviceName} service in ${areaName}?`,
      answer: `Select Book Now to open the ${page.service.label} category, compare the available profiles and discuss your work details. Confirm the exact address and visit details with the workman before proceeding.`,
    },
    {
      question: `What is the starting price for ${serviceName} in ${areaName}?`,
      answer: `The category's indicative starting price is ${formatINR(startingPrice)} ${unit}. The final quote can change with the task, materials, time and workman's estimate, so confirm the amount before work begins.`,
    },
    {
      question: `Can I get same-day ${serviceName} service in ${areaName}?`,
      answer: `Same-day service depends on workman availability and the time of your request. Check the available profiles and confirm a suitable time directly through the booking flow.`,
    },
    {
      question: `Will the workman travel to my exact location in ${areaName}?`,
      answer: `Workman coverage can vary by profile. Share your exact locality and address during the booking process and confirm that the workman can visit before you finalise the booking.`,
    },
  ];
}

function metaDescription(page: SeoLandingPage) {
  return `Find ${page.service.label.toLowerCase()} services in ${page.location.displayName} with SaaraKaam. Compare ID-checked workmen, view indicative prices and check local availability.`.slice(0, 155);
}

export function ServiceAreaPage({ page }: { page: SeoLandingPage }) {
  const trade = TRADES.find((item) => item.key === page.service.tradeKey);
  const startingPrice = trade?.from ?? 0;
  const unit = trade?.unit ?? "per service";
  const jobSizes = JOB_SIZES[page.service.tradeKey] ?? [];
  const description = metaDescription(page);
  const faqs = makeFaqs(page, startingPrice, unit);
  const nearbyLocations = SEO_LOCATIONS.filter((location) =>
    page.location.nearby.some((nearbySlug) => nearbySlug === location.slug),
  );
  const schema = [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: `${page.service.label} in ${page.location.displayName}`,
      serviceType: page.service.label,
      description,
      areaServed: {
        "@type": "Place",
        name: page.location.displayName,
        address: {
          "@type": "PostalAddress",
          addressLocality: page.location.city,
          addressRegion: page.location.state,
          addressCountry: "IN",
        },
      },
      provider: {
        "@type": "Organization",
        name: "SaaraKaam",
        url: SITE_URL,
      },
      url: `${SITE_URL}/${page.slug}`,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    },
  ];

  return (
    <PageFrame
      eyebrow={`Local services · ${page.location.displayName}`}
      title={`Best ${page.service.label} in ${page.location.displayName} – Book Verified ${page.service.label} Near You`}
      description={`${page.location.introduction} Explore ${page.service.label.toLowerCase()} options on SaaraKaam and check availability for your area.`}
      action={
        <Button asChild>
          <Link to="/workers" search={{ trade: page.service.tradeKey }}>
            Book Now <ArrowRight size={16} />
          </Link>
        </Button>
      }
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(schema).replace(/</g, "\\u003c"),
        }}
      />

      <div className="grid gap-6">
        <section className="grid gap-4 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-center sm:p-6">
          <div>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
              <MapPin size={16} /> Service area
            </p>
            <p className="text-sm leading-7 text-muted-foreground">
              {page.location.introduction} Choose the {page.service.label.toLowerCase()} category to see
              available profiles. The booking page filters by service; select and confirm your
              locality with the workman before booking.
            </p>
          </div>
          <div className="rounded-xl bg-muted/60 p-4">
            <p className="text-xs font-medium text-muted-foreground">Indicative starting price</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{formatINR(startingPrice)}</p>
            <p className="text-xs text-muted-foreground">{unit}</p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Final pricing depends on the task and the workman's quote.
            </p>
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-3" aria-label="Why choose SaaraKaam">
          <div className="rounded-xl border border-border bg-card p-4">
            <ShieldCheck className="mb-2 text-primary" size={21} />
            <h2 className="font-semibold">ID-checked workmen</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Worker identity checks are part of the SaaraKaam onboarding process.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <Clock3 className="mb-2 text-primary" size={21} />
            <h2 className="font-semibold">Check booking availability</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Review profiles and confirm a visit time that works for both sides.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <IndianRupee className="mb-2 text-primary" size={21} />
            <h2 className="font-semibold">Clear price discussion</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              See indicative category pricing and confirm the final quote before work starts.
            </p>
          </div>
        </section>

        <section className="grid gap-3">
          <div className="overflow-hidden rounded-2xl border border-border bg-muted/40">
            <img
              src={`/img/trades/${page.service.tradeKey}.webp`}
              alt={`${page.service.label} service in ${page.location.displayName}`}
              loading="lazy"
              decoding="async"
              className="h-44 w-full object-cover sm:h-56"
            />
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <h2 className="text-xl font-bold">Services and indicative starting prices</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Common {page.service.label.toLowerCase()} jobs people can enquire about in {page.location.displayName}.
              Final pricing is confirmed with the workman after the task is understood.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {jobSizes.map((item) => (
                <div key={item.label} className="rounded-xl border border-border p-3">
                  <h3 className="font-semibold">{item.label}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{item.hint}</p>
                  <p className="mt-2 text-sm font-semibold text-primary">
                    {item.visit
                      ? "Quote after inspection"
                      : `Indicative: ${formatINR(item.from)}–${formatINR(item.to)}`}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-xl font-bold">Frequently asked questions</h2>
          <div className="mt-3 divide-y divide-border">
            {faqs.map((faq) => (
              <details key={faq.question} className="py-3">
                <summary className="cursor-pointer font-semibold">{faq.question}</summary>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-xl font-bold">Explore nearby service areas</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse {page.service.label.toLowerCase()} listings in nearby locations.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {nearbyLocations.map((location) => {
              const targetSlug = `${page.service.key}-in-${location.slug}`;
              return (
                <Link
                  key={location.slug}
                  to="/$seoSlug"
                  params={{ seoSlug: targetSlug }}
                  className="rounded-full border border-border px-3 py-2 text-sm font-medium transition hover:border-primary hover:text-primary"
                >
                  {page.service.label} in {location.displayName}
                </Link>
              );
            })}
            <Link
              to="/locations"
              className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-2 text-sm font-medium transition hover:border-primary hover:text-primary"
            >
              All service areas <ArrowRight size={14} />
            </Link>
          </div>
        </section>
      </div>
    </PageFrame>
  );
}
