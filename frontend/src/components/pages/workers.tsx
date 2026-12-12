import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Search, UserPlus, Zap } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Art } from "@/components/art";
import { DemoNotice, openHeaderLocationPicker, PageFrame } from "@/components/sabkaam-shell";
import "./workers-hub.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WorkerCard } from "@/components/workers/worker-ui";
import { useDemoState } from "@/lib/demo-state";
import { api, apiEnabled } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { isReachableNow } from "@/lib/schedule";
import { useNow } from "@/lib/use-now";
import { isValidBudget, type ArtKey } from "@/lib/sabkaam";
import { useCategories, type ServiceCategory } from "@/lib/use-categories";
import { getServiceUrl, readBrowseCity } from "@/lib/browse-location";
import {
  SORTS,
  type Trade,
  type Worker,
  type WorkerSort,
  adjustedRating,
  highlights,
  isPremium,
  isTradeKey,
  matchScore,
  matchesWorker,
  pickForMe,
  serveability,
  sortWorkers,
  tradeFromText,
  tradeOf,
} from "@/lib/workers";
import { EmptyState } from "./shared";

const tradeName = (t: Trade, lang: string) =>
  lang === "हिन्दी" ? t.hi : lang === "मराठी" ? t.mr : t.label;

export function WorkersPage({
  trade: tradeParam,
  q: qParam,
  cityOverride,
  seoPage = false,
  seoContent,
}: {
  trade?: string | undefined;
  q?: string | undefined;
  cityOverride?: string | undefined;
  seoPage?: boolean;
  seoContent?: ReactNode;
}) {
  const { state, workers } = useDemoState();
  const { categories } = useCategories();
  const toTrade = (category: ServiceCategory): Trade => ({ key: category.slug, label: category.name, hi: category.name, mr: category.name, art: "plumber", tone: "mint", unit: "per visit", from: tradeOf(category.pricingLike ?? category.slug)?.from ?? 0, blurb: category.subtitle ?? "", keywords: new RegExp(category.keywords.join("|") || category.name, "i"), problems: [] });
  const trade = tradeParam && isTradeKey(tradeParam) ? (tradeOf(tradeParam) ?? (categories.find((item) => item.slug === tradeParam) ? toTrade(categories.find((item) => item.slug === tradeParam)!) : undefined)) : undefined;
  const navigate = useNavigate();
  const t = useT();
  const lang = state.settings.language;
  const [query, setQuery] = useState(qParam ?? "");
  const [city, setCity] = useState(() => cityOverride?.trim() || readBrowseCity(state.profile.city));
  useEffect(() => {
    if (cityOverride?.trim()) setCity(cityOverride.trim());
    const sync = () => {
      const selectedCity = readBrowseCity(state.profile.city);
      if (cityOverride?.trim()) {
        if (selectedCity && selectedCity !== cityOverride.trim() && tradeParam) {
          const url = getServiceUrl(tradeParam, selectedCity);
          if (url) navigate({ to: "/$seoSlug", params: { seoSlug: url.slice(1) } });
        }
        return;
      }
      setCity(selectedCity);
    };
    window.addEventListener("saarakaam:browse-city-change", sync);
    return () => window.removeEventListener("saarakaam:browse-city-change", sync);
  }, [state.profile.city, cityOverride, tradeParam, navigate]);
  const area = "";
  const hasLocation = Boolean(city.trim());
  const [budgetText, setBudgetText] = useState("");
  const [sort, setSort] = useState<WorkerSort>("Best match");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [todayOnly, setTodayOnly] = useState(false);
  const [matchingWorkerCount, setMatchingWorkerCount] = useState(0);
  const nowMs = useNow(60000);
  const clock = nowMs > 0 ? new Date(nowMs) : null;

  const budgetOk = isValidBudget(budgetText);
  const budget = budgetOk && budgetText.trim() ? Number(budgetText.replace(/,/g, "")) : 0;
  const ctx = { city, area, budget };

  const searchTrade = !trade && query.trim() ? (categories.find((item) => [item.name, item.slug, ...item.keywords].some((term) => term.toLowerCase().includes(query.trim().toLowerCase()) || query.trim().toLowerCase().includes(term.toLowerCase()))) ? toTrade(categories.find((item) => [item.name, item.slug, ...item.keywords].some((term) => term.toLowerCase().includes(query.trim().toLowerCase()) || query.trim().toLowerCase().includes(term.toLowerCase())))!) : tradeFromText(query)) : undefined;
  const activeTrade = trade ?? searchTrade;
  useEffect(() => {
    document.body.classList.toggle("workers-hub-active", !activeTrade);
    return () => document.body.classList.remove("workers-hub-active");
  }, [activeTrade]);
  const isSeoRoute = Boolean(cityOverride?.trim());
  // Seed profiles are demo examples, not real availability for SEO landing pages.
  const cityWorkers = seoPage ? workers.filter((w) => w.source !== "seed") : workers;
  const seoWorkerCount = isSeoRoute && activeTrade
    ? cityWorkers.filter((w) => w.accepting && w.trade === activeTrade.key && serveability(w, city, 0, area).ok).length
    : 0;

  useEffect(() => {
    if (!activeTrade || !city) {
      setMatchingWorkerCount(0);
      return;
    }
    const localCount = cityWorkers.filter(
      (w) => w.trade === activeTrade.key && serveability(w, city, 0, area).ok,
    ).length;
    if (!apiEnabled) {
      setMatchingWorkerCount(localCount);
      return;
    }
    let cancelled = false;
    setMatchingWorkerCount(0);
    void api<{ matchingCount: number }>(
      `/workers?city=${encodeURIComponent(city)}&trade=${encodeURIComponent(activeTrade.key)}`,
    ).then((result) => {
      if (!cancelled) setMatchingWorkerCount(result.matchingCount);
    }).catch(() => {
      if (!cancelled) setMatchingWorkerCount(localCount);
    });
    return () => { cancelled = true; };
  }, [activeTrade?.key, city, workers, seoPage]);

  useEffect(() => {
    if (!isSeoRoute) return;
    const hasWorkers = seoWorkerCount > 0;
    const robots = document.querySelector('meta[name="robots"]');
    robots?.setAttribute("content", hasWorkers ? "index, follow, max-image-preview:large" : "noindex, follow");
  }, [isSeoRoute, seoWorkerCount]);

  const base = useMemo(
    () =>
      cityWorkers.filter(
        (w) =>
          w.accepting &&
          (!activeTrade || w.trade === activeTrade.key) &&
          (!query.trim() || trade || matchesWorker(w, query) || searchTrade?.key === w.trade) &&
          (!verifiedOnly || w.verified) &&
          (!todayOnly ||
            (w.availableToday && w.accepting && (!clock || isReachableNow(w, clock)))),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      cityWorkers,
      activeTrade,
      query,
      trade,
      searchTrade,
      verifiedOnly,
      todayOnly,
      nowMs,
    ],
  );
  const { here, travelling } = useMemo(() => {
    const here: Worker[] = [];
    const travelling: Worker[] = [];
    for (const w of base) {
      const s = serveability(w, city, budget, area);
      if (s.kind === "local") here.push(w);
      else if (s.ok) travelling.push(w);
    }
    return {
      here: sortWorkers(here, sort, ctx),
      travelling: sortWorkers(travelling, sort, ctx),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, city, area, budget, sort]);

  const featured = useMemo(() => here.filter((w) => isPremium(w)), [here]);
  const choose = (key: string | null) => {
    if (key) {
      const url = getServiceUrl(key, city || "Wardha");
      if (url) navigate({ to: "/$seoSlug", params: { seoSlug: url.slice(1) } });
      else navigate({ to: "/workers", search: { trade: key } });
      return;
    }
    navigate({ to: "/workers", search: {} });
  };
  // Same rule the server uses for urgent requests: Live and accepting, and either takes urgent jobs or is Free Today.
  const urgentCandidates = [...here, ...travelling].filter(
    (w) =>
      w.accepting &&
      (w.acceptsUrgent || w.availableToday) &&
      (w.availableToday || Boolean(clock && isReachableNow(w, clock))),
  );
  const startUrgentBooking = () => {
    // The worker is only the booking form's starting point: the server asks everyone who can take it (Ustaad first, then
    // experienced, then new) and says "no one" itself if nobody can.
    const worker = urgentCandidates[0] ?? here[0] ?? travelling[0];
    if (!worker) {
      toast.error("No one is available right now.");
      return;
    }
    navigate({ to: "/workers/$workerId", params: { workerId: worker.id }, search: { urgent: true } });
  };

  if (!hasLocation) {
    return (
      <PageFrame title="Pehle apni location chunein" description="Workers dekhne ke liye header se browse city choose karein.">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Browse city set nahi hai. Header picker se supported city choose karein.</p>
          <Button size="lg" className="mt-3" onClick={openHeaderLocationPicker}>Choose location</Button>
        </div>
      </PageFrame>
    );
  }

  const locationLine = (
    <p className="mb-3 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      Showing workers in <strong className="font-semibold text-foreground">{city}</strong>
      {" — "}
      <button type="button" className="font-semibold text-primary underline underline-offset-2" onClick={openHeaderLocationPicker}>Change</button>
    </p>
  );

  // ----- Category hub -----
  if (!activeTrade)
    return (
      <PageFrame
        eyebrow="Local people, good work"
        title={t("Book a workman")}
        description="Plumber, electrician, carpenter, painter, photographer and more. See profiles, ratings and prices, then book."
        action={
          <Button asChild variant="outline">
            <Link to="/worker/setup">
              <UserPlus size={15} /> {t("Become a workman")}
            </Link>
          </Button>
        }
      >
        {locationLine}
        <form className="services-search-row workers-hub-search" role="search" onSubmit={(e) => { e.preventDefault(); if (searchTrade) { const url = getServiceUrl(searchTrade.key, city || "Wardha"); if (url) navigate({ to: "/$seoSlug", params: { seoSlug: url.slice(1) } }); } }}>
          <label className="search-field">
            <Search size={20} aria-hidden="true" />
            <Input aria-label="Search services" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a service, e.g. nal leak, electrician, photographer…" />
          </label>
        </form>
        {query.trim() && !searchTrade ? (
          base.some((w) => serveability(w, city, budget, area).ok) ? (
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {sortWorkers(base.filter((w) => serveability(w, city, budget, area).ok), "Best match", ctx).map((w) => (
                <WorkerCard key={w.id} worker={w} ctx={ctx} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No workman matches that."
              text="Try the category tiles below."
              action={<Button onClick={() => setQuery("")}>Clear search</Button>}
            />
          )
        ) : (
          <>
            <ServiceCategoryHub categories={categories} workers={workers} onChoose={choose} />

            <DemoNotice live={null}>
              Worker profiles and reviews here are sample data. Real people join when you go live.
            </DemoNotice>
          </>
        )}
      </PageFrame>
    );

  // ----- Results for one trade -----
  const total = here.length + travelling.length;
  return (
    <PageFrame
      eyebrow={t("Book a workman")}
      title={isSeoRoute ? `${activeTrade.label} in ${city}` : `${tradeName(activeTrade, lang)} near you`}
      description={`${activeTrade.blurb}. Compare ratings and prices, or let us pick a good one for you.`}
      action={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => choose(null)}>
            All categories
          </Button>
          <Button onClick={startUrgentBooking}>
            <Zap size={15} /> Urgent Booking
          </Button>
        </div>
      }
    >
      {locationLine}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-3">
        <label className="grid gap-1 text-xs font-medium">
          Job size (₹, optional)
          <Input
            inputMode="numeric"
            placeholder="e.g. 15000"
            value={budgetText}
            onChange={(e) => setBudgetText(e.target.value.slice(0, 9))}
            aria-invalid={!budgetOk}
            className="w-36"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          Sort by
          <select
            className="full-select !mt-0"
            value={sort}
            onChange={(e) => setSort(e.target.value as WorkerSort)}
          >
            {SORTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-3 pb-1.5 text-sm">
          <label className="check-row">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
            />{" "}
            Verified only
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={todayOnly}
              onChange={(e) => setTodayOnly(e.target.checked)}
            />{" "}
            Available now
          </label>
        </div>
      </div>
      {!budgetOk && <p className="form-error">Enter the job size as a number, like 15000.</p>}

      {total === 0 && (
        <EmptyState
          title={matchingWorkerCount > 0
            ? `${city} mein ${activeTrade.label.toLowerCase()} workers hain, lekin abhi unavailable hain`
            : `${city} mein abhi koi ${activeTrade.label.toLowerCase()} worker nahi hai`}
          text={matchingWorkerCount > 0
            ? "Workers registered hain, lekin abhi bookings accept nahi kar rahe ya approval/booking eligibility pending hai. Baad mein dobara check karein."
            : `Abhi ${city} mein koi ${activeTrade.label.toLowerCase()} worker listed nahi hai. Naye workers judne par yahan dikh jayenge.`}
          action={
            <div className="empty-actions">
              <Button
                variant="outline"
                onClick={() => (
                  setVerifiedOnly(false),
                  setTodayOnly(false)
                )}
              >
                Clear filters
              </Button>
            </div>
          }
        />
      )}

      {featured.length > 0 && (
        <section aria-label="Featured workmen">
          <h2 className="mb-2 mt-5 flex items-center gap-2 text-base font-semibold">
            Featured <span className="plan-badge is-ustaad">★ Premium</span>
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {featured.map((w) => (
              <WorkerCard key={w.id} worker={w} ctx={ctx} />
            ))}
          </div>
        </section>
      )}
      {here.length > 0 && (
        <section aria-label={`In ${city}`}>
          <h2 className="mb-2 mt-5 flex items-center gap-2 text-base font-semibold">
            In {city}{" "}
            <span className="text-sm font-normal text-muted-foreground">({here.length})</span>
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {here
              .filter((w) => !featured.includes(w))
              .map((w) => (
                <WorkerCard key={w.id} worker={w} ctx={ctx} />
              ))}
          </div>
          {sort === "Best match" && (
            <p className="mt-2 text-xs text-muted-foreground">
              Best match puts well-rated workmen first and mixes in new workers, so everyone gets a
              fair turn.
            </p>
          )}
        </section>
      )}
      {travelling.length > 0 && (
        <section aria-label={`Can travel to ${city}`}>
          <h2 className="mb-1 mt-6 text-base font-semibold">
            From other cities, will travel to {city}{" "}
            <span className="text-sm font-normal text-muted-foreground">({travelling.length})</span>
          </h2>
          <p className="mb-2 text-xs text-muted-foreground">
            They come for bigger jobs only. Enter your job size above to see who can take it.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {travelling.map((w) => (
              <WorkerCard key={w.id} worker={w} ctx={ctx} />
            ))}
          </div>
        </section>
      )}
      {seoContent}
    </PageFrame>
  );
}


const LEGACY_CATEGORY_ART: Record<string, ArtKey> = {
  plumber: "plumber", electrician: "electrician", carpenter: "carpenter", painter: "painter",
  photographer: "photo", "ac-repair": "ac", cleaner: "cleaning", mover: "moving",
  tutor: "tutor", cook: "kitchen", gardener: "garden", "event-helper": "event",
};
const GROUP_ART: Record<string, ArtKey> = {
  "home services": "plumber", "events & creative": "photo", "learning & care": "tutor",
  "food & catering": "kitchen", "outdoor & garden": "garden", "moving & logistics": "moving",
  "beauty & wellness": "event",
};
const GROUP_TINT: Record<string, string> = {
  "home services": "mint", "events & creative": "lavender", "learning & care": "sky",
  "food & catering": "peach", "outdoor & garden": "leaf", "moving & logistics": "blue",
  "beauty & wellness": "rose",
};
const groupId = (group: string) => "workers-group-" + group.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function CategoryArtwork({ category, variant }: { category: ServiceCategory; variant: "popular" | "row" }) {
  const groupKey = (category.group || "Other services").trim().toLowerCase();
  const art = LEGACY_CATEGORY_ART[category.slug] ?? GROUP_ART[groupKey] ?? "event";
  const tint = GROUP_TINT[groupKey] ?? "neutral";
  if (category.imageUrl) return <img src={category.imageUrl} alt="" loading="lazy" decoding="async" className={variant === "popular" ? "workers-popular-image" : "workers-row-image"} />;
  return <span className={"workers-category-art workers-category-art-" + variant + " tint-" + tint} aria-hidden="true"><Art name={art} className="workers-category-art-svg" /></span>;
}

function ServiceCategoryHub({ categories, workers, onChoose }: { categories: ServiceCategory[]; workers: Worker[]; onChoose: (slug: string | null) => void }) {
  const [activeGroup, setActiveGroup] = useState("All");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const hubRef = useRef<HTMLElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef({ startX: 0, scrollLeft: 0, active: false, moved: false });
  const groups = Array.from(new Set(categories.map((item) => item.group?.trim() || "Other services")));
  const popular = categories.filter((item) => item.popular).slice(0, 8);

  useEffect(() => {
    const nodes = groups.map((group) => document.getElementById(groupId(group))).filter(Boolean) as HTMLElement[];
    if (!nodes.length || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActiveGroup(visible[0].target.getAttribute("data-group") || "All");
    }, { rootMargin: "-150px 0px -65% 0px", threshold: 0 });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [groups.join("|")]);

  const scrollRail = (direction: -1 | 1) => railRef.current?.scrollBy({ left: direction * 246, behavior: "smooth" });
  const startDrag = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !railRef.current) return;
    dragRef.current = { startX: event.clientX, scrollLeft: railRef.current.scrollLeft, active: true, moved: false };
  };
  const moveDrag = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !railRef.current) return;
    const distance = event.clientX - dragRef.current.startX;
    if (Math.abs(distance) > 5) dragRef.current.moved = true;
    if (dragRef.current.moved) railRef.current.scrollLeft = dragRef.current.scrollLeft - distance;
  };
  const stopDrag = () => { dragRef.current.active = false; };
  const stopClickAfterDrag = (event: React.MouseEvent<HTMLDivElement>) => {
    if (dragRef.current.moved) { event.preventDefault(); event.stopPropagation(); dragRef.current.moved = false; }
  };
  const jumpToGroup = (group: string) => {
    if (group === "All") { setActiveGroup("All"); hubRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    setActiveGroup(group);
    document.getElementById(groupId(group))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section ref={hubRef} className="workers-hub-page mt-6" aria-label="Browse service categories">
      {popular.length > 0 && <div className="workers-popular-section">
        <div className="workers-section-heading"><h2>Popular services</h2></div>
        <div className="workers-popular-wrap">
          <button type="button" className="workers-rail-arrow workers-rail-arrow-left" aria-label="Scroll popular services left" onClick={() => scrollRail(-1)}><ChevronLeft size={18} /></button>
          <div ref={railRef} className="workers-popular-rail" onMouseDown={startDrag} onMouseMove={moveDrag} onMouseUp={stopDrag} onMouseLeave={stopDrag} onClickCapture={stopClickAfterDrag}>
            {popular.map((item) => <button key={item.slug} type="button" onClick={() => onChoose(item.slug)} className="workers-popular-card">
              <CategoryArtwork category={item} variant="popular" /><span className="workers-popular-shade" aria-hidden="true" />
              <span className="workers-popular-copy"><strong>{item.name}</strong>{item.subtitle?.trim() && <small>{item.subtitle}</small>}</span>
            </button>)}
          </div>
          <button type="button" className="workers-rail-arrow workers-rail-arrow-right" aria-label="Scroll popular services right" onClick={() => scrollRail(1)}><ChevronRight size={18} /></button>
        </div>
      </div>}
      <nav className="workers-group-pills" aria-label="Service groups">
        <button type="button" onClick={() => jumpToGroup("All")} className={"workers-group-pill" + (activeGroup === "All" ? " is-active" : "")}>All</button>
        {groups.map((group) => <button key={group} type="button" onClick={() => jumpToGroup(group)} className={"workers-group-pill" + (activeGroup === group ? " is-active" : "")}>{group}</button>)}
      </nav>
      <div className="workers-groups-list">
        {groups.map((group) => {
          const items = categories.filter((item) => (item.group?.trim() || "Other services") === group);
          const expanded = Boolean(expandedGroups[group]);
          const shown = expanded ? items : items.slice(0, 8);
          return <section key={group} id={groupId(group)} data-group={group} className="workers-group-section" aria-labelledby={groupId(group) + "-title"}>
            <div className="workers-group-heading"><h2 id={groupId(group) + "-title"}>{group}</h2><span>{items.length} {items.length === 1 ? "service" : "services"}</span></div>
            <div className="workers-category-grid">
              {shown.map((item) => {
                const count = workers.filter((worker) => worker.accepting && worker.trade === item.slug).length;
                return <button key={item.slug} type="button" onClick={() => onChoose(item.slug)} className="workers-category-row">
                  <CategoryArtwork category={item} variant="row" />
                  <span className="workers-category-copy"><strong>{item.name}</strong>{item.subtitle?.trim() && <small>{item.subtitle}</small>}{count > 0 && <em>{count} available</em>}</span>
                </button>;
              })}
            </div>
            {items.length > 8 && <button type="button" className="workers-show-all" onClick={() => setExpandedGroups((current) => ({ ...current, [group]: !expanded }))}>{expanded ? "Show less" : "Show all (" + items.length + ")"}</button>}
          </section>;
        })}
      </div>
    </section>
  );
}
