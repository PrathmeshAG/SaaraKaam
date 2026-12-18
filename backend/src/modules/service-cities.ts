import { z } from "zod";
import type { Module } from "./index.js";
import type { Row } from "../store/types.js";
import type { Core } from "../core.js";
import { DEFAULT_SERVICE_CITIES, setServiceCities, type ServiceCity } from "../shared/service-cities.js";

// Which cities take local bookings, and how far a worker may go inside each one. Staff edit this list.
type CityConfig = Row & { items: ServiceCity[]; updatedAt?: string };
const configId = "cities";
const CACHE_TTL_MS = 120_000;

const citySchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60),
  name: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  lat: z.number().min(6).max(38),
  lng: z.number().min(68).max(98),
  maxRadiusKm: z.number().int().min(3).max(100),
  live: z.boolean().default(true),
  areas: z.array(z.string().trim().min(1).max(60)).max(60).optional(),
}).strict();
const listSchema = z.object({ items: z.array(citySchema).min(1).max(500) }).strict();

let coreRef: Core | null = null;
let cache: { expires: number; items: ServiceCity[] } | null = null;

async function refresh(core: Core): Promise<ServiceCity[]> {
  if (cache && cache.expires > Date.now()) {
    setServiceCities(cache.items);
    return cache.items;
  }
  try {
    const doc = await core.store.get<CityConfig>("config", configId);
    const items = doc?.items?.length ? doc.items : [...DEFAULT_SERVICE_CITIES];
    cache = { expires: Date.now() + CACHE_TTL_MS, items };
    setServiceCities(items);
    return items;
  } catch {
    return [...DEFAULT_SERVICE_CITIES];
  }
}

function refreshCache(items: ServiceCity[]) {
  cache = { expires: Date.now() + CACHE_TTL_MS, items };
  setServiceCities(items);
}

export const serviceCitiesModule: Module = {
  name: "service-cities",
  register(app, core, h) {
    coreRef = core;
    void refresh(core);
    // Everyone sees the list: the booking and registration screens need it. It holds no private data.
    app.get("/api/cities", async (_req, reply) => {
      const items = await refresh(core);
      void reply.header("cache-control", "no-store");
      return { items };
    });
    app.get("/api/admin/cities", async (req) => {
      h.admin(req, "admin");
      return { items: await refresh(core) };
    });
    // The admin screen sends the whole list, so a save is one all-or-nothing change.
    app.put("/api/admin/cities", async (req) => {
      h.admin(req, "admin");
      const body = h.parse(listSchema, req.body);
      const slugs = new Set<string>();
      const names = new Set<string>();
      for (const item of body.items) {
        if (slugs.has(item.slug) || names.has(item.name.toLowerCase())) throw new Error(`${item.name} is listed twice.`);
        slugs.add(item.slug);
        names.add(item.name.toLowerCase());
      }
      await core.store.tx(async (tx) => {
        await tx.set("config", { id: configId, items: body.items, updatedAt: new Date().toISOString() });
      });
      refreshCache(body.items);
      return { ok: true, items: body.items };
    });
  },
  // The cached list is reused across sweeps and refreshed after an admin save.
  async sweep() {
    if (coreRef) await refresh(coreRef);
  },
};
