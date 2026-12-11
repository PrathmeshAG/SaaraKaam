import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Search, UserPlus, Zap } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Art } from "@/components/art";
import { DemoNotice, openHeaderLocationPicker, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WorkerCard } from "@/components/workers/worker-ui";
import { useDemoState } from "@/lib/demo-state";
import { api, apiEnabled } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { isReachableNow } from "@/lib/schedule";
import { useNow } from "@/lib/use-now";
import { isValidBudget } from "@/lib/sabkaam";
import { getServiceUrl, readBrowseCity } from "@/lib/browse-location";
import {
  SORTS,
  TRADES,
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
  const navigate = useNavigate();
  const t = useT();
  const lang = state.settings.language;
  const trade = tradeParam && isTradeKey(tradeParam) ? tradeOf(tradeParam) : undefined;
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

  const searchTrade = !trade ? tradeFromText(query) : undefined;
  const activeTrade = trade ?? searchTrade;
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
        <form className="services-search-row" role="search" onSubmit={(e) => { e.preventDefault(); if (searchTrade) { const url = getServiceUrl(searchTrade.key, city || "Wardha"); if (url) navigate({ to: "/$seoSlug", params: { seoSlug: url.slice(1) } }); } }}>
          <label className="search-field">
            <Search size={18} />
            <Input
              aria-label="Search workmen"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try “nal leak”, “bijli”, “wedding photographer”…"
            />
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
            <h2 className="mb-3 mt-6 text-lg font-semibold">What do you need?</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {TRADES.map((tr) => {
                const count = workers.filter(
                  (w) => w.accepting && w.trade === tr.key && serveability(w, city, 0, area).ok,
                ).length;
                return (
                  <button
                    key={tr.key}
                    type="button"
                    onClick={() => choose(tr.key)}
                    data-reveal
                    className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className={`service-card-art ${tr.tone} !h-24`}>
                      <Art name={tr.art} />
                    </span>
                    <span className="p-3">
                      <strong className="block text-sm">{tradeName(tr, lang)}</strong>
                      <small className="text-xs text-muted-foreground">
                        {tr.blurb} · {count} in reach
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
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
