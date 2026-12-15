import { api, apiEnabled } from "@/lib/api";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, BriefcaseBusiness, Search, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Art } from "@/components/art";
import { PageFrame, openHeaderLocationPicker } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDemoState } from "@/lib/demo-state";
import { type ArtKey, matchesQuery } from "@/lib/sabkaam";
import { useCategories } from "@/lib/use-categories";
import { getServiceUrl, useBrowseLocation } from "@/lib/browse-location";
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
  const { categories } = useCategories();
  const browse = useBrowseLocation();
  const city = browse?.city ?? "";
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
  const shownTrades = categories.filter((t) => matchesQuery(`${t.name} ${t.slug} ${t.group} ${t.keywords.join(" ")}`, query));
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
      {!city && <div className="mb-4 grid gap-2 rounded-xl border border-dashed border-primary/30 bg-card p-4"><strong>Apni location set karo</strong><p className="text-sm text-muted-foreground">Nearby services aur workers dekhne ke liye apna area ya city chuno.</p><Button type="button" className="w-fit" onClick={openHeaderLocationPicker}>Set location</Button></div>}
      {shownTrades.length > 0 && (
        <>
          <div className="explore-heading-row">
            <span>Book a skilled worker</span>
            <span>{shownTrades.length} trades</span>
          </div>
          <div className="category-grid mb-6">
            {shownTrades.map((t, index) => {
              const n = city ? workers.filter((w) => w.trade === t.slug && w.city === city).length : 0;
              return (
                <Link key={t.slug} to={getServiceUrl(t.slug, city) ? "/$seoSlug" : "/workers"} params={getServiceUrl(t.slug, city) ? { seoSlug: getServiceUrl(t.slug, city)!.slice(1) } : undefined} search={getServiceUrl(t.slug, city) ? undefined : { trade: t.slug }} className="category-tile" onClick={(event) => { if (!city) { event.preventDefault(); openHeaderLocationPicker(); } }}>
                  <span className={`category-art category-tone-${index % 4}`}>
                    <Art name={tradeOf(t.pricingLike ?? t.slug)?.art ?? "plumber"} />
                  </span>
                  <span>
                    <strong>{t.name}</strong>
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
