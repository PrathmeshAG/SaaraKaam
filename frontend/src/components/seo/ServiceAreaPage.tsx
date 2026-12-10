import type { SeoLandingPage } from "@/data/seoLocations";

export function ServiceAreaPage({ page }: { page: SeoLandingPage }) {
  const service = page.service.label.toLowerCase();
  const city = page.location.displayName;
  const faqs = [
    {
      question: `How can I book a ${service} in ${city}?`,
      answer: `Choose a worker shown above, review their skills, ratings, starting price and availability, then open the profile to select your job details and preferred visit time. The worker confirms the final scope and charges before work begins.`,
    },
    {
      question: `What if no ${service} worker is available in ${city}?`,
      answer: `The page will show “Abhi ${city} mein ${service} ke worker available nahi hain”. Check again later as local professionals join and update their availability.`,
    },
    {
      question: `Are the prices shown final?`,
      answer: `No. Starting prices are indicative. The final amount can depend on the job size, materials, travel and site conditions. Confirm the quote with the professional before accepting a booking.`,
    },
  ];
  const description = `Compare ${service} worker profiles, skills and availability in ${city} on SaaraKaam. Check local listings and booking details.`;
  const schema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };

  return (
    <section
      aria-label={`${page.service.label} information for ${city}`}
      className="mx-auto mt-8 w-full max-w-5xl rounded-2xl border border-border bg-card p-4 sm:p-6"
    >
      <h2 className="text-lg font-bold">
        About {page.service.label} services in {city}
      </h2>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">
        SaaraKaam helps customers discover local professionals for everyday home repairs and services.
        Use the worker listings above to compare profiles, experience, skills, ratings and indicative
        starting prices. Each professional sets their own service area and availability, so check the
        profile details before choosing someone for your job.
      </p>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">
        Select a suitable profile to review the booking options and share what needs to be done.
        Visit charges, materials and the final job amount can vary with the work involved. Confirm
        the details with the professional before proceeding. Listings may change as workers join,
        update their service areas or pause bookings.
      </p>
      <div className="mt-4 divide-y divide-border">
        <h3 className="pb-2 font-semibold">Frequently asked questions</h3>
        {faqs.map((faq) => (
          <details key={faq.question} className="py-3">
            <summary className="cursor-pointer text-sm font-semibold">{faq.question}</summary>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{faq.answer}</p>
          </details>
        ))}
      </div>
      <p className="sr-only">{description}</p>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }}
      />
    </section>
  );
}
