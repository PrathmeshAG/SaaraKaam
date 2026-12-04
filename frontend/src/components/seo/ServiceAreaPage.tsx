import { Link } from "@tanstack/react-router";
import { ArrowRight, MapPin, IndianRupee, UserPlus, MapPinned, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageFrame } from "@/components/sabkaam-shell";
import { JOB_SIZES, TRADES } from "@/lib/workers";
import { formatINR } from "@/lib/sabkaam";
import { SEO_LOCATIONS, type SeoLandingPage } from "@/data/seoLocations";

const SITE_URL = "https://saarakaam.in";

function makeFaqs(page: SeoLandingPage) {
  const serviceName = page.service.label.toLowerCase();
  const areaName = page.location.displayName;
  const profession = page.service.pluralLabel;

  return [
    {
      question: `How can I join SaaraKaam as ${page.service.joinAsPhrase} in ${areaName}?`,
      answer: `Choose “Join as ${page.service.joinAsPhrase} in ${areaName}” to open the existing workman registration flow. Sign in, complete your work profile and submit it for review. You can add your skills, service area and starting prices there.`,
    },
    {
      question: `Are ${serviceName} bookings live in ${areaName}?`,
      answer: `Not yet. SaaraKaam is growing in ${areaName} and is onboarding local ${profession} now. We do not currently promise service availability or a booking date for this area.`,
    },
    {
      question: `When will ${serviceName} services launch in ${areaName}?`,
      answer: `There is no confirmed launch date yet. Launch timing will depend on local onboarding and readiness. This page will be updated when the status changes.`,
    },
    {
      question: `Are the ${serviceName} prices shown for ${areaName} final quotes?`,
      answer: `No. The prices on this page are approximate indicative estimates based on SaaraKaam category ranges. They are not quotes from a local professional and may vary with the job, materials and site conditions.`,
    },
    {
      question: `Can I choose my work area and prices when I join?`,
      answer: `Yes. The existing workman profile setup lets you enter your city, locality, service areas, skills and starting prices. Submitting a profile does not guarantee customer enquiries or bookings.`,
    },
  ];
}

function pageTitle(page: SeoLandingPage) {
  return `${page.service.label} in ${page.location.displayName} | SaaraKaam`.slice(0, 60);
}

function metaDescription(page: SeoLandingPage) {
  return `Explore ${page.service.label.toLowerCase()} in ${page.location.displayName} on SaaraKaam. Local professionals can join while we build the area's service network.`.slice(0, 155);
}

export function ServiceAreaPage({ page }: { page: SeoLandingPage }) {
  const trade = TRADES.find((item) => item.key === page.service.tradeKey);
  const startingPrice = trade?.from ?? 0;
  const unit = trade?.unit ?? "per service";
  const jobSizes = JOB_SIZES[page.service.tradeKey] ?? [];
  const description = metaDescription(page);
  const faqs = makeFaqs(page);
  const nearbyLocations = SEO_LOCATIONS.filter((location) =>
    page.location.nearby.some((nearbySlug) => nearbySlug === location.slug),
  );
  const title = pageTitle(page);
  const canonical = `${SITE_URL}/${page.slug}`;
  const schema = [
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: title,
      description,
      url: canonical,
      about: {
        "@type": "Thing",
        name: `${page.service.label} professional onboarding in ${page.location.displayName}`,
      },
      publisher: {
        "@type": "Organization",
        name: "SaaraKaam",
        url: SITE_URL,
      },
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
      eyebrow={`Local professional onboarding · ${page.location.displayName}`}
      title={`${page.service.label} in ${page.location.displayName} – Find Local ${page.service.pluralLabel} on SaaraKaam`}
      description={`${page.location.introduction} Explore how to join SaaraKaam as a ${page.service.label.toLowerCase()} in ${page.location.displayName}.`}
      action={
        <Button asChild>
          <Link to="/worker/setup">
            <UserPlus size={16} /> Join as {page.service.joinAsPhrase} in {page.location.displayName}
            <ArrowRight size={16} />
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
              <MapPin size={16} /> Building the local network
            </p>
            <p className="text-sm leading-7 text-muted-foreground">
              {page.location.introduction}
            </p>
            <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-sm font-medium text-foreground">
              SaaraKaam is growing in {page.location.displayName}. We're onboarding local {page.service.pluralLabel} now.
            </p>
          </div>
          <div className="rounded-xl bg-muted/60 p-4">
            <p className="text-xs font-medium text-muted-foreground">Indicative starting price</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{formatINR(startingPrice)}</p>
            <p className="text-xs text-muted-foreground">{unit}</p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Approximate category estimate only, not a local professional's quote.
            </p>
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-3" aria-label="How professionals can join SaaraKaam">
          <div className="rounded-xl border border-border bg-card p-4">
            <UserPlus className="mb-2 text-primary" size={21} />
            <h2 className="font-semibold">Create a work profile</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Add your trade, experience, skills and a short introduction.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <MapPinned className="mb-2 text-primary" size={21} />
            <h2 className="font-semibold">Set your service area</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter your city and the localities where you are willing to work.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <Tags className="mb-2 text-primary" size={21} />
            <h2 className="font-semibold">Add indicative pricing</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Set your own starting price and explain the work you offer.
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <div className="flex items-center gap-2">
            <IndianRupee size={20} className="text-primary" />
            <h2 className="text-xl font-bold">Services and indicative starting prices</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            The amounts below are approximate category estimates for common {page.service.label.toLowerCase()} jobs.
            They are not confirmed local market rates or quotes from professionals in {page.location.displayName}.
            Actual prices can vary by scope, materials, travel and site conditions.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {jobSizes.map((item) => (
              <div key={item.label} className="rounded-xl border border-border p-3">
                <h3 className="font-semibold">{item.label}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{item.hint}</p>
                <p className="mt-2 text-sm font-semibold text-primary">
                  {item.visit
                    ? "Approximate price: inspection and quote needed"
                    : `Approx. ${formatINR(item.from)}–${formatINR(item.to)}`}
                </p>
              </div>
            ))}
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
          <h2 className="text-xl font-bold">Explore other service areas</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse SaaraKaam's local onboarding information for nearby areas.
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
