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
import { LocationPinPicker, type Pin } from "@/components/location-pin-picker";
import { useDemoState } from "@/lib/demo-state";
import { api, apiEnabled } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { isReachableNow } from "@/lib/schedule";
import { useNow } from "@/lib/use-now";
import { isValidBudget, type ArtKey } from "@/lib/sabkaam";
import { useCategories, type ServiceCategory } from "@/lib/use-categories";
import { getServiceUrl, readBrowseCity } from "@/lib/browse-location";
import { locate } from "@/lib/place";
import { DEFAULT_AREA, DEFAULT_CITY } from "@/lib/geo";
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
  serveabilityAtPoint,
  workerDistanceKm,
  sortWorkers,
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
  const toTrade = (category: ServiceCategory): Trade => ({ key: category.slug, label: category.name, hi: category.name, mr: category.name, art: "plumber", tone: "mint", unit: "per visit", from: tradeOf(category.pricingLike ?? category.slug)?.from ?? 0, blurb: category.subtitle ?? "", keywords: new RegExp(category.keywords.join("|") || category.name, "i"), problems: category.jobTypes?.length ? category.jobTypes : tradeOf(category.pricingLike ?? category.slug)?.problems ?? [] });
  const trade = tradeParam && isTradeKey(tradeParam) ? (tradeOf(tradeParam) ?? (categories.find((item) => item.slug === tradeParam) ? toTrade(categories.find((item) => item.slug === tradeParam)!) : undefined)) : undefined;
  const navigate = useNavigate();
  const t = useT();
  const lang = state.settings.language;
  const [query, setQuery] = useState(qParam ?? "");
  const [city, setCity] = useState(() => cityOverride?.trim() || (state.profile.city === DEFAULT_CITY ? "" : readBrowseCity(state.profile.city)));
  const [customerPin, setCustomerPin] = useState<Pin | null>(() =>
    typeof state.profile.lat === "number" && typeof state.profile.lng === "number"
      ? { lat: state.profile.lat, lng: state.profile.lng }
      : null,
  );
  const [customerArea, setCustomerArea] = useState(state.profile.locality === DEFAULT_AREA ? "" : (state.profile.locality ?? ""));
  // A selected browse city is enough to open the category hub. GPS/map is opt-in.
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [matchedWorkers, setMatchedWorkers] = useState<Worker[] | null>(null);
  const autoLocationAttempted = useRef(false);
  useEffect(() => {
    if (cityOverride?.trim() || city.trim() || autoLocationAttempted.current) return;
    autoLocationAttempted.current = true;
    let cancelled = false;
    void locate().then((point) => {
      if (cancelled) return;
      // Browser GPS is the source of this pin. Do not reverse-geocode it into saved area/city text.
      setCustomerPin(point);
      setLocationPickerOpen(false);
      setLocationError("");
    }).catch((error: unknown) => {
      if (cancelled) return;
      setLocationError(error instanceof Error ? error.message : "Allow location or search for a place.");
      setLocationPickerOpen(true);
    });
    return () => { cancelled = true; };
  }, [cityOverride, city]);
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
  const area = customerArea;
  const hasLocation = Boolean(city.trim() || customerPin);
  const [budgetText, setBudgetText] = useState("");
  const [sort, setSort] = useState<WorkerSort>("Best match");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [todayOnly, setTodayOnly] = useState(false);
  const [matchingWorkerCount, setMatchingWorkerCount] = useState(0);
  const nowMs = useNow(60000);
  const clock = nowMs > 0 ? new Date(nowMs) : null;

  const budgetOk = isValidBudget(budgetText);
  const budget = budgetOk && budgetText.trim() ? Number(budgetText.replace(/,/g, "")) : 0;
  const ctx = { city, area, budget, ...(customerPin ? { lat: customerPin.lat, lng: customerPin.lng } : {}) };

  const activeTrade = trade;
  useEffect(() => {
    document.body.classList.toggle("workers-hub-active", !activeTrade);
    return () => document.body.classList.remove("workers-hub-active");
  }, [activeTrade]);
  const isSeoRoute = Boolean(cityOverride?.trim());
  // Seed profiles are demo examples, not real availability for SEO landing pages.
  const cityWorkers = seoPage ? workers.filter((w) => w.source !== "seed") : (matchedWorkers ?? workers);
  const seoWorkerCount = isSeoRoute && activeTrade
    ? cityWorkers.filter((w) => w.accepting && w.trade === activeTrade.key && serveability(w, city, 0, area).ok).length
    : 0;

  useEffect(() => {
    if (!activeTrade || (!city && !customerPin)) {
      setMatchingWorkerCount(0);
      setMatchedWorkers(null);
      return;
    }
    const localCount = workers.filter(
      (w) => w.trade === activeTrade.key && (customerPin ? serveabilityAtPoint(w, customerPin, 0, city, area) : serveability(w, city, 0, area)).ok,
    ).length;
    if (!apiEnabled) {
      setMatchedWorkers(null);
      setMatchingWorkerCount(localCount);
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams({ trade: activeTrade.key });
    if (city) params.set("city", city);
    if (customerPin) {
      params.set("lat", String(customerPin.lat));
      params.set("lng", String(customerPin.lng));
    }
    setMatchingWorkerCount(0);
    void api<{ workers: Worker[]; matchingCount: number }>(`/workers?${params.toString()}`)
      .then((result) => {
        if (cancelled) return;
        setMatchedWorkers(result.workers);
        setMatchingWorkerCount(result.matchingCount);
      })
      .catch(() => {
        if (cancelled) return;
        setMatchedWorkers(null);
        setMatchingWorkerCount(localCount);
      });
    return () => { cancelled = true; };
  }, [activeTrade?.key, city, customerPin?.lat, customerPin?.lng, workers, area]);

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
          (!query.trim() || trade || matchesWorker(w, query)) &&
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
      verifiedOnly,
      todayOnly,
      nowMs,
    ],
  );
  const { here, travelling } = useMemo(() => {
    const here: Worker[] = [];
    const travelling: Worker[] = [];
    for (const w of base) {
      const s = customerPin ? serveabilityAtPoint(w, customerPin, 0, city, area) : serveability(w, city, budget, area);
      if (w.matchKind === "local" || (!w.matchKind && s.kind === "local")) here.push(w);
      else if (w.matchKind === "outstation" || s.ok) travelling.push(w);
    }
    return {
      here: sortWorkers(here, sort, ctx).sort((a, b) => (a.matchDistanceKm ?? workerDistanceKm(a, ctx) ?? Number.POSITIVE_INFINITY) - (b.matchDistanceKm ?? workerDistanceKm(b, ctx) ?? Number.POSITIVE_INFINITY)),
      travelling: sortWorkers(travelling, sort, ctx).sort((a, b) => (a.matchDistanceKm ?? workerDistanceKm(a, ctx) ?? Number.POSITIVE_INFINITY) - (b.matchDistanceKm ?? workerDistanceKm(b, ctx) ?? Number.POSITIVE_INFINITY)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, city, area, budget, sort]);

  const featured = useMemo(() => customerPin ? [] : here.filter((w) => isPremium(w)), [here, customerPin]);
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
      <PageFrame title="Choose your location" description="Use your current location or search for your village, town or area to find nearby workers.">
        <div className="rounded-xl border border-border bg-card p-4 grid gap-3">
          {locationError && <p className="form-error" role="alert">{locationError}</p>}
          <LocationPinPicker
            value={customerPin}
            city={city}
            showPinAddress={false}
            onPick={(point) => {
              setCustomerPin(point);
              setLocationPickerOpen(false);
              setLocationError("");
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs font-medium">City / town
              <Input aria-label="City or town" value={city} maxLength={40} disabled={Boolean(cityOverride?.trim())} onChange={(e) => setCity(e.target.value)} placeholder="Type your city or town" />
            </label>
            <label className="grid gap-1 text-xs font-medium">Area / locality
              <Input aria-label="Area or locality" value={customerArea} maxLength={60} onChange={(e) => setCustomerArea(e.target.value)} placeholder="Type your area" />
            </label>
          </div>
        </div>
      </PageFrame>
    );
  }

  const locationLine = (
    <>
      <p className="mb-3 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        Showing workers {customerPin ? "near" : "in"} <strong className="font-semibold text-foreground">{city || "your selected place"}</strong>
        {customerPin ? " · approximate distance" : ""}
        {" — "}
        <button type="button" className="font-semibold text-primary underline underline-offset-2" onClick={() => cityOverride?.trim() ? openHeaderLocationPicker() : setLocationPickerOpen((open) => !open)}>Change location</button>
      </p>
      {locationPickerOpen && !cityOverride?.trim() && (
        <div className="mb-4 grid gap-2 rounded-xl border border-border bg-card p-3">
          {locationError && <p className="form-error" role="alert">{locationError}</p>}
          <LocationPinPicker
            value={customerPin}
            city={city}
            showPinAddress={false}
            onPick={(point) => {
              setCustomerPin(point);
              setLocationPickerOpen(false);
              setLocationError("");
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs font-medium">City / town
              <Input aria-label="City or town" value={city} maxLength={40} disabled={Boolean(cityOverride?.trim())} onChange={(e) => setCity(e.target.value)} placeholder="Type your city or town" />
            </label>
            <label className="grid gap-1 text-xs font-medium">Area / locality
              <Input aria-label="Area or locality" value={customerArea} maxLength={60} onChange={(e) => setCustomerArea(e.target.value)} placeholder="Type your area" />
            </label>
          </div>
        </div>
      )}
    </>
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
        <ServiceCategoryHub categories={categories} workers={workers} query={query} onQueryChange={setQuery} onChoose={choose} />
        <DemoNotice live={null}>
          Worker profiles and reviews here are sample data. Real people join when you go live.
        </DemoNotice>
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
              <Button variant="outline" onClick={() => setLocationPickerOpen(true)}>
                Change location
              </Button>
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

const LEGACY_SEARCH_TERMS: Record<string, string[]> = {
  plumber: ["nal", "nal leak", "tap leak", "pipe leak", "plumbing", "paani leak", "water leak"],
  electrician: ["bijli", "electric", "wiring", "light", "fan repair", "switch", "socket"],
  carpenter: ["furniture", "bed", "door", "wood work", "lakdi"],
  painter: ["paint", "wall paint", "rang", "painting"],
  photographer: ["photo", "photography", "wedding photo", "videographer"],
  "ac-repair": ["ac", "air conditioner", "cooler", "fridge", "appliance repair"],
  cleaner: ["cleaning", "safai", "deep clean", "house cleaning"],
  mover: ["shifting", "packers", "movers", " सामान", "relocation"],
  tutor: ["teacher", "tuition", "classes", "padhai"],
  cook: ["cooking", "chef", "khana", "catering"],
  gardener: ["garden", "maali", "plants"],
  "event-helper": ["event", "decoration", "wedding help"],
};
const normalizeSearch = (value: string) => value.toLocaleLowerCase().trim().replace(/\s+/g, " ");
function rankCategory(category: ServiceCategory, query: string): number | null {
  const q = normalizeSearch(query);
  if (!q) return null;
  const name = normalizeSearch(category.name);
  const slug = normalizeSearch(category.slug.replace(/-/g, " "));
  const subtitle = normalizeSearch(category.subtitle ?? "");
  const group = normalizeSearch(category.group ?? "");
  const keywords = [...(category.keywords ?? []), ...(LEGACY_SEARCH_TERMS[category.slug] ?? [])].map(normalizeSearch);
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.split(/\s+/).some((word) => word.startsWith(q))) return 2;
  if (keywords.some((word) => word === q || word.startsWith(q) || q.startsWith(word))) return 3;
  if ([slug, subtitle, group, ...keywords].filter(Boolean).some((field) => field.includes(q) || q.includes(field))) return 4;
  if (name.includes(q)) return 4;
  return null;
}

function ServiceCategoryHub({ categories, workers, query, onQueryChange, onChoose }: {
  categories: ServiceCategory[];
  workers: Worker[];
  query: string;
  onQueryChange: (value: string) => void;
  onChoose: (slug: string | null) => void;
}) {
  const [activeGroup, setActiveGroup] = useState("All");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [railEdges, setRailEdges] = useState({ start: true, end: false });
  const hubRef = useRef<HTMLElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef({ pointerId: -1, startX: 0, scrollLeft: 0, active: false, moved: false });
  const groups = Array.from(new Set(categories.map((item) => item.group?.trim() || "Other services")));
  const popular = categories.filter((item) => item.popular).slice(0, 8);
  const results = useMemo(() => categories
    .map((category) => ({ category, rank: rankCategory(category, debouncedQuery) }))
    .filter((entry): entry is { category: ServiceCategory; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.category.order - b.category.order)
    .map((entry) => entry.category), [categories, debouncedQuery]);
  const searching = Boolean(debouncedQuery);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(normalizeSearch(query));
      setHighlightedIndex(-1);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [query]);


  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const updateEdges = () => setRailEdges({
      start: rail.scrollLeft <= 2,
      end: rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2,
    });
    updateEdges();
    rail.addEventListener("scroll", updateEdges, { passive: true });
    const observer = new ResizeObserver(updateEdges);
    observer.observe(rail);
    return () => {
      rail.removeEventListener("scroll", updateEdges);
      observer.disconnect();
    };
  }, [popular.length]);

  useEffect(() => {
    const nodes = groups.map((group) => document.getElementById(groupId(group))).filter(Boolean) as HTMLElement[];
    if (!nodes.length || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActiveGroup(visible[0].target.getAttribute("data-group") || "All");
    }, { rootMargin: "-150px 0px -65% 0px", threshold: 0 });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [groups.join("|"), searching]);

  const scrollRail = (direction: -1 | 1) => {
    const rail = railRef.current;
    if (!rail) return;
    const card = rail.querySelector<HTMLElement>(".workers-popular-card");
    const gap = Number.parseFloat(getComputedStyle(rail).columnGap || "14") || 14;
    rail.scrollBy({ left: direction * ((card?.getBoundingClientRect().width ?? 230) + gap), behavior: "smooth" });
  };
  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !railRef.current) return;
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, scrollLeft: railRef.current.scrollLeft, active: true, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId || !railRef.current) return;
    const distance = event.clientX - dragRef.current.startX;
    if (Math.abs(distance) > 5) dragRef.current.moved = true;
    if (dragRef.current.moved) railRef.current.scrollLeft = dragRef.current.scrollLeft - distance;
  };
  const stopDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.pointerId === event.pointerId) dragRef.current.active = false;
  };
  const stopClickAfterDrag = (event: React.MouseEvent<HTMLDivElement>) => {
    if (dragRef.current.moved) {
      event.preventDefault();
      event.stopPropagation();
      dragRef.current.moved = false;
    }
  };
  const jumpToGroup = (group: string) => {
    if (group === "All") {
      setActiveGroup("All");
      hubRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setActiveGroup(group);
    document.getElementById(groupId(group))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!searching && !normalizeSearch(query)) return;
    if (event.key === "ArrowDown" && results.length) {
      event.preventDefault();
      setHighlightedIndex((current) => current < 0 ? 0 : Math.min(current + 1, results.length - 1));
    } else if (event.key === "ArrowUp" && results.length) {
      event.preventDefault();
      setHighlightedIndex((current) => current < 0 ? results.length - 1 : Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (highlightedIndex >= 0 && results[highlightedIndex]) onChoose(results[highlightedIndex]!.slug);
      else if (results[0]) setHighlightedIndex(0);
    } else if (event.key === "Escape") {
      onQueryChange("");
      setHighlightedIndex(-1);
    }
  };
  const clearSearch = () => { onQueryChange(""); setDebouncedQuery(""); setHighlightedIndex(-1); };

  return (
    <section ref={hubRef} className="workers-hub-page mt-6" aria-label="Browse service categories">
      <form className="services-search-row workers-hub-search" role="search" onSubmit={(event) => event.preventDefault()}>
        <label className="search-field">
          <Search size={20} aria-hidden="true" />
          <Input
            aria-label="Search services"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search a service, e.g. nal leak, bijli, photographer…"
            autoComplete="off"
          />
          {query && <button type="button" className="workers-search-clear" aria-label="Clear search" onClick={clearSearch}>×</button>}
        </label>
      </form>
      {searching ? (
        <section className="workers-search-results" aria-live="polite" aria-label="Service search results">
          <h2>Results for ‘{debouncedQuery}’</h2>
          {results.length ? (
            <div className="workers-search-result-list">
              {results.map((item, index) => (
                <button key={item.slug} type="button" onClick={() => onChoose(item.slug)} className={"workers-search-result" + (highlightedIndex === index ? " is-highlighted" : "")}>
                  <CategoryArtwork category={item} variant="row" />
                  <span className="workers-search-result-copy"><strong>{item.name}</strong>{item.subtitle?.trim() && <small>{item.subtitle}</small>}</span>
                  <span aria-hidden="true" className="workers-search-result-arrow">›</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="workers-search-empty">
              <strong>Koi service nahi mili</strong>
              <p>Popular services try karein:</p>
              <div className="workers-search-chips">
                {popular.map((item) => <button key={item.slug} type="button" onClick={() => onChoose(item.slug)}>{item.name}</button>)}
              </div>
            </div>
          )}
        </section>
      ) : (
        <>
          {popular.length > 0 && <div className="workers-popular-section">
            <div className="workers-section-heading"><h2>Popular services</h2></div>
            <div className="workers-popular-wrap">
              <button type="button" className="workers-rail-arrow workers-rail-arrow-left" aria-label="Scroll popular services left" disabled={railEdges.start} onClick={() => scrollRail(-1)}><ChevronLeft size={18} /></button>
              <div
                ref={railRef}
                className="workers-popular-rail"
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={stopDrag}
                onPointerCancel={stopDrag}
                onClickCapture={stopClickAfterDrag}
              >
                {popular.map((item) => <button key={item.slug} type="button" onClick={() => onChoose(item.slug)} className="workers-popular-card">
                  <CategoryArtwork category={item} variant="popular" /><span className="workers-popular-shade" aria-hidden="true" />
                  <span className="workers-popular-copy"><strong>{item.name}</strong>{item.subtitle?.trim() && <small>{item.subtitle}</small>}</span>
                </button>)}
              </div>
              <button type="button" className="workers-rail-arrow workers-rail-arrow-right" aria-label="Scroll popular services right" disabled={railEdges.end} onClick={() => scrollRail(1)}><ChevronRight size={18} /></button>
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
                      <span className="workers-category-copy">
                        <strong>{item.name}</strong>
                        {count > 0 && <em>{count} available</em>}
                      </span>
                    </button>;
                  })}
                </div>
                {items.length > 8 && <button type="button" className="workers-show-all" onClick={() => setExpandedGroups((current) => ({ ...current, [group]: !expanded }))}>{expanded ? "Show less" : "Show all (" + items.length + ")"}</button>}
              </section>;
            })}
          </div>
        </>
      )}
    </section>
  );
}
