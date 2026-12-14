import { useEffect, useState } from "react";
import { API_BASE, apiEnabled } from "@/lib/api";
import {
  DEFAULT_SERVICE_CITIES,
  getServiceCities,
  setServiceCities,
  type ServiceCity,
} from "@/lib/service-cities";

// The list of cities comes from the server (staff can change it). While it loads, or if the server is asleep,
// the built-in list is used, so the screens are never empty.
let loaded = false;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

async function loadOnce() {
  if (!apiEnabled || typeof window === "undefined") return;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 45_000);
      const response = await fetch(`${API_BASE}/api/cities`, { cache: "no-store", signal: ctl.signal });
      clearTimeout(timer);
      if (!response.ok) throw new Error("Cities unavailable");
      const data = (await response.json()) as { items?: ServiceCity[] };
      if (!Array.isArray(data.items) || data.items.length === 0) throw new Error("Empty cities");
      setServiceCities(data.items);
      loaded = true;
      listeners.forEach((fn) => fn());
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
}

/** Call after staff change the list so every open screen picks it up. */
export function reloadServiceCities() {
  loaded = false;
  inFlight = null;
  return loadOnce().then(() => listeners.forEach((fn) => fn()));
}

export function useServiceCities() {
  const [, bump] = useState(0);
  useEffect(() => {
    const fn = () => bump((n) => n + 1);
    listeners.add(fn);
    if (!loaded) {
      inFlight ??= loadOnce().finally(() => {
        inFlight = null;
      });
    }
    return () => {
      listeners.delete(fn);
    };
  }, []);
  const all = getServiceCities() ?? DEFAULT_SERVICE_CITIES;
  return { cities: all, live: all.filter((c) => c.live) };
}
