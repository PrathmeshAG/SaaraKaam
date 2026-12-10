import type { SeoLandingPage } from "@/data/seoLocations";

export function ServiceAreaPage({ page }: { page: SeoLandingPage }) {
  // Keep Cook & catering pages in Nagpur and Wardha free of the SEO copy, FAQ and matching schema.
  if (page.service.key === "cook" && ["nagpur", "wardha"].includes(page.location.slug)) return null;

  const trade = page.service.label.toLowerCase();
  const city = page.location.displayName;
  const description = `SaaraKaam par ${city} ke verified ${trade} workers dekhein, profiles compare karein aur seedha booking request bhejein. Dikhayi gayi prices indicative hain; final amount booking ke dauran confirm hota hai.`;
  const faqs = [
    {
      question: `${city} mein ${trade} kaise dhundein?`,
      answer: "Upar listed profiles dekhein, skills aur availability compare karein, phir suitable worker ki profile se booking request bhejein.",
    },
    {
      question: "Kya listed price final hoti hai?",
      answer: "Nahi. Listed price indicative hai; kaam ki details aur conditions ke hisaab se final amount booking mein confirm hota hai.",
    },
    {
      question: "Booking kaise hoti hai?",
      answer: "Worker profile choose karke kaam ki details aur preferred visit time share karein, phir app mein diye booking steps follow karein.",
    },
  ];
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Service",
        name: `${page.service.label} services in ${city}`,
        serviceType: page.service.label,
        areaServed: { "@type": "City", name: city },
        provider: { "@type": "Organization", name: "SaaraKaam", url: "https://saarakaam.in" },
        description,
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: { "@type": "Answer", text: faq.answer },
        })),
      },
    ],
  };

  return (
    <section aria-label={`${page.service.label} information for ${city}`} className="mx-auto mt-8 w-full max-w-5xl border-t border-border pt-5">
      <h2 className="text-lg font-bold">{page.service.label} services in {city}</h2>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">{description}</p>
      <div className="mt-4 divide-y divide-border">
        <h3 className="pb-2 font-semibold">Frequently asked questions</h3>
        {faqs.map((faq) => (
          <details key={faq.question} className="py-3">
            <summary className="cursor-pointer text-sm font-semibold">{faq.question}</summary>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{faq.answer}</p>
          </details>
        ))}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />
    </section>
  );
}
