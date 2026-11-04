// Cards and sections rise into place as they scroll into view. Runs after each page change and
// again shortly after, so cards that load late (from the server) also animate. Skipped when the
// person asks their device to reduce motion.
const SELECTOR = [
  ".hm-trust > *",
  ".hm-choice",
  ".hm-step",
  "[class*='worker-card']",
  "[class*='job-card']",
  "[class*='activity-card']",
  "[class*='trade-card']",
  ".category-card",
  "[data-reveal]",
  ".admin-card",
  ".booking-card",
  ".stat-card",
  "main section > h2",
].join(",");

export function startReveal(root: ParentNode = document): () => void {
  if (typeof window === "undefined" || !("IntersectionObserver" in window)) return () => {};
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        (e.target as HTMLElement).classList.add("is-in");
        io.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -6% 0px", threshold: 0.05 },
  );
  const scan = () => {
    const fresh = Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter(
      (el) => !el.dataset["rv"],
    );
    fresh.forEach((el, i) => {
      el.dataset["rv"] = "1";
      el.style.setProperty("--rv-delay", `${(i % 6) * 55}ms`);
      el.classList.add("sk-reveal");
      io.observe(el);
    });
  };
  const timers = [0, 350, 1100, 2500].map((ms) => window.setTimeout(scan, ms));
  return () => {
    timers.forEach(window.clearTimeout);
    io.disconnect();
  };
}
