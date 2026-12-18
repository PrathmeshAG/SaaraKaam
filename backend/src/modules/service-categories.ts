import { createHash } from "node:crypto";
import { z } from "zod";
import type { Module } from "./index.js";
import type { Row } from "../store/types.js";
import type { Core } from "../core.js";
import { newId } from "../security.js";
import { keyFor, looksLike, mediaEnabled, publicUrl, putMedia } from "../media.js";

type ServiceCategory = {
  slug: string; name: string; group: string; subtitle?: string; keywords: string[];
  imageUrl?: string; icon?: string; popular: boolean; order: number; active: boolean; pricingLike?: string; jobTypes?: string[];
};
type CategoryConfig = Row & { items: ServiceCategory[]; updatedAt?: string };
const configId = "categories";
const CACHE_TTL_MS = 120_000;
const seedItems: ServiceCategory[] = [
  ["plumber","Plumber","Home services","plumber"],["electrician","Electrician","Home services","electrician"],
  ["carpenter","Carpenter","Home services","carpenter"],["painter","Painter","Home services","painter"],
  ["photographer","Photographer","Events & creative","photographer"],["ac-repair","AC & appliance repair","Home services","ac-repair"],
  ["cleaner","Home cleaning","Home services","cleaner"],["mover","Packers & movers","Moving","mover"],
  ["tutor","Home tutor","Education","tutor"],["cook","Cook & catering","Food","cook"],
  ["gardener","Gardener","Home services","gardener"],["event-helper","Event helpers","Events & creative","event-helper"],
].map(([slug,name,group,pricingLike], order) => ({ slug: slug!, name: name!, group: group!, pricingLike: pricingLike!, keywords: [], popular: order < 8, order, active: true }));

let cache: { expires: number; items: ServiceCategory[]; etag: string } | null = null;
const schema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60),
  name: z.string().trim().min(2).max(80),
  group: z.string().trim().min(2).max(60),
  subtitle: z.string().max(120).optional(),
  keywords: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  imageUrl: z.string().url().max(500).optional().or(z.literal("")),
  icon: z.string().max(50).optional(),
  popular: z.boolean().default(false),
  order: z.number().int().min(0).max(10000).default(100),
  active: z.boolean().default(true),
  pricingLike: z.string().max(60).optional(),
  jobTypes: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
}).strict();

function buildCache(source: ServiceCategory[]) {
  const items = source
    .filter((x) => x && typeof x.slug === "string")
    .map((x) => ({ ...x, jobTypes: x.jobTypes ?? [] }))
    .sort((a,b) => a.order-b.order);
  const etag = `"${createHash("sha1").update(JSON.stringify(items)).digest("hex")}"`;
  return { expires: Date.now() + CACHE_TTL_MS, items, etag };
}

async function load(core: Core) {
  if (cache && cache.expires > Date.now()) return cache;
  const doc = await core.store.get<CategoryConfig>("config", configId);
  cache = buildCache(doc?.items ?? seedItems);
  return cache;
}

function refreshCache(items: ServiceCategory[]) {
  cache = buildCache(items);
}

export const serviceCategoriesModule: Module = {
  name: "service-categories",
  register(app, core, h) {
    app.post("/api/admin/service-categories/image", { bodyLimit: 400 * 1024 }, async (req) => {
      h.admin(req, "admin");
      if (!mediaEnabled()) throw new Error("R2 media storage is not configured.");
      const body = req.body as Buffer | undefined;
      if (!Buffer.isBuffer(body) || body.length < 32) throw new Error("The image is empty.");
      if (body.length > 300 * 1024) throw new Error("WebP image must be 300 KB or smaller.");
      if (!looksLike("image/webp", body)) throw new Error("Upload a valid WebP image.");
      const key = keyFor("admin", "photo", "image/webp", newId("cat").slice(2, 10));
      await putMedia(key, "image/webp", body);
      return { url: publicUrl(key) };
    });
    app.get("/api/categories", async (req, reply) => {
      const result = await load(core);
      void reply.header("cache-control", "no-store").header("etag", result.etag);
      if (req.headers["if-none-match"] === result.etag) return reply.code(304).send();
      return { items: result.items.filter((item) => item.active) };
    });
    app.get("/api/admin/service-categories", async (req) => {
      h.admin(req, "admin");
      const doc = await core.store.get<CategoryConfig>("config", configId);
      return { items: (doc?.items ?? seedItems).map((item) => ({ ...item, jobTypes: item.jobTypes ?? [] })).sort((a,b) => a.order-b.order) };
    });
    app.post("/api/admin/service-categories", async (req, reply) => {
      h.admin(req, "admin");
      const item = h.parse(schema, req.body);
      let savedItems: ServiceCategory[] = [];
      await core.store.tx(async (tx) => {
        const doc = await tx.get<CategoryConfig>("config", configId);
        const items = doc?.items ?? seedItems;
        if (items.some((x) => x.slug === item.slug)) throw new Error("That service slug already exists.");
        savedItems = [...items, item as ServiceCategory].sort((a,b) => a.order-b.order);
        await tx.set("config", { id: configId, items: savedItems, updatedAt: new Date().toISOString() });
      });
      refreshCache(savedItems);
      return reply.code(201).send({ ok: true, item });
    });
    app.patch("/api/admin/service-categories/:slug", async (req) => {
      h.admin(req, "admin");
      const slug = String((req.params as { slug?: string }).slug ?? "");
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("Invalid service category slug.");
      const patch = h.parse(schema.partial().omit({ slug: true }), req.body);
      let savedItems: ServiceCategory[] = [];
      await core.store.tx(async (tx) => {
        const doc = await tx.get<CategoryConfig>("config", configId);
        const items = doc?.items ?? seedItems;
        const index = items.findIndex((x) => x.slug === slug);
        if (index < 0) throw new Error("Service category not found.");
        const definedPatch = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as Partial<ServiceCategory>;
        items[index] = { ...items[index]!, ...definedPatch, slug };
        savedItems = items;
        await tx.set("config", { id: configId, items, updatedAt: new Date().toISOString() });
      });
      refreshCache(savedItems);
      return { ok: true };
    });
    app.post("/api/admin/service-categories/reorder", async (req) => {
      h.admin(req, "admin");
      const body = h.parse(z.object({ slugs: z.array(z.string().min(1)).max(300) }), req.body);
      let savedItems: ServiceCategory[] = [];
      await core.store.tx(async (tx) => {
        const doc = await tx.get<CategoryConfig>("config", configId);
        const items = doc?.items ?? seedItems;
        const order = new Map(body.slugs.map((slug, index) => [slug, index]));
        savedItems = items.map((item) => ({ ...item, order: order.get(item.slug) ?? item.order }));
        await tx.set("config", { id: configId, items: savedItems, updatedAt: new Date().toISOString() });
      });
      refreshCache(savedItems);
      return { ok: true };
    });
  },
};
