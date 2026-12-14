import { useCallback, useEffect, useState } from "react";
import { API_BASE, apiEnabled } from "@/lib/api";
import { TRADES } from "@/lib/workers";

export type ServiceCategory = {
  id: string; slug: string; name: string; group: string; subtitle?: string;
  keywords: string[]; imageUrl?: string; icon?: string; popular: boolean;
  order: number; active: boolean; pricingLike?: string; jobTypes?: string[];
};

const CACHE_KEY = "saarakaam:service-categories:v1";
const CACHE_MS = 30 * 1000;
const CATEGORY_GROUPS: Record<string, string> = {
  photographer: "Events & creative", "event-helper": "Events & creative",
  mover: "Moving", tutor: "Education", cook: "Food",
};

export function builtInServiceCategories(): ServiceCategory[] {
  return TRADES.map((trade, order) => ({
    id: trade.key, slug: trade.key, name: trade.label,
    group: CATEGORY_GROUPS[trade.key] ?? "Home services",
    keywords: [trade.key, trade.label.toLowerCase()],
    popular: order < 8, order, active: true, pricingLike: trade.key,
    jobTypes: [...trade.problems],
  }));
}

const fallback = builtInServiceCategories();

export function normalizeServiceCategories(items: ServiceCategory[]): ServiceCategory[] {
  return items
    .filter((item) => item && item.active && typeof item.slug === "string" && typeof item.name === "string")
    .map((item) => {
      const trade = TRADES.find((candidate) => candidate.key === (item.pricingLike || item.slug))
        ?? TRADES.find((candidate) => candidate.key === item.slug);
      const configuredJobs = Array.isArray(item.jobTypes)
        ? item.jobTypes.map((job) => job.trim()).filter(Boolean)
        : [];
      return {
        ...item,
        id: item.id || item.slug,
        pricingLike: item.pricingLike || item.slug,
        jobTypes: configuredJobs.length ? configuredJobs : [...(trade?.problems ?? [])],
      };
    })
    .sort((a, b) => a.order - b.order);
}
function readCache(): ServiceCategory[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; items: ServiceCategory[] };
    return Date.now() - parsed.at < CACHE_MS && Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items : null;
  } catch { return null; }
}

type CategoryLoad = { items: ServiceCategory[]; usingFallback: boolean };
let inFlight: Promise<CategoryLoad> | null = null;
async function loadCategories(force = false): Promise<CategoryLoad> {
  if (!force) {
    const cached = typeof window !== "undefined" ? readCache() : null;
    if (cached) return { items: cached, usingFallback: false };
  }
  if (!apiEnabled) return { items: fallback, usingFallback: true };
  inFlight ??= fetch(`${API_BASE}/api/categories`, { cache: "no-store", headers: { accept: "application/json" } })
    .then(async (response): Promise<CategoryLoad> => {
      if (!response.ok) throw new Error(`Categories request failed (${response.status})`);
      const data = await response.json() as { items?: ServiceCategory[] };
      if (!Array.isArray(data.items)) throw new Error("Invalid categories response");
      const items = normalizeServiceCategories(data.items);
      if (items.length === 0) return { items: fallback, usingFallback: true };
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items })); } catch { /* storage optional */ }
      return { items, usingFallback: false };
    })
    .catch(() => ({ items: fallback, usingFallback: true }))
    .finally(() => { inFlight = null; });
  return inFlight;
}

export async function getCategories(force = false): Promise<ServiceCategory[]> {
  return (await loadCategories(force)).items;
}

export function invalidateCategoriesCache() {
  try { sessionStorage.removeItem(CACHE_KEY); } catch { /* storage optional */ }
  window.dispatchEvent(new Event("saarakaam:categories-updated"));
}

export function useCategories() {
  const [categories, setCategories] = useState<ServiceCategory[]>(fallback);
  const [usingFallback, setUsingFallback] = useState(false);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    setLoading(true);
    const result = await loadCategories(true);
    setCategories(result.items); setUsingFallback(result.usingFallback); setLoading(false);
  }, []);
  useEffect(() => {
    let alive = true;
    void loadCategories().then((result) => {
      if (alive) { setCategories(result.items); setUsingFallback(result.usingFallback); setLoading(false); }
    });
    const sync = () => { void refresh(); };
    window.addEventListener("saarakaam:categories-updated", sync);
    return () => { alive = false; window.removeEventListener("saarakaam:categories-updated", sync); };
  }, [refresh]);
  return { categories, loading, usingFallback, refresh };
}