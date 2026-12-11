import { api, apiEnabled } from "@/lib/api";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, BriefcaseBusiness, Search, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Art } from "@/components/art";
import { PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDemoState } from "@/lib/demo-state";
import { type ArtKey, matchesQuery } from "@/lib/sabkaam";
import { TRADES } from "@/lib/workers";
import { getServiceUrl, readBrowseCity } from "@/lib/browse-location";
import { categoryCounts, enabledCategoryNames } from "@/lib/store";
import { EmptyState } from "./shared";
import type { CategoryEntry } from "@/lib/admin-data";

const ART: Record<string, ArtKey> = {
  "Home services": "garden",
  Cleaning: "cleaning",
  Repairs: "plumber",
  "Moving assistance": "moving",
  "Retail jobs": "store",
  Accounting: "office",
  Delivery: "delivery",
  Events: "event",
  Photography: "photo",
  Education: "tutor",
  Technology: "ac",
  "Professional services": "office",
};

export function ExplorePage() {
  const { state, workers, businessFlowAccess } = useDemoState();
  const [city, setCity] = useState(() => readBrowseCity(state.profile.city) || "Wardha");
  useEffect(() => {
    const sync = () => setCity(readBrowseCity(state.profile.city) || "Wardha");
    window.addEventListener("saarakaam:browse-city-change", sync);
    return () => window.removeEventListener("saarakaam:browse-city-change", sync);
  }, [state.profile.city]);
  const [query, setQuery] = useState("");
  const [publicCategories, setPublicCategories] = useState<CategoryEntry[]>([]);
  useEffect(() => {
    if (!apiEnabled) return;
    let cancelled = false;
    void api<{ categories: CategoryEntry[] }>("/social/public").then((result) => {
      if (!cancelled) setPublicCategories(result.categories);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  const serverCategoryByName = new Map(publicCategories.map((category) => [category.name.toLowerCase(), category]));
  const localNames = enabledCategoryNames(state).filter((name) => serverCategoryByName.get(name.toLowerCase())?.enabled !== false);
  const names = [...new Set([...localNames, ...publicCategories.filter((category) => category.enabled).map((category) => category.name)])];
  const counts = categoryCounts(state);
  const shownTrades = TRADES.filter((t) => matchesQuery(`${t.label} ${t.hi} ${t.mr}`, query));
  const shown = businessFlowAccess ? names.filter((item) => matchesQuery(item, query)) : [];

  return (
    <PageFrame
      eyebrow="Discover your neighbourhood"
      title="A world of local work."
      description="Explore useful services, skilled people and fresh opportunities nearby."
    >
      <label className="search-field explore-search">
        <Search size={18} />
        <Input
          aria-label="Search categories"
          placeholder="Search for a category or skill"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {shownTrades.length > 0 && (
        <>
          <div className="explore-heading-row">
            <span>Book a skilled worker</span>
            <span>{shownTrades.length} trades</span>
          </div>
          <div className="category-grid mb-6">
            {shownTrades.map((t, index) => {
              const n = workers.filter((w) => w.trade === t.key).length;
              return (
                <Link key={t.key} to="/$seoSlug" params={{ seoSlug: getServiceUrl(t.key, city)!.slice(1) }} className="category-tile">
                  <span className={`category-art category-tone-${index % 4}`}>
                    <Art name={t.art} />
                  </span>
                  <span>
                    <strong>{t.label}</strong>
                    <small>{n} near you and beyond</small>
                  </span>
                  <ArrowUpRight size={15} />
                </Link>
              );
            })}
          </div>
        </>
      )}
      {businessFlowAccess && (
        <>
          <div className="explore-heading-row">
            <span>Jobs by category</span>
            <span>{shown.length} categories</span>
          </div>
          {shown.length ? (
            <div className="category-grid">
              {shown.map((category, index) => {
                const count = counts[category] ?? 0;
                const art = ART[category] ?? "garden";
                const categoryImage = publicCategories.find((item) => item.name === category)?.image;
                const label = count
                  ? `${count} ${count === 1 ? "listing" : "listings"} nearby`
                  : "Be the first to post here";
                const inner = (
                  <>
                    <span className={`category-art category-tone-${index % 4}`}>
                      {categoryImage ? <img src={categoryImage} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Art name={art} />}
                    </span>
                    <span>
                      <strong>{category}</strong>
                      <small>{label}</small>
                    </span>
                    <ArrowUpRight size={15} />
                  </>
                );
                return (
                  <Link key={category} to="/jobs" search={{ category }} className="category-tile">
                    {inner}
                  </Link>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="No exact match found."
              text="Try a different search or describe the work you need."
            />
          )}
        </>
      )}
      {businessFlowAccess && !apiEnabled && (
        <p className="results-footnote">
          <BriefcaseBusiness size={11} /> Categories come from the demo admin’s category review, so
          approved suggestions show up here.
        </p>
      )}
    </PageFrame>
  );
}
