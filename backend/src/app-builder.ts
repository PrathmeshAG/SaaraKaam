import { createHash, timingSafeEqual } from "node:crypto";
import { urgentPhase } from "./shared/schedule.js";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "./config.js";
import { canAccessBusinessFlow } from "./business-flow.js";
import { type Actor, type Core, HttpError, publicUser } from "./core.js";
import { ADMIN_RANK, type AdminRole, type BookingDoc } from "./domain/docs.js";
import type { Helpers } from "./modules/index.js";
import { type IdentityVerifier, defaultVerifier } from "./auth.js";
import { bad } from "./errors.js";
import { reportError } from "./monitoring.js";
import { signToken, verifyToken } from "./security.js";
import { RateLimit } from "./domain/social.js";
import { defaultAdminSettings } from "./shared/admin-data.js";
import { ID_BODY_LIMIT, ID_LOCKED, govIdBody, sameName, submitWorkerId } from "./modules/verification.js";

const phone = z.string().regex(/^([6-9]\d{9})?$/, "Enter a 10-digit Indian mobile number.");
const method = z.enum(["UPI", "Card", "Netbanking", "Wallet"]).default("UPI");
/** What Razorpay's checkout hands back after a payment. Only the server checks it. */
export const paymentProof = {
  razorpay_order_id: z.string().max(60).optional(),
  razorpay_payment_id: z.string().max(60).optional(),
  razorpay_signature: z.string().max(200).optional(),
};
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal(""));
const money = z.number().finite().min(0).max(10_000_000);

const bookingInput = z.object({
  workerIds: z.array(z.string().min(1).max(60)).min(1).max(3),
  pickAny: z.boolean().optional().default(false),
  id: z.string().max(40).optional(),
  city: z.string().min(1).max(40),
  area: z.string().max(60).default(""),
  address: z.string().max(300),
  addressLabel: z.enum(["home", "office", "other"]).optional(),
  addressLabelNote: z.string().trim().max(30).optional(),
  /** The pinned spot (compulsory). The Google Maps link is made by the server from these two numbers. */
  lat: z.number().min(6).max(38),
  lng: z.number().min(68).max(98),
  /** Booking for someone else: who the worker will meet at this address. */
  forName: z.string().max(60).optional(),
  forPhone: z.string().max(20).optional(),
  phone: z.string().max(20).default(""),
  date: isoDay.default(""),
  time: z.string().max(10).default(""),
  estimate: money.default(0),
  /** Customer confirmation for the outstation minimum shown by the frontend. */
  outstationMinimumAccepted: z.boolean().optional().default(false),
  outstationMinimumOrder: money.optional(),
  kind: z.enum(["fixed", "visit"]).default("fixed"),
  urgent: z.boolean().default(false),
  sizeLabel: z.string().max(60).default(""),
  problem: z.string().max(400).default(""),
  note: z.string().max(300).default(""),
}).superRefine((value, ctx) => {
  if (value.addressLabel === "other") {
    if (!value.addressLabelNote) {
      ctx.addIssue({ code: "custom", path: ["addressLabelNote"], message: "Enter a name for this address." });
    }
  } else if (value.addressLabelNote !== undefined) {
    ctx.addIssue({ code: "custom", path: ["addressLabelNote"], message: "A custom address name is allowed only with the Other label." });
  }
});

// A photo or voice intro is a link to a file this person uploaded. Inline data or other links become "" (the server ignores them).
const mediaUrl = z.string().max(200_000).transform((v) => (/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:/])/.test(v) && v.length <= 300 ? v : ""));
const workerBody = z
  .object({
    name: z.string().max(60),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    photo: mediaUrl,
    portfolio: z.array(mediaUrl).max(12).transform((a) => a.filter(Boolean)),
    voiceIntro: mediaUrl,
    trade: z.string().max(60),
    headline: z.string().max(100).optional(),
    bio: z.string().max(500).optional(),
    city: z.string().max(40),
    area: z.string().max(60),
    lat: z.number().min(6).max(38).optional(),
    lng: z.number().min(68).max(98).optional(),
    experienceYears: z.number(),
    languages: z.array(z.string().max(30)).max(8).optional(),
    skills: z.array(z.string().max(40)).max(30).optional(),
    workLevels: z.record(z.string().max(40), z.number().int().min(0).max(3)).optional(),
    price: money,
    dayRate: money,
    visitFee: z.number().int().min(0).max(500),
    priceTiers: z.array(z.object({ label: z.string().max(40), from: z.number().min(0).max(1_000_000) })).max(6),
    jobPrices: z.record(z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80), z.number().int().min(1).max(100_000)).refine((prices) => Object.keys(prices).length <= 4, "Enter prices for up to four work types.").optional(),
    responseMins: z.number(),
    accepting: z.boolean(),
    availableToday: z.boolean(),
    workingDays: z.string().max(40),
    hours: z.string().max(40),
    busyDates: z.array(z.string().max(10)).max(120),
    busyUntil: z.string().max(40),
    serviceAreas: z.array(z.string().max(30)).max(15),
    acceptsUrgent: z.boolean(),
    acceptsNight: z.boolean().optional(),
    travel: z.object({ mode: z.enum(["local", "nearby", "anywhere"]) }).passthrough(),
    contact: z
      .object({
        phone: z.string().max(20),
        whatsapp: z.string().max(20),
        instagram: z.string().max(80),
        facebook: z.string().max(80),
        allowCall: z.boolean(),
        allowSms: z.boolean(),
        allowWhatsapp: z.boolean(),
      })
      .partial(),
    notify: z.object({ push: z.boolean(), whatsapp: z.boolean(), telegram: z.boolean(), sms: z.boolean() }).partial(),
    /** Only with a first registration. Once it is on file it cannot be changed here. */
    govId: govIdBody,
  })
  .partial();

const adminWorkerProfilePatch = z.object({
  name: z.string().trim().min(2, "Enter the worker's full name.").max(60).optional(),
  city: z.string().trim().min(1).max(40).optional(), area: z.string().trim().max(60).optional(),
  trade: z.string().trim().min(1).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  headline: z.string().trim().max(100).optional(), bio: z.string().trim().max(600).optional(),
  skills: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  languages: z.array(z.string().trim().min(1).max(30)).max(8).optional(),
  reason: z.string().trim().min(10, "Enter a reason of at least 10 characters.").max(500),
}).strict().superRefine((value, ctx) => {
  if (Object.keys(value).every((key) => key === "reason"))
    ctx.addIssue({ code: "custom", message: "Change at least one profile field." });
});
const num = (min: number, max: number) => z.number().finite().min(min).max(max);
const text = (max: number) => z.string().max(max);
const settingsPatch = z
  .object({
    platformFeePct: num(0, 50), platformCharge: num(0, 1000), platformChargeMrp: num(0, 10000), leadPackPrice: num(0, 10000), leadPackMrp: num(0, 100000),
    leadPackCredits: num(1, 100), freeLeads: num(0, 50), newWorkerVisits: num(0, 50),
    payWindowMins: num(1, 120), freeCancelHours: num(0, 72), advancePct: num(0, 100),
    minAdvance: num(0, 5000), commissionPct: num(0, 50),
    contactVisibility: z.enum(["after-booking", "always"]),
    workerResponseMins: num(1, 10), scheduledResponseMins: num(1, 10), confirmHours: num(1, 3),
    proPrice: num(0, 100000), proMrp: num(0, 100000), proWeekPrice: num(0, 100000), proWeekMrp: num(0, 100000), referralCredit: num(0, 5000),
    requireListingReview: z.boolean(), requireBusinessVerification: z.boolean(), requireWorkerReview: z.boolean(), allowCategorySuggestions: z.boolean(),
    autoFlagKeywords: text(500), supportEmail: text(120), supportPhone: text(20),
    bannerEnabled: z.boolean(), bannerText: text(200), firstListingOffPct: num(0, 100),
    openByDefault: z.boolean(),
    companyName: text(120), companyAddress: text(300), gstin: text(20), jurisdiction: text(60),
    grievanceName: text(80), grievanceEmail: text(120), grievancePhone: text(20),
    minWithdrawal: num(1, 100000), payoutFee: num(0, 1000), payoutGstPct: num(0, 40), autoPayoutMax: num(0, 100000),
    zones: z
      .array(
        z.object({
          id: text(40), state: text(60), city: text(60), area: text(60), trade: text(30), open: z.boolean(), note: text(160),
        }).strict(),
      )
      .max(400),
    jobPlans: z
      .array(
        z.object({
          id: text(30), name: text(40), price: num(0, 100000), mrp: num(0, 100000).optional(), days: num(1, 365), posts: num(1, 1000),
          applicantsPerJob: num(1, 100000).optional(),
          tagline: text(120), features: z.array(text(120)).max(10), highlight: z.boolean(),
        }).strict(),
      )
      .max(6),
  })
  .partial()
  .strict();

const same = (a: string, b: string) => {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
};

export function buildApp(core: Core, verifier: IdentityVerifier = defaultVerifier(), instance: FastifyInstance = Fastify({ logger: false, bodyLimit: 200_000, trustProxy: config.trustProxy })) {
  const adminFails = new Map<string, number[]>();
  const app = instance;

  void app.register(cors, { origin: config.corsOrigins, methods: ["GET", "POST", "PATCH", "PUT", "DELETE"] });

  // Razorpay signs the exact bytes it sends, so keep them for the webhook route.
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    try {
      if (req.url.startsWith("/webhooks/")) (req as unknown as { rawBody: string }).rawBody = body as string;
      done(null, body ? JSON.parse(body as string) : {});
    } catch (e) {
      (e as { statusCode?: number }).statusCode = 400;
      done(e as Error, undefined);
    }
  });
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message });
    if (err instanceof z.ZodError) return reply.code(400).send({ error: err.issues[0]?.message ?? "Invalid input." });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: "Bad request." });
    reportError(err);
    return reply.code(500).send({ error: "Something went wrong on our side. Try again." });
  });

  const claims = (req: FastifyRequest) => {
    const h = req.headers.authorization;
    const t = h?.startsWith("Bearer ") ? verifyToken(h.slice(7), config.jwtSecret) : null;
    return t as { sub?: string; role?: string } | null;
  };
  const user = async (req: FastifyRequest): Promise<Actor> => {
    const c = claims(req);
    if (!c || c.role !== "user" || typeof c.sub !== "string") throw new HttpError(401, "Please sign in.");
    const u = await core.mustUser(c.sub);
    if (u.status === "Deleted") throw new HttpError(401, "Please sign in again.");
    if (u.status !== "Active") throw new HttpError(403, "Your account is paused. Contact support.");
    return { userId: u.id };
  };
  const requireBusinessFlow = async (req: FastifyRequest): Promise<void> => {
    const a = await user(req);
    if (!canAccessBusinessFlow({ id: a.userId })) throw new HttpError(403, "Business features are temporarily unavailable.");
  };
  const admin = (req: FastifyRequest, min: AdminRole = "reviewer"): Actor => {
    const c = claims(req) as { sub?: string; role?: string; email?: string } | null;
    if (!c || c.role !== "admin") throw new HttpError(401, "Admin sign-in needed.");
    let who: { label: string; role: AdminRole };
    if (c.sub === "passcode") {
      // The shared passcode is for testing only and is refused in production.
      if (config.production || !config.adminPasscode) throw new HttpError(401, "Admin sign-in needed.");
      who = { label: "Test admin (passcode)", role: "owner" };
    } else {
      const a = typeof c.email === "string" ? core.adminFor(c.email) : undefined;
      if (!a) throw new HttpError(401, "Admin sign-in needed.");
      who = { label: `${a.name} <${a.email}>`, role: a.role };
    }
    if (ADMIN_RANK[who.role] < ADMIN_RANK[min])
      throw new HttpError(403, `This needs the ${min} role. You are signed in as ${who.role}.`);
    return { userId: "admin", admin: true, label: who.label, role: who.role };
  };
  const optionalUser = (req: FastifyRequest) => {
    const c = claims(req);
    return c?.role === "user" && typeof c.sub === "string" ? c.sub : null;
  };

  // Defence in depth: every /admin request is role-checked here, even if a future handler
  // accidentally omits its own check. Only explicitly designated review actions allow reviewers.
  const reviewerOnlyRoutes = [
    /^POST \/admin\/listings\/[^/]+\/moderate$/,
    /^POST \/admin\/workers\/[^/]+\/status$/,
    /^POST \/admin\/reports\/[^/]+$/,
    /^POST \/admin\/tickets\/[^/]+\/answer$/,
    /^POST \/admin\/categories$/,
    /^POST \/admin\/categories\/[^/]+$/,
    /^POST \/admin\/suggestions\/[^/]+$/,
    /^GET \/admin\/me$/,
    /^POST \/admin\/verifications\/[^/]+\/open$/,
    /^POST \/admin\/verifications\/[^/]+\/decide$/,
    /^POST \/admin\/business-verifications\/[^/]+\/open$/,
    /^POST \/admin\/business-verifications\/[^/]+\/decide$/,
    /^GET \/admin\/business-verifications$/,
    /^GET \/admin\/verifications$/,
  ];
  app.addHook("preHandler", async (req) => {
    const path = (req.url.split("?")[0] ?? "").replace(/\/$/, "") || "/";
    if (path !== "/admin" && !path.startsWith("/admin/")) return;
    const signature = req.method + " " + path;
    if (signature.startsWith("PATCH /admin/users/") && signature.endsWith("/profile") && claims(req)?.role === "user")
      throw new HttpError(403, "Admin access required.");
    const minimum: AdminRole = reviewerOnlyRoutes.some((route) => route.test(signature)) ? "reviewer" : "admin";
    admin(req, minimum);
  });
  // Pending-deletion sessions are restricted centrally, before any module route runs.
  // Only the account snapshot and explicit restore endpoint remain available.
  app.addHook("preHandler", async (req) => {
    const path = (req.url.split("?")[0] ?? "").replace(/\/$/, "") || "/";
    if (path === "/me" || path === "/me/restore" || path === "/health" || path === "/ready") return;
    const c = claims(req);
    if (c?.role !== "user" || typeof c.sub !== "string") return;
    const u = await core.user(c.sub);
    if (u?.deletionStatus === "pending deletion")
      throw new HttpError(403, "Your account is pending deletion. Restore it to continue.");
  });

  const parse = <T extends z.ZodTypeAny>(s: T, v: unknown): z.infer<T> => s.parse(v);
  const idParam = (req: FastifyRequest, name = "id") => (req.params as Record<string, string>)[name] ?? "";

  // ---------- abuse limits (per address) ----------
  const readLimit = new RateLimit(config.limits.readsPerMin, 60_000);
  const writeLimit = new RateLimit(config.limits.writesPerMin, 60_000);
  const authLimit = new RateLimit(config.limits.signInsPer10Min, 600_000);
  app.addHook("onRequest", async (req, reply) => {
    if (req.method === "OPTIONS" || req.url === "/health") return;
    const path = req.url.split("?")[0] ?? "";
    const ok = path.startsWith("/auth/")
      ? authLimit.allow(req.ip) && writeLimit.allow(req.ip)
      : req.method === "GET"
        ? readLimit.allow(req.ip)
        : writeLimit.allow(req.ip);
    if (!ok) return reply.code(429).header("retry-after", "30").send({ error: "Too many requests. Please slow down." });
  });

  // Safe defaults on every answer. Private data is never kept by a browser cache or a shared proxy.
  app.addHook("onSend", async (req, reply) => {
    // This server is an API, not a website: search engines have no reason to crawl it.
    void reply.header("x-content-type-options", "nosniff").header("referrer-policy", "no-referrer").header("cross-origin-resource-policy", "same-site").header("x-robots-tag", "noindex, nofollow");
    const path = req.url.split("?")[0] ?? "";
    if (/^\/(auth|admin|sync|me|bookings|notifications|applications|conversations|reports|tickets|worker-plans)/.test(path)) void reply.header("cache-control", "no-store");
  });

  // ---------- uptime checks ----------
  // Shows the visitor address as this server sees it (the caller's own address, nothing else). live-check uses it.
  app.get("/client-ip", async (req) => ({ ip: req.ip }));
  app.get("/health", async () => ({ ok: true, uptimeSec: Math.round(process.uptime()) }));
  // Crawlers ask for this first. The website has its own; this server is only the API behind it, so keep them out.
  app.get("/robots.txt", async (_req, reply) => reply.type("text/plain").header("cache-control", "public, max-age=86400").send("User-agent: *\nDisallow: /\n"));
  let readyAt = 0;
  let readyOk = true;
  app.get("/ready", async (_req, reply) => {
    // One cheap read a minute at most, so a monitor pinging every minute stays free.
    if (Date.now() - readyAt > 60_000) {
      readyAt = Date.now();
      try {
        await core.store.get("meta", "settings");
        readyOk = true;
      } catch (e) {
        readyOk = false;
        reportError(e, { check: "ready" });
      }
    }
    return reply.code(readyOk ? 200 : 503).send({ ok: readyOk });
  });
  const clientErrors = new RateLimit(10, 60_000);
  app.post("/client-error", async (req, reply) => {
    if (!clientErrors.allow(req.ip)) return reply.code(204).send();
    const b = parse(z.object({ message: z.string().max(300), stack: z.string().max(1500).default(""), page: z.string().max(200).default("") }), req.body);
    reportError(new Error(`[browser] ${b.message}`), { page: b.page, stack: b.stack });
    return reply.code(204).send();
  });
  const helpers: Helpers = { user, requireBusinessFlow, admin, optionalUser, parse, idParam };
  for (const m of core.modules) m.register(app, core, helpers);

  // ---------- sign in ----------
  app.post("/auth/firebase", async (req, reply) => {
    const { idToken } = parse(z.object({ idToken: z.string().min(10).max(4000) }), req.body);
    const who = await verifier.verify(idToken);
    if (!who) return reply.code(401).send({ error: "Sign-in could not be checked. Try again." });
    if (!who.emailVerified)
      return reply.code(403).send({ error: "Verify your email first. We sent you a link." });
    const u = await core.loginIdentity(who);
    if (u.status !== "Active" && u.deletionStatus !== "pending deletion") return reply.code(403).send({ error: "Your account is paused. Contact support." });
    const token = signToken({ sub: u.id, role: "user" }, config.jwtSecret, config.sessionDays * 86400);
    return { token, user: publicUser(u) };
  });
  app.post("/auth/admin", async (req, reply) => {
    const { passcode } = parse(z.object({ passcode: z.string().max(100) }), req.body);
    const now = Date.now();
    const recent = (adminFails.get(req.ip) ?? []).filter((t) => t > now - 10 * 60_000);
    if (recent.length >= 5)
      return reply.code(429).send({ error: "Too many tries. Wait 10 minutes." });
    if (config.production || !config.adminPasscode || !same(passcode, config.adminPasscode)) {
      adminFails.set(req.ip, [...recent, now]);
      return reply.code(401).send({ error: "That passcode is not right." });
    }
    adminFails.delete(req.ip);
    return {
      token: signToken({ sub: "passcode", role: "admin" }, config.jwtSecret, 8 * 3600),
      admin: { email: "", name: "Test admin (passcode)", role: "owner" },
    };
  });
  app.post("/auth/admin-google", async (req, reply) => {
    const { idToken } = parse(z.object({ idToken: z.string().min(10).max(4000) }), req.body);
    const now = Date.now();
    const recent = (adminFails.get(req.ip) ?? []).filter((t) => t > now - 10 * 60_000);
    if (recent.length >= 5) return reply.code(429).send({ error: "Too many tries. Wait 10 minutes." });
    const who = await verifier.verify(idToken);
    if (!who || !who.emailVerified) {
      adminFails.set(req.ip, [...recent, now]);
      return reply.code(401).send({ error: "Sign-in could not be checked. Try again." });
    }
    const a = core.adminFor(who.email);
    if (!a) {
      adminFails.set(req.ip, [...recent, now]);
      await core.audit(`${who.name || who.email} <${who.email}>`, "Tried to sign in to the admin area without access");
      return reply.code(403).send({ error: "This Google account is not on the staff list." });
    }
    await core.adminSignedIn(who.email, a.name !== a.email ? a.name : who.name);
    const fresh = core.adminFor(who.email) ?? a;
    return {
      token: signToken({ sub: `admin:${fresh.email}`, role: "admin", email: fresh.email }, config.jwtSecret, 8 * 3600),
      admin: { email: fresh.email, name: fresh.name, role: fresh.role },
    };
  });

  // ---------- public, cached ----------
  app.get("/settings", async (_req, reply) => {
    void reply.header("cache-control", "public, max-age=30");
    return { settings: await core.settings() };
  });
  app.get("/workers", async (req, reply) => {
    const q = parse(z.object({ city: z.string().max(40).optional(), trade: z.string().max(60).optional(), lat: z.coerce.number().min(6).max(38).optional(), lng: z.coerce.number().min(68).max(98).optional() }).superRefine((v, ctx) => { if ((v.lat === undefined) !== (v.lng === undefined)) ctx.addIssue({ code: "custom", path: ["lat"], message: "Latitude and longitude must be supplied together." }); }), req.query);
    const { version, items, matchingCount } = await core.listWorkers(q);
    const etag = `W/"w${version}-${items.length}-${matchingCount}-${q.city ?? ""}-${q.trade ?? ""}-${q.lat ?? ""}-${q.lng ?? ""}"`;
    void reply.header("etag", etag).header("cache-control", "public, max-age=15");
    if (req.headers["if-none-match"] === etag) return reply.code(304).send();
    return { workers: items, matchingCount };
  });
  app.get("/sitemap/workers", async (_req, reply) => {
    void reply.header("cache-control", "public, max-age=300");
    return { workers: await core.publicWorkersForSitemap() };
  });
  app.get("/workers/:id", async (req, reply) => {
    // This response can contain owner-only identity/profile fields. Never let a browser,
    // CDN, or shared intermediary cache it across authenticated viewers.
    void reply.header("cache-control", "private, no-store, max-age=0, must-revalidate");
    const viewerId = optionalUser(req);
    const w = await core.workerFor(idParam(req), viewerId);
    if (!w) return reply.code(404).send({ error: "Worker not found." });
    return { worker: w, isOwner: Boolean(viewerId && w.ownerId === viewerId) };
  });

  // Real customer reviews of one worker: first name, stars and the words they wrote. Never a phone number or full name.
  app.get("/workers/:id/reviews", async (req, reply) => {
    const id = idParam(req);
    const rows = await core.store.query<BookingDoc>("bookings", { where: [["workerId", "==", id], ["status", "==", "Completed"]], limit: 200 });
    const reviews = rows
      .filter((b) => b.rating > 0)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .slice(0, 20)
      .map((b) => ({ id: b.id, name: (b.customerName || "").trim().split(/\s+/)[0] || "Customer", rating: b.rating, text: String(b.feedback ?? ""), at: b.updatedAt, service: b.service }));
    void reply.header("cache-control", "public, max-age=30");
    return { reviews };
  });

  // ---------- me ----------
  app.get("/me", async (req) => {
    const a = await user(req);
    const u = await core.mustUser(a.userId);
    return { user: publicUser(u), rev: u.rev, businessFlowAccess: canAccessBusinessFlow(u), deletionStatus: u.deletionStatus ?? null, deletedAt: u.deletedAt ?? null, purgeAt: u.purgeAt ?? null };
  });
  app.patch("/me", async (req) => {
    const a = await user(req);
    const body = parse(z.object({ name: z.string().max(60), city: z.string().max(40), locality: z.string().max(60), phone }).partial(), req.body);
    return { user: await core.updateProfile(a.userId, body) };
  });
  app.get("/sync", async (req, reply) => {
    const a = await user(req);
    const { since } = parse(z.object({ since: z.coerce.number().default(0) }), req.query);
    void reply.header("cache-control", "no-store");
    const result = await core.syncFor(a.userId, since);
    const businessFlowAccess = canAccessBusinessFlow({ id: a.userId });
    if (businessFlowAccess) return { ...result, businessFlowAccess: true };
    const x = result.changed && result.x && typeof result.x === "object" ? { ...result.x } : undefined;
    if (x && x["jobs"] && typeof x["jobs"] === "object") {
      const jobs = { ...(x["jobs"] as Record<string, unknown>) };
      // All business/job records are demo data until the feature is enabled for this internal user.
      const ownListings = jobs["listings"];
      jobs["listings"] = Array.isArray(ownListings)
        ? ownListings.filter((listing) => Boolean(listing && typeof listing === "object" && (listing as { kind?: unknown }).kind !== "Job"))
        : [];
      jobs["applicants"] = [];
      jobs["applications"] = [];
      jobs["business"] = null;
      delete jobs["jobCredits"];
      delete jobs["freeFirstPostUsed"];
      x["jobs"] = jobs;
    }
    return { ...result, ...(x ? { x } : {}), businessFlowAccess: false };
  });
  app.post("/me/referral", async (req) => {
    const a = await user(req);
    const { code } = parse(z.object({ code: z.string().max(12) }), req.body);
    await core.applyReferral(a.userId, code);
    return { ok: true };
  });
  app.post("/notifications/read", async (req) => {
    const a = await user(req);
    const { ids } = parse(z.object({ ids: z.union([z.literal("all"), z.array(z.string()).max(100)]) }), req.body);
    await core.markRead(a.userId, ids);
    return { ok: true };
  });

  // ---------- my worker profile ----------
  app.put("/me/worker", { bodyLimit: ID_BODY_LIMIT }, async (req) => {
    const a = await user(req);
    const { govId, ...body } = parse(workerBody, req.body);
    const me = await core.mustUser(a.userId);
    const registering = !me.workerId;
    // New registrations are complete; existing worker saves remain partial updates.
    if (registering && config.requireWorkerId) {
      const required: Array<[boolean, string]> = [
        [Boolean(body.name?.trim() && body.name.trim().length >= 3), "Enter your full name."],
        [Boolean(body.dateOfBirth), "Enter your date of birth."],
        [Boolean(body.trade?.trim()), "Select your work category."],
        [typeof body.experienceYears === "number" && body.experienceYears >= 0, "Enter your experience."],
        [Boolean(body.skills?.length), "Select at least one job type."],
        [Boolean(body.bio?.trim()), "Tell customers about you and your work."],
        [typeof body.lat === "number" && typeof body.lng === "number", "Choose your location and place the pin."],
        [Boolean(body.workingDays?.trim()), "Choose your working days."],
        [Boolean(body.hours?.trim()), "Choose your working hours."],
        [Boolean(body.contact?.phone && phone.safeParse(body.contact.phone).success), "Enter a valid mobile number."],
        [Boolean(body.contact?.whatsapp && phone.safeParse(body.contact.whatsapp).success), "Enter a valid WhatsApp number."],
      ];
      const missing = required.find(([ok]) => !ok);
      if (missing) throw new HttpError(400, missing[1]);
      if (!body.travel || !["local", "nearby", "anywhere"].includes(body.travel.mode))
        throw new HttpError(400, "Choose your travel preference.");
      const radiusKm = Number(body.travel["localRadiusKm"]);
      if (!Number.isInteger(radiusKm) || radiusKm < 1 || radiusKm > 100)
        throw new HttpError(400, "Choose a distance from home.");
      if (body.travel.mode !== "local" && !(Number(body.travel["minOutstationOrder"]) >= 500))
        throw new HttpError(400, "Set a minimum order of at least ₹500 for outstation work.");
      if (body.travel.mode === "nearby" && !(Number(body.travel["maxTripKm"]) >= 20))
        throw new HttpError(400, "Choose how far you will travel.");
      if (!govId) throw new HttpError(400, "A government ID is required to register as a worker.");
    }
    const previousVerification = govId && !registering
      ? await core.store.get<{ id: string; status: string; tries: number }>("verifications", a.userId)
      : undefined;
    if (govId) {
      if (!registering && previousVerification && previousVerification.status !== "Rejected") throw new HttpError(409, ID_LOCKED);
      if ((previousVerification?.tries ?? 0) >= 5) throw new HttpError(429, "Too many attempts. Contact support.");
      if (!sameName(govId.nameOnId, me.name || body.name || "")) throw new HttpError(400, `The name on the ID must match your name: ${me.name || body.name}.`);
    }
    const worker = await core.saveWorker(a.userId, body as never);
    if (govId) await submitWorkerId(core, a.userId, worker, govId, (previousVerification?.tries ?? 0) + 1);
    return { worker };
  });
  app.post("/me/worker/lead-pack", async (req) => {
    const a = await user(req);
    const b = parse(z.object({ method, ...paymentProof }), req.body ?? {});
    await core.buyLeadPack(a.userId, b.method, b);
    return { ok: true };
  });
  // Mistri, Karigar or Ustaad: customers and perks that last until those customers are used.
  app.post("/me/worker/plan", async (req) => {
    const a = await user(req);
    const b = parse(z.object({ planId: z.string().max(20), method, ...paymentProof }), req.body);
    await core.buyWorkerPlan(a.userId, b.planId, b.method, b);
    return { ok: true };
  });
  app.post("/me/worker/pro", async (req) => {
    const a = await user(req);
    const b = parse(z.object({ days: z.union([z.literal(7), z.literal(30)]), method, ...paymentProof }), req.body);
    await core.subscribePro(a.userId, b.days, b.method, b);
    return { ok: true };
  });
  // Step 1 of paying for a recharge, Pro or a job post. Step 2 is the same request as before, with Razorpay's answer attached.
  const purchaseOrderBody = z.object({
    kind: z.enum(["lead-pack", "worker-pro", "job-listing", "worker-plan"]),
    days: z.union([z.literal(7), z.literal(30)]).optional(),
    planId: z.string().max(40).optional(),
  });
  app.post("/payments/order", { preHandler: async (req) => {
    const a = await user(req);
    // Fail closed for every order kind except the explicitly worker-only purchases.
    // This also protects future business-plan/hiring kinds before they are added to PurchaseKind.
    const { kind } = parse(z.object({ kind: z.string().min(1).max(40) }).passthrough(), req.body);
    if (!["lead-pack", "worker-pro", "worker-plan"].some((workerKind) => workerKind === kind) && !canAccessBusinessFlow({ id: a.userId }))
      throw new HttpError(403, "Business features are temporarily unavailable.");
  } }, async (req) => {
    const a = await user(req);
    const b = parse(purchaseOrderBody, req.body);
    return core.createPurchaseOrder(a.userId, b.kind, { ...(b.days ? { days: b.days } : {}), ...(b.planId ? { planId: b.planId } : {}) });
  });

  // ---------- bookings ----------
  const missedLimit = new RateLimit(5, 60_000);
  app.post("/bookings/missed", async (req) => {
    const a = await user(req);
    if (!missedLimit.allow(a.userId)) throw new HttpError(429, "Too many requests. Please slow down.");
    const b = parse(z.object({
      workerId: z.string().max(80).optional(), trade: z.string().max(60).optional(),
      city: z.string().min(1).max(40), area: z.string().max(60).default(""),
      lat: z.number().min(6).max(38).optional(), lng: z.number().min(68).max(98).optional(),
      date: z.string().max(20).default(""), time: z.string().max(40).default(""), urgent: z.boolean().default(false),
    }).refine((v) => Boolean(v.workerId || v.trade), "Choose a worker or a service."), req.body);
    await core.reportMissed(a.userId, b);
    return { ok: true };
  });
  app.post("/bookings", async (req) => {
    const a = await user(req);
    const { workerIds, pickAny, id, ...input } = parse(bookingInput, req.body);
    if (input.urgent && urgentPhase(new Date(core.clock())) === "night" && !/^[6-9]\d{9}$/.test(input.phone))
      throw new HttpError(400, "A 10-digit mobile number is needed for a night booking.");
    return core.createBookings(a.userId, { workerIds, pickAny, ...(id ? { id } : {}), input });
  });
  const book = <S extends z.ZodTypeAny>(path: string, schema: S, run: (id: string, a: Actor, b: z.infer<S>) => Promise<unknown>) =>
    app.post(`/bookings/:id/${path}`, async (req) => {
      const a = await user(req);
      return { booking: await run(idParam(req), a, parse(schema, req.body ?? {})) };
    });
  const none = z.object({});
  book("accept", none, (id, a) => core.respond(id, a, true));
  book("decline", none, (id, a) => core.respond(id, a, false));
  // The Accept / Reject buttons on a worker's phone alert. No login: the alert carries a token that can answer only that
  // one booking, for that one worker, until the request lapses. Everything else is the same as answering in the app.
  app.post("/push/respond", async (req) => {
    const b = parse(z.object({ token: z.string().min(20).max(800), action: z.enum(["accept", "decline"]) }), req.body);
    const t = verifyToken(b.token, config.jwtSecret);
    if (!t || t["k"] !== "respond" || typeof t["b"] !== "string" || typeof t["u"] !== "string")
      throw new HttpError(401, "This button has expired. Open SaaraKaam to answer.");
    const booking = (await core.respond(t["b"], { userId: t["u"] }, b.action === "accept")) as { status: string };
    return { ok: true, status: booking.status, accepted: b.action === "accept" };
  });
  book(
    "pay",
    z.object({ method, razorpay_order_id: z.string().max(60).optional(), razorpay_payment_id: z.string().max(60).optional(), razorpay_signature: z.string().max(200).optional() }),
    (id, a, b) =>
      core.pay(id, a, b.method, b.razorpay_order_id && b.razorpay_payment_id && b.razorpay_signature ? { orderId: b.razorpay_order_id, paymentId: b.razorpay_payment_id, signature: b.razorpay_signature } : undefined),
  );
  app.post("/bookings/:id/order", async (req) => core.createOrder(idParam(req), await user(req)));
  book("left", none, (id, a) => core.leftForVisit(id, a));
  book("not-home", none, (id, a) => core.reportNotHome(id, a));
  book("home-reply", z.object({ home: z.boolean() }), (id, a, b) => core.answerNotHome(id, a, b.home));
  book("cancel", none, (id, a) => core.cancel(id, a));
  book("cancel-worker", z.object({ reason: z.enum(["sick", "vehicle", "wrong-booking", "other"]).optional() }), (id, a, body) => core.cancelByWorker(id, a, body.reason));
  book("reschedule", z.object({ date: isoDay, time: z.string().max(10) }), (id, a, b) => core.reschedule(id, a, b.date, b.time));
  book("verify", z.object({ code: z.string().max(4) }), (id, a, b) => core.verifyVisit(id, a, b.code));
  book("quote", z.object({ amount: money, days: z.number().int().min(1).max(60), note: z.string().max(300).default("") }), (id, a, b) => core.sendQuote(id, a, b.amount, b.days, b.note));
  book("reject-visit", z.object({ reason: z.string().max(120).default("") }), (id, a, b) => core.rejectAfterVisit(id, a, b.reason));
  book("quote/accept", none, (id, a) => core.respondQuote(id, a, true));
  book("quote/decline", none, (id, a) => core.respondQuote(id, a, false));
  book("start", z.object({ photoCount: z.number().int().min(0).max(6).default(0) }), (id, a, b) => core.startWork(id, a, b.photoCount));
  book("done", z.object({ finalAmount: money.default(0), receivedAmount: money.default(0), note: z.string().max(300).default(""), photoCount: z.number().int().min(0).max(6).default(0) }), (id, a, b) => core.markDone(id, a, b));
  book("confirm", none, (id, a) => core.confirmDone(id, a));
  book("issue", z.object({ reason: z.string().max(400) }), (id, a, b) => core.raiseIssue(id, a, b.reason));
  book("rate", z.object({ rating: z.number().min(1).max(5), feedback: z.string().max(400).default("") }), (id, a, b) => core.rate(id, a, b.rating, b.feedback));

  // ---------- gateway: what the browser needs, and Razorpay's own calls ----------
  app.get("/worker-plans/pricing", async (_req, reply) => { reply.header("cache-control", "no-store"); return core.publicWorkerPlanPricing(); });
  app.get("/config", async () => ({
    payments: { mode: core.gateway.mode, keyId: core.gateway.keyId },
    push: { publicKey: config.push.publicKey },
    channels: { sms: core.channels.smsOn, whatsapp: core.channels.whatsappOn, push: core.channels.pushOn },
  }));
  app.post("/webhooks/razorpay", async (req) => {
    const raw = (req as unknown as { rawBody?: string }).rawBody ?? "";
    const sig = String(req.headers["x-razorpay-signature"] ?? "");
    const id = String(req.headers["x-razorpay-event-id"] ?? "");
    return core.handleWebhook(raw, sig, id);
  });
  app.post("/me/push", async (req) => {
    const a = await user(req);
    const b = parse(z.object({ subscription: z.object({ endpoint: z.string().url().max(600), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }) }), req.body);
    await core.addPushSub(a.userId, JSON.stringify(b.subscription));
    return { ok: true };
  });
  app.put("/me/channels", async (req) => {
    const a = await user(req);
    const b = parse(z.object({ sms: z.boolean(), whatsapp: z.boolean() }), req.body);
    await core.setChannels(a.userId, b);
    return { ok: true };
  });

  // ---------- admin ----------
  app.get("/admin/worker-plan-pricing", async (req, reply) => {
    reply.header("cache-control", "no-store");
    admin(req, "admin");
    return core.adminWorkerPlanPricing();
  });
  app.put("/admin/worker-plan-pricing", async (req, reply) => {
    reply.header("cache-control", "no-store");
    const a = admin(req, "admin");
    const b = parse(z.object({
      planId: z.enum(["mistri", "karigar", "ustaad"]),
      actualPrice: z.number().int().min(1).max(100000),
      offerPrice: z.number().int().min(1).max(100000).nullable(),
      offerActive: z.boolean(),
      offerEndsAt: z.string().datetime().nullable().optional(),
      reason: z.string().min(10).max(500),
    }).strict(), req.body);
    const c = claims(req);
    return core.updateWorkerPlanPricing(
      b.planId, { actualPrice: b.actualPrice, offerPrice: b.offerPrice, offerActive: b.offerActive, offerEndsAt: b.offerEndsAt ?? null },
      b.reason, c?.sub ?? "admin", a.label ?? "admin",
    );
  });
  app.get("/admin/data", async (req) => (admin(req, "admin"), core.adminData()));
  app.get("/admin/overview", async (req) => (admin(req, "admin"), core.adminOverview()));
  app.get("/admin/users", async (req) => (admin(req, "admin"), { users: await core.adminUsers() }));
  app.get("/admin/workers", async (req) => (admin(req, "admin"), { workers: await core.adminWorkers() }));
  app.get("/admin/bookings", async (req) => (admin(req, "admin"), { bookings: await core.adminBookings() }));
  app.get("/admin/audit", async (req) => (admin(req, "admin"), { audit: await core.auditLog() }));
  app.get("/admin/reconcile", async (req) => (admin(req, "admin"), core.reconcile()));
  app.get("/admin/analytics", async (req) => {
    admin(req, "admin");
    const days = Number((req.query as { days?: string }).days ?? 30);
    return core.analytics(Number.isFinite(days) ? days : 30);
  });
  app.get("/admin/me", async (req) => {
    const a = admin(req);
    return { label: a.label, role: a.role };
  });
  app.put("/admin/settings", async (req) => {
    const a = admin(req, "admin");
    const patch = parse(settingsPatch, req.body);
    if (Object.keys(patch).length === 0) throw new HttpError(400, "Nothing to change.");
    return { settings: await core.saveSettings(patch as never, a.label ?? "admin") };
  });
  app.post("/admin/workers/:id/status", async (req) => {
    const a = admin(req);
    const b = parse(z.object({ status: z.enum(["Live", "Rejected", "Suspended", "Pending review"]), reason: z.string().max(200).default("") }), req.body);
    await core.setWorkerStatus(idParam(req), b.status, b.reason, a.label ?? "admin");
    return { ok: true };
  });
  app.post("/admin/users/:id/status", async (req) => {
    const a = admin(req, "admin");
    const b = parse(z.object({ status: z.enum(["Active", "Suspended"]) }), req.body);
    await core.setUserStatus(idParam(req), b.status, a.label ?? "admin");
    return { ok: true };
  });
  app.patch("/admin/users/:id/profile", async (req) => {
    const a = admin(req, "admin");
    const b = parse(adminWorkerProfilePatch, req.body);
    const { reason, ...patch } = b;
    return { ok: true, ...(await core.updateWorkerProfile(idParam(req), patch, reason, claims(req)?.sub ?? "admin", a.label ?? "admin")) };
  });
  // Support only: a worker cannot change their own name once the government ID is on file, so support does it here.
  app.post("/admin/users/:id/rename", async (req) => {
    const a = admin(req, "admin");
    const b = parse(z.object({ name: z.string().min(2).max(60), reason: z.string().min(3).max(200) }), req.body);
    return { ok: true, ...(await core.renameByStaff(idParam(req), b.name, b.reason, a.label ?? "admin")) };
  });
  app.post("/admin/users/:id/flags", async (req) => {
    const a = admin(req, "admin");
    const b = parse(z.object({ verified: z.boolean(), roleLabel: z.string().max(40), note: z.string().max(300) }).partial(), req.body);
    await core.setUserFlags(idParam(req), b as never, a.label ?? "admin");
    return { ok: true };
  });
  app.post("/admin/workers/:id/forgive-failed", async (req) => {
    const a = admin(req, "admin");
    const b = parse(z.object({ count: z.number().int().min(1).max(10).default(1), note: z.string().trim().min(3).max(200) }), req.body);
    return { ok: true, ...(await core.forgiveFailedJobs(idParam(req), b.count, b.note, a.label ?? "admin")) };
  });
  app.post("/admin/workers/:id/verify", async (req) => {
    const a = admin(req);
    const b = parse(z.object({ verified: z.boolean() }), req.body);
    await core.setWorkerVerified(idParam(req), b.verified, a.label ?? "admin");
    return { ok: true };
  });
  app.post("/admin/bookings/:id/cancel", async (req) => {
    const a = admin(req, "admin");
    const booking = await core.cancel(idParam(req), a);
    await core.audit(a.label ?? "admin", `Booking ${booking.id} cancelled by staff`);
    return { booking };
  });
  app.post("/admin/bookings/:id/confirm", async (req) => {
    const a = admin(req, "admin");
    const booking = await core.confirmDone(idParam(req), a);
    await core.audit(a.label ?? "admin", `Booking ${booking.id} marked done by staff`);
    return { booking };
  });
  app.post("/admin/bookings/:id/risk-clear", async (req) => {
    const a = admin(req, "admin");
    const booking = await core.clearRisk(idParam(req), a);
    await core.audit(a.label ?? "admin", `Fraud check on booking ${booking.id} cleared`);
    return { booking };
  });
  app.post("/admin/bookings/:id/resolve", async (req) => {
    const a = admin(req, "admin");
    const b = parse(
      z.object({
        outcome: z.enum(["refund", "release", "split"]),
        note: z.string().max(200).default(""),
        refund: z.number().min(0).max(200000).optional(),
        worker: z.number().min(0).max(200000).optional(),
      }),
      req.body,
    );
    if (b.outcome === "split" && b.note.trim().length < 5) bad("Write the reason for your decision (a few words), the customer and worker will see the result.");
    const split = b.outcome === "split" ? { refund: b.refund ?? 0, worker: b.worker ?? 0 } : undefined;
    const booking = await core.resolveDispute(idParam(req), a, b.outcome, b.note, split);
    await core.audit(a.label ?? "admin", `Dispute ${booking.id} decided: ${b.outcome}${split ? ` (refund ₹${split.refund}, worker ₹${split.worker})` : ""}${b.note ? ` (${b.note})` : ""}`);
    return { booking };
  });
  // ----- staff accounts -----
  app.get("/admin/admins", async (req) => (admin(req, "owner"), { admins: core.adminList() }));
  app.post("/admin/admins", async (req) => {
    const a = admin(req, "owner");
    const b = parse(z.object({ email: z.string().email().max(120), name: z.string().max(60).default(""), role: z.enum(["owner", "admin", "reviewer"]) }), req.body);
    await core.addAdmin(b.email, b.name, b.role, a.label ?? "owner");
    return { admins: core.adminList() };
  });
  app.post("/admin/admins/:id/active", async (req) => {
    const a = admin(req, "owner");
    const b = parse(z.object({ active: z.boolean() }), req.body);
    const target = decodeURIComponent(idParam(req)).toLowerCase();
    if (a.label?.includes(`<${target}>`) && !b.active) throw new HttpError(409, "You cannot remove yourself.");
    await core.setAdminActive(target, b.active, a.label ?? "owner");
    return { admins: core.adminList() };
  });

  return app;
}
export type { FastifyReply };
