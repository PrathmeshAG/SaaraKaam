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
  jobTypes?: string[];
};

const CACHE_KEY = "saarakaam:service-categories:v1";
const CACHE_MS = 30 * 1000;
// Built-in list, used only while the server cannot be reached (for example a sleeping free server),
// so the work-type box is never empty. The real list from the server replaces it as soon as it answers.
const fallback: ServiceCategory[] = TRADES.map((t, order) => ({
  id: t.key, slug: t.key, name: t.label, group: "Home services", keywords: [], popular: order < 8,
  order, active: true, pricingLike: t.key, jobTypes: [],
}));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchCategoriesOnce(): Promise<ServiceCategory[]> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45_000); // a free server can take ~40 s to wake up
  try {
    const response = await fetch(`${API_BASE}/api/categories`, { cache: "no-store", signal: ctl.signal, headers: { accept: "application/json" } });
    if (!response.ok) throw new Error("Categories unavailable");
    const data = await response.json() as { items?: ServiceCategory[] };
    if (!Array.isArray(data.items)) throw new Error("Invalid categories response");
    return data.items.filter((item) => item.active).map((item) => ({ ...item, id: item.id || item.slug, jobTypes: item.jobTypes ?? [] })).sort((a, b) => a.order - b.order);
  } finally {
    clearTimeout(timer);
  }
}

/** True when the last load failed and the built-in list is being shown. */
let lastLoadFailed = false;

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
  inFlight ??= (async () => {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const items = await fetchCategoriesOnce();
        if (items.length === 0) throw new Error("Empty categories");
        lastLoadFailed = false;
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items })); } catch { /* storage optional */ }
        return items;
      } catch {
        if (attempt < 3) await sleep(1500 * attempt);
      }
    }
    lastLoadFailed = true; // not cached, so the next visit tries again
    return fallback;
  })().finally(() => { inFlight = null; });
  return inFlight;
}

export function invalidateCategoriesCache() {
  try { sessionStorage.removeItem(CACHE_KEY); } catch { /* storage optional */ }
  window.dispatchEvent(new Event("saarakaam:categories-updated"));
}

export function useCategories() {
  const [categories, setCategories] = useState<ServiceCategory[]>(() => readCache() ?? fallback);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    const items = await getCategories(true);
    setCategories(items);
    setFailed(lastLoadFailed);
    setLoading(false);
  }, []);
  useEffect(() => {
    let alive = true;
    void getCategories().then((items) => { if (alive) { setCategories(items); setFailed(lastLoadFailed); setLoading(false); } });
    const sync = () => { void refresh(); };
    // If the server was asleep, load the real list again when the network is back or the person returns to the tab.
    const retryIfFailed = () => { if (lastLoadFailed) void refresh(); };
    window.addEventListener("saarakaam:categories-updated", sync);
    window.addEventListener("online", retryIfFailed);
    window.addEventListener("focus", retryIfFailed);
    const timer = window.setInterval(retryIfFailed, 15_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("saarakaam:categories-updated", sync);
      window.removeEventListener("online", retryIfFailed);
      window.removeEventListener("focus", retryIfFailed);
    };
  }, [refresh]);
  return { categories, loading, failed, refresh };
}
