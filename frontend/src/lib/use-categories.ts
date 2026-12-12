import { useCallback, useEffect, useState } from "react";
import { API_BASE, apiEnabled } from "@/lib/api";
import { TRADES } from "@/lib/workers";

export type ServiceCategory = {
  id: string;
  slug: string;
  name: string;
  group: string;
  subtitle?: string;
  keywords: string[];
  imageUrl?: string;
  icon?: string;
  popular: boolean;
  order: number;
  active: boolean;
  pricingLike?: string;
};

const CACHE_KEY = "saarakaam:service-categories:v1";
const CACHE_MS = 15 * 60 * 1000;
const fallback: ServiceCategory[] = TRADES.map((trade, order) => ({
  id: trade.key, slug: trade.key, name: trade.label, group: "Home services",
  subtitle: trade.blurb, keywords: [], icon: trade.art, popular: order < 8,
  order, active: true, pricingLike: trade.key,
}));

function readCache(): ServiceCategory[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; items: ServiceCategory[] };
    return Date.now() - parsed.at < CACHE_MS && Array.isArray(parsed.items) ? parsed.items : null;
  } catch { return null; }
}

let inFlight: Promise<ServiceCategory[]> | null = null;
export async function getCategories(force = false): Promise<ServiceCategory[]> {
  if (!force) {
    const cached = typeof window !== "undefined" ? readCache() : null;
    if (cached) return cached;
  }
  if (!apiEnabled) return fallback;
  inFlight ??= fetch(`${API_BASE}/api/categories`, { headers: { accept: "application/json" } })
    .then(async (response) => {
      if (!response.ok) throw new Error("Categories unavailable");
      const data = await response.json() as { items?: ServiceCategory[] };
      if (!Array.isArray(data.items)) throw new Error("Invalid categories response");
      const items = data.items.filter((item) => item.active).map((item) => ({ ...item, id: item.id || item.slug })).sort((a, b) => a.order - b.order);
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items })); } catch { /* storage optional */ }
      return items;
    })
    .catch(() => fallback)
    .finally(() => { inFlight = null; });
  return inFlight;
}

export function invalidateCategoriesCache() {
  try { sessionStorage.removeItem(CACHE_KEY); } catch { /* storage optional */ }
  window.dispatchEvent(new Event("saarakaam:categories-updated"));
}

export function useCategories() {
  const [categories, setCategories] = useState<ServiceCategory[]>(() => readCache() ?? fallback);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    setLoading(true);
    const items = await getCategories(true);
    setCategories(items);
    setLoading(false);
  }, []);
  useEffect(() => {
    let alive = true;
    void getCategories().then((items) => { if (alive) { setCategories(items); setLoading(false); } });
    const sync = () => { void refresh(); };
    window.addEventListener("saarakaam:categories-updated", sync);
    return () => { alive = false; window.removeEventListener("saarakaam:categories-updated", sync); };
  }, [refresh]);
  return { categories, loading, refresh };
}
