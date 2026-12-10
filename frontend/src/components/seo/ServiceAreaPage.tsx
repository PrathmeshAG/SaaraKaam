import { Link } from "@tanstack/react-router";
import { ArrowRight, MapPin, IndianRupee, UserPlus, MapPinned, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { WorkersPage } from "@/components/pages/workers";
import { JOB_SIZES, TRADES } from "@/lib/workers";
import { areasOf } from "@/lib/geo";
import { formatINR } from "@/lib/sabkaam";
import { SEO_LOCATIONS, SEO_SERVICES, type SeoLandingPage } from "@/data/seoLocations";

const SITE_URL = "https://saarakaam.in";

const SERVICE_WORK: Record<string, string> = {
  plumber: "tap and pipe leaks, blocked drains, flush repairs, bathroom fittings, water tanks and motor connections",
  electrician: "switch and socket repairs, fan and light fitting, wiring faults, MCB issues, inverter connections and safety checks",
  carpenter: "door and window repairs, furniture assembly, bed and sofa fixes, wardrobes, shelves and made-to-measure woodwork",
  painter: "interior and exterior painting, wall preparation, putty, touch-ups, waterproofing and clean finishing for rooms and shops",
  "ac-repair": "AC servicing, cooling complaints, filter cleaning, installation support and diagnosis for common home appliances",
  cleaning: "full-home deep cleaning, kitchen and bathroom cleaning, floor care, sofa cleaning and move-in or move-out preparation",
};

function serviceWork(page: SeoLandingPage) {
  return SERVICE_WORK[page.service.key] ?? "routine home maintenance, repairs and improvement work";
}

function localities(page: SeoLandingPage) {
  const areas = areasOf(page.location.city);
  return page.location.city === "Wardha"
    ? [...new Set([...areas, "Sindhi Meghe"])]
    : areas;
}

function makeFaqs(page: SeoLandingPage) {
  const serviceName = page.service.label.toLowerCase();
  const city = page.location.displayName;
  const areas = localities(page);
  const areaText = areas.length ? areas.join(", ") : `neighbourhoods across ${city}`;
  const trade = TRADES.find((item) => item.key === page.service.tradeKey);

  return [
    {
      question: `What is the typical charge for ${serviceName} in ${city}?`,
      answer: `SaaraKaam's indicative starting price for this category is ${formatINR(trade?.from ?? 0)} ${trade?.unit ?? "per service"}. The final amount depends on the work, materials, travel and the professional's quote.`,
    },
    {
      question: `What work can a ${serviceName} handle in ${city}?`,
      answer: `Common requests include ${serviceWork(page)}. Share the job details with the professional so the scope and price can be confirmed before work begins.`,
    },
    {
      question: `Which areas of ${city} can I browse?`,
      answer: `Browse worker profiles serving ${areaText}. Coverage depends on each professional's listed city and travel preferences.`,
    },
    {
      question: `Are ${page.service.pluralLabel} available in ${city} right now?`,
      answer: `Availability can change. The worker list below shows profiles that currently match this service and city in SaaraKaam; check each profile and confirm availability before booking.`,
    },
  ];
}

function pageTitle(page: SeoLandingPage) {
  return `${page.service.label} in ${page.location.displayName} | Local ${page.service.pluralLabel} Near You - SaaraKaam`;
}

function metaDescription(page: SeoLandingPage) {
  const description = `Find ${page.service.label.toLowerCase()} services in ${page.location.displayName}, Maharashtra. Compare worker profiles, skills and prices on SaaraKaam, and check local availability before booking online.`;
  return description.length <= 160
    ? description
    : description.slice(0, 160).slice(0, description.slice(0, 160).lastIndexOf(" "));
}

function localSeoCopy(page: SeoLandingPage) {
  const city = page.location.displayName;
  const service = page.service.label.toLowerCase();
  const areas = localities(page);
  const areaText = areas.length
    ? areas.join(", ")
    : `residential and commercial neighbourhoods across ${city}`;
  const work = serviceWork(page);

  return [
    `Finding the right ${service} in ${city} starts with understanding the job and the area it needs to cover. Homes, apartment buildings, shops and small offices all have different maintenance needs. SaaraKaam brings local worker profiles together so people can compare the skills, experience, service details and starting prices listed for this category.`,
    `Common ${service} requests include ${work}. A small repair may need a visit and inspection, while larger work can require materials, more time or a separate estimate. Add clear details about the issue, preferred visit time and property type before confirming a booking. The professional should confirm the scope, availability and final price with you first.`,
    `The city coverage information includes areas such as ${areaText}. Each worker profile can have its own service radius, so a nearby professional may be able to travel while another may serve only selected localities. Check the city and service-area details on the profile rather than assuming every worker covers every neighbourhood.`,
    `Use the worker list below to review profiles matching ${service} work in ${city}. Compare relevant skills and profile information, then contact or book through the normal SaaraKaam flow when a suitable profile is available. Listings and availability can change as professionals update their profiles. Indicative category prices are starting estimates, not guaranteed quotes or a promise of immediate service.`,
  ].join(" ");
}

export function ServiceAreaPage({ page }: { page: SeoLandingPage }) {
  if (!page.isSupported) {
    const wardhaSlug = `${page.service.key}-in-wardha`;
    return (
      <PageFrame
        eyebrow={`SaaraKaam · ${page.location.displayName}`}
        title={`${page.location.displayName} mein SaaraKaam abhi available nahi hai`}
        description={`SaaraKaam is not available in ${page.location.displayName} yet. We are expanding to more cities.`}
        action={
          <Button asChild>
            <Link to="/$seoSlug" params={{ seoSlug: wardhaSlug }}>
              Wardha ki services dekho <ArrowRight size={16} />
            </Link>
          </Button>
        }
      >
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h2 className="text-xl font-bold">{page.location.displayName} mein SaaraKaam abhi available nahi hai</h2>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            Hum dheere-dheere naye shehron mein service shuru kar rahe hain. Filhaal {page.location.displayName} mein
            worker listings aur booking available nahi hain. SaaraKaam launch hone tak aap Wardha ki services dekh sakte hain.
          </p>
          <Button asChild className="mt-4">
            <Link to="/$seoSlug" params={{ seoSlug: wardhaSlug }}>
              Wardha ki services dekho <ArrowRight size={16} />
            </Link>
          </Button>
        </section>
      </PageFrame>
    );
  }
  const trade = TRADES.find((item) => item.key === page.service.tradeKey);
  const startingPrice = trade?.from ?? 0;
  const unit = trade?.unit ?? "per service";
  const jobSizes = JOB_SIZES[page.service.tradeKey] ?? [];
  const description = metaDescription(page);
  const faqs = makeFaqs(page);
  const nearbyLocations = SEO_LOCATIONS.filter((location) =>
    page.location.nearby.some((nearbySlug) => nearbySlug === location.slug),
  );
  const otherServices = SEO_SERVICES.filter((service) => service.key !== page.service.key);
  const areas = localities(page);
  const title = pageTitle(page);
  const canonical = `${SITE_URL}/${page.slug}`;
  const schema = [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      name: `${page.service.label} in ${page.location.displayName}`,
      serviceType: page.service.label,
      description,
      url: canonical,
      areaServed: {
        "@type": "City",
        name: page.location.city,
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
      eyebrow={`Local ${page.service.pluralLabel} · ${page.location.displayName}`}
      title={`${page.service.label} in ${page.location.displayName}`}
      description={description}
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
              <MapPin size={16} /> Local service coverage
            </p>
            <p className="text-sm leading-7 text-muted-foreground">{localSeoCopy(page)}</p>
            <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-sm font-medium text-foreground">
              Browse {page.service.pluralLabel} in {page.location.displayName}. Worker coverage and availability depend on each profile.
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

        <section aria-label={`${page.service.label} workers in ${page.location.displayName}`}>
          <h2 className="mb-3 text-xl font-bold">{page.service.label} workers in {page.location.displayName}</h2>
          <WorkersPage trade={page.service.tradeKey} cityOverride={page.location.city} embedded />
          <DemoNotice live={null}>
            Worker profiles and reviews shown in demo mode are sample data. Availability and real listings depend on the live service.
          </DemoNotice>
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
          <h2 className="text-xl font-bold">More services in {page.location.displayName}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse other local service categories for the same city.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {otherServices.map((service) => (
              <Link
                key={service.key}
                to="/$seoSlug"
                params={{ seoSlug: `${service.key}-in-${page.location.slug}` }}
                className="rounded-full border border-border px-3 py-2 text-sm font-medium transition hover:border-primary hover:text-primary"
              >
                {service.label} in {page.location.displayName}
              </Link>
            ))}
          </div>
          <h3 className="mt-5 font-semibold">Nearby service areas</h3>
          <div className="mt-3 flex flex-wrap gap-2">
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
          {areas.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              Areas listed in SaaraKaam city coverage: {areas.join(", ")}.
            </p>
          )}
        </section>
      </div>
    </PageFrame>
  );
}
