import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Filter, MapPin, Search, UserPlus, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import { Art } from "@/components/art";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WorkerCard } from "@/components/workers/worker-ui";
import { useDemoState } from "@/lib/demo-state";
import { useT } from "@/lib/i18n";
import { isReachableNow } from "@/lib/schedule";
import { useNow } from "@/lib/use-now";
import { areasOf } from "@/lib/geo";
import { isValidBudget } from "@/lib/sabkaam";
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
  servesArea,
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
}: {
  trade?: string | undefined;
  q?: string | undefined;
}) {
  const { state, workers } = useDemoState();
  const navigate = useNavigate();
  const t = useT();
  const lang = state.settings.language;
  const trade = tradeParam && isTradeKey(tradeParam) ? tradeOf(tradeParam) : undefined;
  const [query, setQuery] = useState(qParam ?? "");
  const [city, setCity] = useState(state.profile.city);
  const cityHasWorkers = workers.some((w) => w.city.toLowerCase() === city.trim().toLowerCase());
  const [area, setArea] = useState(state.profile.locality);
  const [budgetText, setBudgetText] = useState("");
  const [sort, setSort] = useState<WorkerSort>("Best match");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [todayOnly, setTodayOnly] = useState(false);
  const [areaOnly, setAreaOnly] = useState(false);
  const nowMs = useNow(60000);
  const clock = nowMs > 0 ? new Date(nowMs) : null;
  const [showFar, setShowFar] = useState(false);

  const budgetOk = isValidBudget(budgetText);
  const budget = budgetOk && budgetText.trim() ? Number(budgetText.replace(/,/g, "")) : 0;
  const mine = city === state.profile.city ? state.profile : null;
  const ctx = { city, area, budget, lat: mine?.lat, lng: mine?.lng };

  const searchTrade = !trade ? tradeFromText(query) : undefined;
  const activeTrade = trade ?? searchTrade;

  const base = useMemo(
    () =>
      workers.filter(
        (w) =>
          w.accepting &&
          (!activeTrade || w.trade === activeTrade.key) &&
          (!query.trim() || trade || matchesWorker(w, query) || searchTrade?.key === w.trade) &&
          (!verifiedOnly || w.verified) &&
          (!todayOnly ||
            (w.availableToday && w.accepting && (!clock || isReachableNow(w, clock)))) &&
          (!areaOnly || servesArea(w, area) || w.serviceAreas.length === 0),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      workers,
      activeTrade,
      query,
      trade,
      searchTrade,
      verifiedOnly,
      todayOnly,
      areaOnly,
      area,
      nowMs,
    ],
  );
  const { here, travelling, far } = useMemo(() => {
    const here: Worker[] = [];
    const travelling: Worker[] = [];
    const far: Worker[] = [];
    for (const w of base) {
      const s = serveability(w, city, budget, area);
      if (s.kind === "local") here.push(w);
      else if (s.ok) travelling.push(w);
      else far.push(w);
    }
    return {
      here: sortWorkers(here, sort, ctx),
      travelling: sortWorkers(travelling, sort, ctx),
      far: sortWorkers(far, sort, ctx),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, city, area, budget, sort]);

  const featured = useMemo(() => here.filter((w) => isPremium(w)), [here]);
  const choose = (key: string | null) =>
    navigate({ to: "/workers", search: key ? { trade: key } : {} });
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
        <form className="services-search-row" role="search" onSubmit={(e) => e.preventDefault()}>
          <label className="search-field">
            <Search size={18} />
            <Input
              aria-label="Search workmen"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try “nal leak”, “bijli”, “wedding photographer”…"
            />
          </label>
          <label className="select-control">
            <MapPin size={16} />
            <input
              aria-label="Your city"
              value={city}
              onChange={(e) => (setCity(e.target.value), setArea(areasOf(e.target.value)[0] ?? ""))}
              list="sk-city-list"
              autoComplete="off"
            />
          </label>
        </form>
        {query.trim() && !searchTrade ? (
          base.length ? (
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {sortWorkers(base, "Best match", ctx).map((w) => (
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
  const areas = areasOf(city);
  const total = here.length + travelling.length;
  return (
    <PageFrame
      eyebrow={t("Book a workman")}
      title={`${tradeName(activeTrade, lang)} near you`}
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
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-3">
        <label className="grid gap-1 text-xs font-medium">
          City
          <input
            className="full-select !mt-0"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setArea(areasOf(e.target.value)[0] ?? "");
            }}
            list="sk-city-list"
            autoComplete="off"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          Area
          <select
            className="full-select !mt-0"
            value={area}
            onChange={(e) => setArea(e.target.value)}
          >
            {areas.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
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
          <label className="check-row">
            <input
              type="checkbox"
              checked={areaOnly}
              onChange={(e) => setAreaOnly(e.target.checked)}
            />{" "}
            Comes to {area}
          </label>
        </div>
      </div>
      {!budgetOk && <p className="form-error">Enter the job size as a number, like 15000.</p>}

      {total === 0 && (
        <EmptyState
          title={
            cityHasWorkers
              ? "Currently no worker is available at this time."
              : "No workmen listed in this city yet. Workers can join from anywhere in India."
          }
          text={
            cityHasWorkers
              ? `No ${activeTrade.label.toLowerCase()} can come to ${city} right now. Try another area or time.`
              : "We have no workers in your city yet. We will open here soon."
          }
          action={
            <div className="empty-actions">
              <Button
                variant="outline"
                onClick={() => (
                  setVerifiedOnly(false),
                  setTodayOnly(false),
                  setAreaOnly(false)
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
            Featured <span className="plan-badge is-ustaad">★ Ustaad</span>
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
      {far.length > 0 && (
        <div className="mt-6">
          <button
            type="button"
            className="text-link text-sm"
            onClick={() => setShowFar((v) => !v)}
            aria-expanded={showFar}
          >
            <Filter size={13} /> {showFar ? "Hide" : "Show"} {far.length} who will not come to{" "}
            {city}
          </button>
          {showFar && (
            <div className="mt-3 grid gap-3 opacity-80 md:grid-cols-2">
              {far.map((w) => (
                <WorkerCard key={w.id} worker={w} ctx={ctx} />
              ))}
            </div>
          )}
        </div>
      )}
    </PageFrame>
  );
}
