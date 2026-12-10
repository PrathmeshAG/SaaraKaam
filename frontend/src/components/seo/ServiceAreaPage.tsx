import type { SeoLandingPage } from "@/data/seoLocations";
export function ServiceAreaPage({ page }: { page: SeoLandingPage }) {
  const trade = page.service.label.toLowerCase();
  const city = page.location.displayName;
  const faqs = [
    { question: `How do I find a ${trade} in ${city}?`, answer: "Compare the worker profiles above, check skills, ratings and availability, then open a profile to review booking details and send a request." },
    { question: `What if no ${trade} is available in ${city}?`, answer: `The page will show “Abhi ${city} mein ${trade} ke worker available nahi hain”. Check again later as local professionals join and update their availability.` },
    { question: "Are listed prices final?", answer: "Starting prices are indicative. The final quote can depend on job size, materials, travel and site conditions. Confirm the amount with the professional before accepting." },
    { question: "How does booking work?", answer: "Choose a suitable profile, share the work details and preferred visit time, then follow the booking steps shown in SaaraKaam. Keep your visit code private until the worker arrives." },
  ];
  const description = `SaaraKaam helps people find and compare ${trade} workers in ${city}. Use the worker listings above to review local profiles, experience, skills, ratings and availability before choosing a professional. Each worker manages their own service area and schedule, so listings can change when someone joins, updates a profile or pauses bookings. Open a profile to understand the next booking steps and explain the work you need done. Starting prices are indicative rather than fixed quotes. Materials, job size, travel and site conditions can affect the final amount, so confirm the scope and price through the booking flow before work begins. You can compare available professionals and choose the profile that best matches your requirements. If no suitable worker is currently listed, check again later as the local network grows in ${city}. Customers can also use the available filters to narrow results by verification and current availability, then compare profiles before choosing. The worker list remains the primary place to start a service request.`;
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Service", name: `${page.service.label} services in ${city}`, serviceType: page.service.label, areaServed: { "@type": "City", name: city }, provider: { "@type": "Organization", name: "SaaraKaam", url: "https://saarakaam.in" }, description },
      { "@type": "FAQPage", mainEntity: faqs.map((faq) => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })) },
    ],
  };
  return (
    <section aria-label={`${page.service.label} information for ${city}`} className="mx-auto mt-8 w-full max-w-5xl border-t border-border pt-5">
      <h2 className="text-lg font-bold">{page.service.label} services in {city}</h2>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">{description}</p>
      <div className="mt-4 divide-y divide-border">
        <h3 className="pb-2 font-semibold">Frequently asked questions</h3>
        {faqs.map((faq) => <details key={faq.question} className="py-3"><summary className="cursor-pointer text-sm font-semibold">{faq.question}</summary><p className="mt-2 text-sm leading-6 text-muted-foreground">{faq.answer}</p></details>)}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />
    </section>
  );
}
