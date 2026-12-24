// Everything the server does with data. Routes stay thin and call this.
import { createHash } from "node:crypto";
import { zoneDecision } from "./shared/zones.js";
import { type AdminSettings, defaultAdminSettings } from "./shared/admin-data.js";
import { cleanText } from "./shared/contact.js";
import { jobPostCreditsId, type JobPostCredits, withGst, DEFAULT_WORKER_PLAN_PRICING, gstIncludedBreakdown, GST_ENABLED, type WorkerPlanPricingConfig, type WorkerPlanPricingEntry } from "./shared/payments.js";
import { jobPostQuote } from "./domain/jobs.js";
import { assessRisk } from "./domain/risk.js";
import { normalizeIndianMobile } from "./shared/sabkaam.js";
import { describeZone } from "./shared/zones.js";
import { adjustedRating, isNewWorker, isPremium, isValidHours, isPro, MAX_VISIT_FEE, MIN_VISIT_FEE, planAfterCredits, planTier, seedWorkers, sortWorkers, serveability, serveabilityAtPoint, workPhotoLimit, type Worker } from "./shared/workers.js";
import { cityForPoint, findServiceCity, liveCityNames } from "./shared/service-cities.js";
import { deleteMedia, isOwnMedia, mediaEnabled, pruneMedia } from "./media.js";
import { WORKER_PLANS, workerPlanById } from "./shared/payments.js";
import { Channels } from "./channels.js";
import { config, razorpayTestKeysBlockedInProduction, razorpayTestModeInProduction } from "./config.js";
import { DisabledGateway, type Gateway, makeGateway, toPaise } from "./gateway.js";
import { ADMIN_RANK, type AdminDoc, type AdminRole, type PayoutDoc } from "./domain/docs.js";
import type {
  AuditDoc,
  BookingDoc,
  MetaDoc,
  NotificationDoc,
  PaymentDoc,
  UserDoc,
  WorkerDoc,
} from "./domain/docs.js";
import * as engine from "./domain/engine.js";
import { type CreateInput, type Effects, type Notice, type Outcome } from "./domain/engine.js";
import { HttpError, bad } from "./errors.js";
import { type Module, modules as allModules } from "./modules/index.js";
import { UsageMeter, reportError } from "./monitoring.js";
import { TrackedStore, Versions } from "./store/tracked.js";
import { newId } from "./security.js";
import { TtlCache } from "./store/cache.js";
import type { Coll, Store, Tx } from "./store/types.js";

export { HttpError };

const REFERRAL_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function referralCodeFor(seed: string): string {
  let h = 7;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  let out = "";
  for (let i = 0; i < 5; i += 1) {
    out += REFERRAL_ALPHABET[h % REFERRAL_ALPHABET.length];
    h = Math.floor(h / REFERRAL_ALPHABET.length) + 17 * (i + 1);
  }
  return `SAB${out}`;
}

const isData = (s: string) => s.startsWith("data:");
/** Images and audio are not stored yet, so inline data never leaves or enters the server. */
const workerContactDefaults = { phone: "", whatsapp: "", instagram: "", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true };
/** The team is told when a worker cancels this many accepted bookings inside the window. */
const WORKER_CANCEL_ALERT = 3;
const WORKER_CANCEL_WINDOW_DAYS = 7;

const withoutMedia = (w: Worker): Worker => {
  const contact = { ...workerContactDefaults, ...(w.contact ?? {}) };
  const apiWorker = { ...w };
  delete apiWorker.voiceIntro;
  return {
    ...apiWorker,
    photo: isData(w.photo) ? "" : w.photo,
    portfolio: (w.portfolio ?? []).filter((p) => !isData(p)),
    contact: isPro(w) ? contact : { ...contact, instagram: "", facebook: "" },
  };
};
/**
 * What a customer may see before a booking is confirmed: no phone or WhatsApp number. A worker's place is only ever
 * the area and city they chose, never an exact position. Social links and expanded portfolio are plan-gated.
 */
const noContact = (w: Worker): Worker => {
  const { dateOfBirth: _privateDateOfBirth, lat: _privateLat, lng: _privateLng, recentCancels: _privateCancels, ...publicWorker } = w;
  delete publicWorker.voiceIntro;
  return {
  ...publicWorker,
  // Public profiles only expose the active plan's photo allowance and social links.
  portfolio: w.portfolio.slice(0, workPhotoLimit(w)),
  contact: {
    ...workerContactDefaults,
    ...(w.contact ?? {}),
    phone: "",
    whatsapp: "",
    ...(isPro(w) ? {} : { instagram: "", facebook: "" }),
  },
  };
};

/** Live workers kept in memory. Loaded once, then topped up with only what changed. */
export class WorkerIndex {
  private items = new Map<string, WorkerDoc>();
  private loaded = false;
  private lastSeen = "";
  private refreshedAt = 0;
  private loading: Promise<void> | null = null;
  version = 0;
  constructor(
    private readonly store: Store,
    private readonly refreshMs = 60_000,
    private readonly clock: () => number = Date.now,
  ) {}

  private apply(w: WorkerDoc) {
    if (w.updatedAt > this.lastSeen) this.lastSeen = w.updatedAt;
    if (w.status === "Live") this.items.set(w.id, w);
    else this.items.delete(w.id);
    this.version += 1;
  }
  /** Used by this server right after it writes, so its own changes show at once. */
  upsert(w: WorkerDoc) {
    this.apply(w);
  }
  async ready(): Promise<void> {
    const stale = this.clock() - this.refreshedAt > this.refreshMs;
    if (this.loaded && !stale) return;
    this.loading ??= (async () => {
      try {
        const rows = await this.store.query<WorkerDoc>("workers", {
          where: this.loaded
            ? [["updatedAt", ">=", this.lastSeen]]
            : [["status", "==", "Live"]],
        });
        rows.forEach((w) => this.apply(w));
        this.loaded = true;
        this.refreshedAt = this.clock();
      } finally {
        this.loading = null;
      }
    })();
    await this.loading;
  }
  get(id: string) {
    return this.items.get(id);
  }
  all(): WorkerDoc[] {
    return [...this.items.values()];
  }
}

export type Actor = {
  userId: string;
  admin?: boolean;
  /** For staff: who they are in the audit log, for example "Asha <asha@example.com>". */
  label?: string;
  role?: AdminRole;
};
type Snapshot = {
  rev: number;
  user: ReturnType<typeof publicUser>;
  worker: Worker | null;
  bookings: unknown[];
  notifications: NotificationDoc[];
  payments: PaymentDoc[];
  referral: { code: string; credit: number; appliedCode: string; invited: UserDoc["invited"] };
  x: Record<string, unknown>;
};
export const publicUser = (u: UserDoc) => ({
  id: u.id,
  email: u.email,
  phone: u.phone,
  name: u.name,
  city: u.city,
  locality: u.locality,
});

export type PurchaseKind = "lead-pack" | "worker-pro" | "job-listing" | "worker-plan";
type PurchaseOpts = { days?: 7 | 30; planId?: string };
export type PaymentProof = { razorpay_order_id?: string | undefined; razorpay_payment_id?: string | undefined; razorpay_signature?: string | undefined };
type OrderMeta = { userId: string; kind: PurchaseKind; amount: number; days?: number; planId?: string; paymentId: string; used: boolean; fulfilled?: boolean; capturedPaymentId?: string };
/** Razorpay says "upi", "card", "netbanking" or "wallet". Keep what the person really used. */
/** Price tiers a worker adds ("20 to 50 people", from ₹10,000): a few, short, with a real price. */
const cleanTiers = (tiers: { label: string; from: number }[]) =>
  tiers
    .map((t) => ({ label: cleanText(t.label, 40), from: Math.round(Number(t.from)) }))
    .filter((t) => t.label.length >= 2 && Number.isFinite(t.from) && t.from >= 1 && t.from <= 1_000_000)
    .slice(0, 6);
const cleanJobPrices = (prices: Record<string, number>) =>
  Object.fromEntries(Object.entries(prices)
    .filter(([key, value]) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key) && Number.isSafeInteger(value) && value >= 1 && value <= 100_000)
    .slice(0, 4));
const realMethod = (razorpay: string, fallback: PaymentDoc["method"]): PaymentDoc["method"] =>
  ({ upi: "UPI", card: "Card", netbanking: "Netbanking", wallet: "Wallet" } as Record<string, PaymentDoc["method"]>)[razorpay] ?? fallback;

export class Core {
  /** Set by the fraud module. Throws when the person is blocked. */
  fraudScreen?: (userId: string, kind: "booking" | "payout") => Promise<void>;
  readonly workers: WorkerIndex;
  readonly usage: UsageMeter;
  private readonly userCache = new TtlCache<UserDoc>(config.serverless ? 3_000 : 120_000, 5000);
  private readonly settingsCache = new TtlCache<AdminSettings>(config.serverless ? 10_000 : 120_000, 2);
  // One-time settings migrations. Once seen as done in this process they are not read again (saves 2 reads per refresh).
  private bundlesMigrated = false;
  private visitsMigrated = false;
  private plansMigrated = false;
  private readonly snapshots = new TtlCache<Snapshot>(60_000, 500);
  /** The admin screens poll often; one build of their data is shared for a few seconds. */
  private readonly adminAreas = new Map<string, { ver: number; at: number; value: unknown }>();
  private readonly adminLoading = new Map<string, Promise<unknown>>();
  /** Forget the cached admin lists so the next call reads fresh data. Used after a staff action. */
  invalidateAdmin(only?: string) {
    if (only) this.adminAreas.delete(only);
    else this.adminAreas.clear();
  }
  /**
   * One part of the admin screens. It is read from the database again only when one of its collections
   * changed, and at most once every 20 seconds, so an open admin tab costs nothing while nothing happens.
   */
  private async area<T>(key: string, colls: readonly Coll[], load: () => Promise<T>): Promise<T> {
    const ver = this.versions.sum(colls);
    const hit = this.adminAreas.get(key);
    if (hit && (hit.ver === ver || Date.now() - hit.at < 20_000)) return hit.value as T;
    const running = this.adminLoading.get(key);
    if (running) return running as Promise<T>;
    const p = (async () => {
      const value = await load();
      this.adminAreas.set(key, { ver, at: Date.now(), value });
      return value;
    })().finally(() => this.adminLoading.delete(key));
    this.adminLoading.set(key, p);
    return p;
  }
  private lastRev = 0;

  readonly store: Store;
  private readonly versions = new Versions();
  /** Payments. Demo unless Razorpay keys are set; tests swap it. */
  gateway: Gateway = razorpayTestKeysBlockedInProduction
    ? new DisabledGateway("Payments are disabled: production is configured with Razorpay test credentials. Configure live credentials or explicitly enable temporary test mode.")
    : makeGateway(config.razorpay);
  /** Push, SMS and WhatsApp. */
  channels: Channels;

  constructor(
    rawStore: Store,
    readonly clock: () => string = () => new Date().toISOString(),
    readonly modules: Module[] = allModules,
  ) {
    this.store = new TrackedStore(rawStore, this.versions);
    this.workers = new WorkerIndex(this.store, config.serverless ? 15_000 : 60_000);
    this.usage = new UsageMeter(rawStore);
    this.channels = new Channels(
      (id) => this.user(id),
      async (userId, sub) => {
        const u = await this.store.get<UserDoc>("users", userId);
        if (u) await this.store.update("users", userId, { pushSubs: (u.pushSubs ?? []).filter((x) => x !== sub) });
        this.userCache.drop(userId);
      },
    );
  }

  /** Puts the sample workers in an empty database so the app is not blank on day one. */
  async init() {
    const any = await this.store.query<WorkerDoc>("workers", { limit: 1 });
    if (config.seedSample && any.length === 0) {
      const at = this.clock();
      for (const w of seedWorkers())
        await this.store.set<WorkerDoc>("workers", { ...withoutMedia(w), updatedAt: at });
    }
    if (!config.seedSample) await this.removeSampleWorkers();
    await this.workers.ready();
    await this.loadAdmins();
  }

  /**
   * Real launches must not show invented workers. Once, remove the sample workers nobody has claimed.
   * A sample worker that already has a booking is only taken offline (Suspended), so history stays whole.
   */
  private async removeSampleWorkers() {
    const done = await this.store.get<MetaDoc<boolean>>("meta", "sampleWorkersRemoved");
    if (done?.value) return;
    for (const sample of seedWorkers()) {
      const w = await this.store.get<WorkerDoc>("workers", sample.id);
      if (!w || w.ownerId !== sample.ownerId) continue; // already gone, or a real person took this id
      const used = await this.store.query<BookingDoc>("bookings", { where: [["workerId", "==", w.id]], limit: 1 });
      if (used.length === 0) await this.store.delete("workers", w.id);
      else if (w.status !== "Suspended") await this.store.update("workers", w.id, { status: "Suspended", accepting: false });
    }
    await this.store.set<MetaDoc<boolean>>("meta", { id: "sampleWorkersRemoved", value: true, updatedAt: this.clock() });
  }

  // ---------- settings ----------
  async settings(): Promise<AdminSettings> {
    const s = await this.settingsCache.get("s", async () => {
      const row = await this.store.get<MetaDoc<AdminSettings>>("meta", "settings");
      const value = { ...defaultAdminSettings(), ...(row?.value ?? {}) };
      const bundlesMigration = this.bundlesMigrated
        ? undefined
        : await this.store.get<MetaDoc<boolean>>("meta", "jobPostBundlesV1DefaultApplied");
      if (!this.bundlesMigrated && !bundlesMigration?.value) {
        // Replace old bundle quantities/descriptions once, retaining prices an admin has customized.
        const oldDefaultPrices: Record<string, number> = { starter: 199, growth: 499, pro: 999 };
        const savedPlans = row?.value?.jobPlans ?? [];
        value.jobPlans = defaultAdminSettings().jobPlans.map((plan) => {
          const saved = savedPlans.find((candidate) => candidate.id === plan.id);
          return {
            ...plan,
            price: saved && saved.price !== oldDefaultPrices[plan.id] ? saved.price : plan.price,
          };
        });
        if (row?.value) {
          await this.store.set<MetaDoc<AdminSettings>>("meta", {
            id: "settings",
            value,
            updatedAt: this.clock(),
          });
        }
        await this.store.set<MetaDoc<boolean>>("meta", {
          id: "jobPostBundlesV1DefaultApplied",
          value: true,
          updatedAt: this.clock(),
        });
      }
      this.bundlesMigrated = true;
      const migration = this.visitsMigrated
        ? undefined
        : await this.store.get<MetaDoc<boolean>>("meta", "newWorkerVisitsV3DefaultApplied");
      if (!this.visitsMigrated && !migration?.value) {
        // Migrate the previous default of five free visits to three only once.
        if (row?.value?.newWorkerVisits === 5) {
          value.newWorkerVisits = 3;
          await this.store.set<MetaDoc<AdminSettings>>("meta", {
            id: "settings",
            value,
            updatedAt: this.clock(),
          });
        }
        await this.store.set<MetaDoc<boolean>>("meta", {
          id: "newWorkerVisitsV3DefaultApplied",
          value: true,
          updatedAt: this.clock(),
        });
      }
      // Only a new worker's first customer is visit-charge free (was three). Applied once.
      if (!this.visitsMigrated && !(await this.store.get<MetaDoc<boolean>>("meta", "newWorkerVisitsV4DefaultApplied"))?.value) {
        if (value.newWorkerVisits === 3) {
          value.newWorkerVisits = 1;
          await this.store.set<MetaDoc<AdminSettings>>("meta", { id: "settings", value, updatedAt: this.clock() });
        }
        await this.store.set<MetaDoc<boolean>>("meta", { id: "newWorkerVisitsV4DefaultApplied", value: true, updatedAt: this.clock() });
      }
      this.visitsMigrated = true;
      // Business plans became Basic, Pro and Premium (monthly, with an applicant limit per job). Applied once.
      const plansMig = this.plansMigrated
        ? undefined
        : await this.store.get<MetaDoc<boolean>>("meta", "businessPlansV2DefaultApplied");
      if (!this.plansMigrated && !plansMig?.value) {
        value.jobPlans = defaultAdminSettings().jobPlans;
        if (row?.value) await this.store.set<MetaDoc<AdminSettings>>("meta", { id: "settings", value, updatedAt: this.clock() });
        await this.store.set<MetaDoc<boolean>>("meta", { id: "businessPlansV2DefaultApplied", value: true, updatedAt: this.clock() });
      }
      this.plansMigrated = true;
      // The visit charge goes to the worker 3 hours after the work is marked done, unless a problem is reported.
      value.confirmHours = Math.min(3, Math.max(1, value.confirmHours));
      // The accept window is ten minutes at most. Older saved values (15, 30) are read as 10.
      value.workerResponseMins = Math.min(10, Math.max(1, value.workerResponseMins));
      value.scheduledResponseMins = Math.min(10, Math.max(1, value.scheduledResponseMins));
      return value;
    });
    return s ?? defaultAdminSettings();
  }
  async saveSettings(patch: Partial<AdminSettings>, actor: string): Promise<AdminSettings> {
    const prev = await this.settings();
    const next = { ...prev, ...patch };
    await this.store.set<MetaDoc<AdminSettings>>("meta", {
      id: "settings",
      value: next,
      updatedAt: this.clock(),
    });
    this.settingsCache.put("s", next);
    this.invalidateAdmin();
    const { zones, ...others } = patch;
    if (Object.keys(others).length) await this.audit(actor, `Settings changed: ${Object.keys(others).join(", ")}`);
    if (zones) {
      const before = new Map((prev.zones ?? []).map((z) => [z.id, z]));
      for (const z of zones) {
        const old = before.get(z.id);
        if (!old || old.open !== z.open || old.note !== z.note)
          await this.audit(actor, `${z.open ? "Opened" : "Paused"} ${describeZone(z)}${z.note ? ` (${z.note})` : ""}`);
        before.delete(z.id);
      }
      for (const z of before.values()) await this.audit(actor, `Removed rule: ${describeZone(z)}`);
    }
    return next;
  }
  async audit(actor: string, action: string) {
    await this.store.set<AuditDoc>("audit", { id: newId("a"), at: this.clock(), actor, action });
    this.invalidateAdmin("audit");
  }

  // ---------- staff accounts ----------
  /** Staff who may sign in, by email. Kept in memory and re-read once a minute, so a removal reaches every server quickly. */
  private roster = new Map<string, AdminDoc>();
  private sweeps = 0;
  async loadAdmins() {
    const rows = await this.store.query<AdminDoc>("admins", { limit: 100 });
    this.roster = new Map(rows.map((a) => [a.email, a]));
  }
  /** The staff record for an email, counting the owners named in ADMIN_EMAILS. */
  adminFor(email: string): AdminDoc | undefined {
    const e = email.toLowerCase();
    const row = this.roster.get(e);
    if (config.adminEmails.includes(e))
      return { id: e, email: e, name: row?.name ?? e, role: "owner", active: true, addedBy: "ADMIN_EMAILS", addedAt: row?.addedAt ?? "", lastLoginAt: row?.lastLoginAt ?? "" };
    return row?.active ? row : undefined;
  }
  adminList(): AdminDoc[] {
    const listed = new Map(this.roster);
    for (const e of config.adminEmails) if (!listed.has(e)) listed.set(e, this.adminFor(e)!);
    return [...listed.values()].map((a) => this.adminFor(a.email) ?? a).sort((a, b) => ADMIN_RANK[b.role] - ADMIN_RANK[a.role] || a.email.localeCompare(b.email));
  }
  async adminSignedIn(email: string, name: string) {
    const e = email.toLowerCase();
    const row = this.roster.get(e);
    const next: AdminDoc = {
      id: e, email: e, name: name || row?.name || e, role: row?.role ?? "owner", active: row?.active ?? true,
      addedBy: row?.addedBy ?? "ADMIN_EMAILS", addedAt: row?.addedAt ?? this.clock(), lastLoginAt: this.clock(),
    };
    await this.store.set<AdminDoc>("admins", next);
    this.roster.set(e, next);
    await this.audit(`${next.name} <${e}>`, "Signed in to the admin area");
  }
  async addAdmin(email: string, name: string, role: AdminRole, by: string) {
    const e = email.toLowerCase();
    const have = this.roster.get(e);
    const next: AdminDoc = { id: e, email: e, name: cleanText(name, 60) || have?.name || e, role, active: true, addedBy: have?.addedBy ?? by, addedAt: have?.addedAt ?? this.clock(), lastLoginAt: have?.lastLoginAt ?? "" };
    await this.store.set<AdminDoc>("admins", next);
    this.roster.set(e, next);
    await this.audit(by, `${have ? "Updated" : "Added"} staff ${e} as ${role}`);
  }
  async setAdminActive(email: string, active: boolean, by: string) {
    const e = email.toLowerCase();
    const have = this.roster.get(e);
    if (!have) bad("Staff account not found.", 404);
    if (config.adminEmails.includes(e)) bad("This owner is set in ADMIN_EMAILS. Change it there.", 409);
    if (!active && have!.role === "owner" && this.adminList().filter((a) => a.role === "owner" && a.active).length <= 1) bad("There must be at least one owner.", 409);
    await this.store.update("admins", e, { active });
    this.roster.set(e, { ...have!, active });
    await this.audit(by, `${active ? "Re-enabled" : "Removed"} staff ${e}`);
  }

  // ---------- users ----------
  async user(id: string): Promise<UserDoc | undefined> {
    return this.userCache.get(id, () => this.store.get<UserDoc>("users", id));
  }
  async mustUser(id: string): Promise<UserDoc> {
    return (await this.user(id)) ?? bad("Please sign in again.", 401);
  }
  /** Finds or creates the person for a checked sign-in (Google or email and password). */
  async loginIdentity(who: { uid: string; email: string; name: string }): Promise<UserDoc> {
    const [found] = await this.store.query<UserDoc>("users", { where: [["email", "==", who.email]], limit: 1 });
    if (found) {
      if (found.authUid !== who.uid) {
        await this.store.update("users", found.id, { authUid: who.uid });
        this.userCache.drop(found.id);
      }
      return found;
    }
    const at = this.clock();
    const id = newId("u");
    const user: UserDoc = {
      id,
      email: who.email,
      authUid: who.uid,
      phone: "",
      name: cleanText(who.name, 60),
      city: "",
      locality: "",
      status: "Active",
      workerId: "",
      referralCode: referralCodeFor(`${who.email}|${id}`),
      referralCredit: 0,
      referralApplied: "",
      referralRewarded: false,
      invited: [],
      verified: false,
      roleLabel: "",
      note: "",
      createdAt: at,
      updatedAt: at,
      rev: Date.now(),
    };
    await this.store.set("users", user);
    this.userCache.drop(id);
    return user;
  }
  /** Moves a person's version forward so their screens know to fetch again. */
  /** Public name for bump: tell these people's screens to fetch again. */
  touch(userIds: Iterable<string>) {
    return this.bump(userIds);
  }
  private async bump(userIds: Iterable<string>) {
    for (const id of new Set(userIds)) {
      if (!id || id === "seed") continue;
      // Revisions are shared across serverless instances. Never calculate one from this
      // instance's short-lived user cache: another instance may already have advanced it.
      const current = await this.store.get<UserDoc>("users", id);
      const prev = current?.rev ?? 0;
      this.lastRev = Math.max(this.lastRev + 1, Date.now());
      const rev = Math.max(prev + 1, this.lastRev);
      try {
        await this.store.update("users", id, { rev });
      } catch {
        this.userCache.drop(id);
        continue; // the person was removed
      }
      if (current) {
        const next = { ...current, rev };
        this.userCache.put(id, next);
      } else {
        this.userCache.drop(id);
      }
    }
  }
  async updateProfile(id: string, patch: { name?: string | undefined; city?: string | undefined; locality?: string | undefined; phone?: string | undefined }) {
    const clean: Record<string, string> = {};
    const cur = await this.mustUser(id);
    const nextName = patch.name === undefined ? cur.name : cleanText(patch.name, 60);
    const nameChanged = Boolean(nextName && nextName !== cur.name);
    // The name is the one on the worker's government ID. Once the ID is on file only support can change it.
    if (nameChanged && cur.workerId && (await this.store.get("verifications", id)))
      throw new HttpError(409, "Your name is linked to your government ID and cannot be changed here. Please contact support.");
    if (nameChanged) clean["name"] = nextName;
    if (patch.city !== undefined) clean["city"] = cleanText(patch.city, 40);
    if (patch.locality !== undefined) clean["locality"] = cleanText(patch.locality, 60);
    if (patch.phone !== undefined) clean["phone"] = patch.phone.replace(/\D/g, "").slice(-10);
    await this.store.update("users", id, { ...clean, updatedAt: this.clock() });

    // Keep account and worker names in sync. A previously approved ID check is invalid
    // after a legal/profile name change, so require a fresh manual ID review.
    if (nameChanged && cur.workerId) {
      const worker = await this.store.get<WorkerDoc>("workers", cur.workerId);
      if (worker) {
        const updatedWorker: WorkerDoc = { ...worker, name: nextName, verified: false, updatedAt: this.clock() };
        await this.store.set("workers", updatedWorker);
        this.workers.upsert(updatedWorker);
        const verification = await this.store.get<{ id: string; status: "Submitted" | "Approved" | "Rejected"; note: string; submittedAt: string; decidedAt: string; decidedBy: string }>("verifications", id);
        if (verification && (verification.status === "Submitted" || verification.status === "Approved")) {
          await this.store.update("verifications", id, {
            status: "Rejected",
            note: "Profile name changed. Submit a new ID verification request using the updated name.",
            decidedAt: this.clock(),
            decidedBy: "System",
          });
        }
      }
    }
    this.userCache.drop(id);
    await this.bump([id]);
    return publicUser(await this.mustUser(id));
  }
  /**
   * Support only. A worker whose government ID is on file cannot change their own name (it must match the ID), so support does it.
   * If the ID on file still matches the new name (a capital letter, a space), it stays. If it no longer matches, the ID and its
   * photo are cleared, the verified tick is removed, and the worker is asked to give the ID again.
   */
  /** Staff can correct public-facing worker profile text only. */
  async updateWorkerProfile(
    userId: string,
    patch: { name?: string | undefined; city?: string | undefined; area?: string | undefined; trade?: string | undefined; headline?: string | undefined; bio?: string | undefined; skills?: string[] | undefined; languages?: string[] | undefined },
    rawReason: string, adminId: string, actor: string,
  ) {
    const reason = cleanText(rawReason, 500);
    if (reason.length < 10) bad("Enter a reason of at least 10 characters.");
    const clean: Record<string, unknown> = {};
    if (patch.name !== undefined) { const v = cleanText(patch.name, 60); if (v.length < 2) bad("Enter the worker's full name."); clean["name"] = v; }
    if (patch.city !== undefined) clean["city"] = cleanText(patch.city, 40);
    if (patch.area !== undefined) clean["area"] = cleanText(patch.area, 60);
    if (patch.trade !== undefined) clean["trade"] = patch.trade;
    if (patch.headline !== undefined) clean["headline"] = cleanText(patch.headline, 100);
    if (patch.bio !== undefined) clean["bio"] = cleanText(patch.bio, 600);
    if (patch.skills !== undefined) clean["skills"] = patch.skills.map((v) => cleanText(v, 40));
    if (patch.languages !== undefined) clean["languages"] = patch.languages.map((v) => cleanText(v, 30));
    if (!Object.keys(clean).length) bad("Change at least one profile field.");
    const at = this.clock();
    const result = await this.store.tx(async (tx) => {
      const user = await tx.get<UserDoc>("users", userId);
      if (!user) bad("User not found.", 404);
      if (!user.workerId) bad("This account does not have a worker profile.", 404);
      const worker = await tx.get<WorkerDoc>("workers", user.workerId);
      if (!worker) bad("Worker profile not found.", 404);
      const nextUser: Partial<UserDoc> = { updatedAt: at };
      const nextWorker = { ...worker, updatedAt: at } as WorkerDoc;
      const entries: AuditDoc[] = [];
      for (const field of Object.keys(clean)) {
        const newValue = clean[field];
        let oldValue: unknown;
        if (field === "name") { oldValue = user.name; nextUser.name = String(newValue); nextWorker.name = String(newValue); }
        else if (field === "city") { oldValue = worker.city; nextUser.city = String(newValue); nextWorker.city = String(newValue); }
        else if (field === "area") { oldValue = worker.area; nextUser.locality = String(newValue); nextWorker.area = String(newValue); }
        else { oldValue = (worker as unknown as Record<string, unknown>)[field]; (nextWorker as unknown as Record<string, unknown>)[field] = newValue; }
        if (JSON.stringify(oldValue) === JSON.stringify(newValue)) continue;
        entries.push({ id: newId("a"), at, actor, action: `Edited worker profile field ${field} for ${userId}`, adminId, targetUserId: userId, field, oldValue, newValue, reason });
      }
      if (!entries.length) bad("The profile already has these values.", 409);
      await tx.update("users", userId, nextUser as unknown as Record<string, unknown>);
      await tx.set("workers", nextWorker);
      for (const entry of entries) await tx.set("audit", entry);
      return { worker: nextWorker, auditEntries: entries.length };
    });
    this.userCache.drop(userId);
    this.workers.upsert(result.worker);
    await this.bump([userId]);
    this.invalidateAdmin("workers");
    this.invalidateAdmin("audit");
    return result;
  }

  /**
   * Staff changes a worker's starting prices, working hours, a photo or lead credits. Every field that really changes
   * gets its own audit row with the reason. Money (wallet, withdrawals, refunds) is never touched here.
   */
  async staffEditWorker(
    workerId: string,
    change: {
      jobPrices?: Record<string, number> | undefined;
      workingDays?: string | undefined;
      hours?: string | undefined;
      removePhoto?: boolean | undefined;
      removePortfolioAt?: number | undefined;
      leadCreditsDelta?: number | undefined;
    },
    rawReason: string, adminId: string, actor: string,
  ) {
    const reason = cleanText(rawReason, 500);
    if (reason.length < 10) bad("Enter a reason of at least 10 characters.");
    const at = this.clock();
    const result = await this.store.tx(async (tx) => {
      const worker = await tx.get<WorkerDoc>("workers", workerId);
      if (!worker) return bad("Worker profile not found.", 404);
      const next = { ...worker, updatedAt: at } as WorkerDoc;
      const entries: AuditDoc[] = [];
      let photoRemoved = false;
      const record = (field: string, oldValue: unknown, newValue: unknown) => {
        if (JSON.stringify(oldValue) === JSON.stringify(newValue)) return;
        entries.push({ id: newId("a"), at, actor, action: `Edited worker ${field} for ${worker.ownerId}`, adminId, targetUserId: worker.ownerId, field, oldValue, newValue, reason } as AuditDoc);
      };
      if (change.jobPrices !== undefined) {
        const v = cleanJobPrices(change.jobPrices);
        record("jobPrices", worker.jobPrices ?? {}, v);
        next.jobPrices = v;
      }
      if (change.workingDays !== undefined) {
        const v = cleanText(change.workingDays, 40);
        if (!v) bad("Choose the working days.");
        record("workingDays", worker.workingDays, v);
        next.workingDays = v;
      }
      if (change.hours !== undefined) {
        const v = cleanText(change.hours, 40);
        if (!isValidHours(v)) bad("Working hours must look like 9 AM – 7 PM (between 5 AM and 11 PM), or Any time (call first).");
        record("hours", worker.hours, v);
        next.hours = v;
      }
      if (change.removePhoto) {
        if (!worker.photo) bad("This worker has no profile photo.", 409);
        // The photo itself is not copied into the log.
        record("photo", "had a profile photo", "removed by staff");
        next.photo = "";
        photoRemoved = true;
      }
      if (change.removePortfolioAt !== undefined) {
        const list = worker.portfolio ?? [];
        if (!Number.isInteger(change.removePortfolioAt) || change.removePortfolioAt < 0 || change.removePortfolioAt >= list.length) bad("That work photo does not exist.", 404);
        record("portfolio", `work photo ${change.removePortfolioAt + 1} of ${list.length}`, "removed by staff");
        next.portfolio = list.filter((_, i) => i !== change.removePortfolioAt);
        photoRemoved = true;
      }
      if (change.leadCreditsDelta !== undefined) {
        const v = Math.max(0, (worker.leadCredits ?? 0) + change.leadCreditsDelta);
        record("leadCredits", worker.leadCredits ?? 0, v);
        next.leadCredits = v;
      }
      if (!entries.length) bad("Nothing changed.", 409);
      await tx.set("workers", next);
      for (const entry of entries) await tx.set("audit", entry);
      return { worker: next, auditEntries: entries.length, photoRemoved };
    });
    this.workers.upsert(result.worker);
    await this.bump([result.worker.ownerId]);
    this.invalidateAdmin("workers");
    this.invalidateAdmin("audit");
    if (result.photoRemoved)
      await this.notify(result.worker.ownerId, { userId: result.worker.ownerId, kind: "worker", title: "A photo was removed from your profile", text: "Our team removed a photo that did not follow the rules. You can add a new one from your worker page.", to: "/worker" });
    return { auditEntries: result.auditEntries };
  }

  /**
   * Staff change the number customers reach a worker on, or the number on the worker's account. Owners only, with a reason.
   * The new number must be a real mobile number that no one else uses, one change per worker per day, and the worker is told.
   * The log keeps both numbers masked.
   */
  async staffChangeWorkerPhone(
    workerId: string, target: "listedPhone" | "accountPhone", rawPhone: string, rawReason: string, adminId: string, actor: string,
  ) {
    const reason = cleanText(rawReason, 500);
    if (reason.length < 10) bad("Enter a reason of at least 10 characters.");
    const phone = normalizeIndianMobile(rawPhone);
    if (!phone || !/^[6-9]\d{9}$/.test(phone)) bad("Enter a valid 10-digit Indian mobile number.");
    const maskOf = (n: string) => (n.length >= 6 ? `${n.slice(0, 2)}${"•".repeat(n.length - 5)}${n.slice(-3)}` : "•••");
    const w0 = await this.store.get<WorkerDoc>("workers", workerId);
    if (!w0) return bad("Worker not found.", 404);
    const metaId = `phonechg_${w0.id}`.slice(0, 200);
    const last = await this.store.get<MetaDoc<{ at: string }>>("meta", metaId);
    if (last && Date.parse(this.clock()) - Date.parse(last.value.at) < 86_400_000)
      bad("A phone number was already changed for this worker in the last 24 hours. Try again tomorrow.", 429);
    const sameNumber = await this.store.query<UserDoc>("users", { where: [["phone", "==", phone]], limit: 3 });
    if (sameNumber.some((u) => u.id !== w0.ownerId)) bad("This number is already on another account.", 409);
    await this.workers.ready();
    if (this.workers.all().some((x) => x.id !== w0.id && (x.contact?.phone === phone || x.contact?.whatsapp === phone)))
      bad("Another worker already lists this number.", 409);
    const at = this.clock();
    const result = await this.store.tx(async (tx) => {
      const worker = await tx.get<WorkerDoc>("workers", workerId);
      const user = worker ? await tx.get<UserDoc>("users", worker.ownerId) : null;
      if (!worker || !user) return bad("Worker not found.", 404);
      const entries: AuditDoc[] = [];
      const record = (field: string, oldValue: string, newValue: string) =>
        entries.push({ id: newId("a"), at, actor, action: `Changed worker ${field} for ${worker.ownerId}`, adminId, targetUserId: worker.ownerId, field, oldValue: maskOf(oldValue), newValue: maskOf(newValue), reason } as AuditDoc);
      const next = { ...worker, updatedAt: at } as WorkerDoc;
      if (target === "listedPhone") {
        const old = worker.contact?.phone ?? "";
        if (old === phone) bad("This is already the number on file.", 409);
        record("contactPhone", old, phone);
        next.contact = { ...worker.contact, phone };
        // A WhatsApp number that was the same as the old phone moves with it.
        if (worker.contact?.whatsapp && worker.contact.whatsapp === old) {
          record("contactWhatsapp", old, phone);
          next.contact = { ...next.contact, whatsapp: phone };
        }
        await tx.set("workers", next);
      } else {
        if (user.phone === phone) bad("This is already the number on file.", 409);
        record("accountPhone", user.phone, phone);
        await tx.update("users", user.id, { phone, updatedAt: at } as unknown as Record<string, unknown>);
      }
      for (const entry of entries) await tx.set("audit", entry);
      await tx.set<MetaDoc<{ at: string }>>("meta", { id: metaId, value: { at }, updatedAt: at });
      return { worker: next, ownerId: worker.ownerId };
    });
    this.userCache.drop(result.ownerId);
    this.workers.upsert(result.worker);
    await this.bump([result.ownerId]);
    this.invalidateAdmin("workers");
    this.invalidateAdmin("audit");
    await this.notify(result.ownerId, {
      userId: result.ownerId, kind: "worker", title: "Your phone number was changed",
      text: `Our team changed your ${target === "listedPhone" ? "contact number" : "account phone"} to a number ending in ${phone.slice(-3)}. If this was not you, please contact support now.`,
      to: "/worker",
    });
    return { ok: true };
  }

  async renameByStaff(id: string, rawName: string, rawReason: string, by: string) {
    const name = cleanText(rawName, 60);
    const reason = cleanText(rawReason, 200);
    if (name.length < 2) bad("Enter the full name.");
    if (reason.length < 3) bad("Write the reason for the change.");
    const cur = await this.mustUser(id);
    if (name === cur.name) bad("That is already the name.", 409);
    await this.store.update("users", id, { name, updatedAt: this.clock() });
    let idCleared = false;
    if (cur.workerId) {
      const worker = await this.store.get<WorkerDoc>("workers", cur.workerId);
      const v = await this.store.get<{ id: string; nameOnId: string }>("verifications", id);
      const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (v && norm(v.nameOnId) !== norm(name)) {
        await this.store.delete("verifications", id);
        await this.store.delete("verificationImages", id);
        await this.store.delete("verificationSelfies", id);
        idCleared = true;
      }
      if (worker) {
        const next: WorkerDoc = { ...worker, name, verified: idCleared ? false : worker.verified, updatedAt: this.clock() };
        await this.store.set("workers", next);
        this.workers.upsert(next);
      }
    }
    this.userCache.drop(id);
    await this.audit(by, `Changed the name of ${cur.name} to ${name}. Reason: ${reason}${idCleared ? ". The ID on file did not match the new name, so it was cleared" : ""}`);
    await this.notify(id, {
      userId: id,
      kind: "system",
      title: idCleared ? "Your name was changed. Please give your ID again" : "Your name was changed",
      text: idCleared ? `Support changed your name to ${name}. Open your worker page and give your ID again with this name.` : `Support changed your name to ${name}.`,
      to: cur.workerId ? "/worker" : "/profile",
    });
    await this.bump([id]);
    return { name, idCleared };
  }
  async applyReferral(userId: string, rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    const settings = await this.settings();
    const me = await this.mustUser(userId);
    if (!/^SAB[A-Z0-9]{5}$/.test(code)) bad("That code does not look right.");
    if (me.referralApplied) bad("You have already used a code.");
    if (code === me.referralCode) bad("You cannot use your own code.");
    const [owner] = await this.store.query<UserDoc>("users", { where: [["referralCode", "==", code]], limit: 1 });
    if (!owner) bad("No one has this code.");
    await this.store.update("users", userId, {
      referralApplied: code,
      referralCredit: me.referralCredit + settings.referralCredit,
    });
    this.userCache.drop(userId);
    await this.notify(userId, {
      userId,
      kind: "payment",
      title: `₹${settings.referralCredit} credit added`,
      text: "It is taken off the platform charge on your next booking.",
      to: "/profile",
    });
    await this.bump([userId]);
  }

  // ---------- notifications ----------
  private notice(n: Notice, at: string): NotificationDoc {
    return { id: newId("n"), at, read: false, ...n };
  }
  /**
   * "Missed job" messages: one per worker per customer per day, and at most MISSED_PER_DAY for a worker in a day, so
   * many accounts cannot flood someone. Read and write share one transaction, so two requests cannot both send.
   */
  private async notifyMissed(workers: WorkerDoc[], customerId: string) {
    const MISSED_PER_DAY = 3;
    const at = this.clock();
    const day = new Date(Date.parse(at) + 19_800_000).toISOString().slice(0, 10); // India date
    // Hashed: the worker receives these values, and they must not show who the customer is.
    const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 32);
    for (const w of workers) {
      try {
        if (!w.ownerId) continue;
        const n: Notice = { userId: w.ownerId, kind: "worker", title: "You missed 1 job", text: "You missed 1 job because you have 0 customers left. Upgrade now.", to: "/worker?tab=pro" };
        const from = hash(`${w.id}|${customerId}|${day}`);
        const sent = await this.store.tx(async (tx) => {
          const fresh = await tx.get<WorkerDoc>("workers", w.id);
          if (!fresh || fresh.leadCredits >= 1) return false;
          const ids = Array.from({ length: MISSED_PER_DAY }, (_, i) => `n_missed_${hash(`${w.id}|${day}|${i}`)}`);
          const slots = await Promise.all(ids.map((id) => tx.get<NotificationDoc & { from?: string }>("notifications", id)));
          const free = slots.findIndex((slot) => !slot);
          if (free < 0 || slots.some((slot) => slot?.from === from)) return false;
          await tx.set("notifications", { ...this.notice(n, at), id: ids[free]!, from });
          return true;
        });
        if (!sent) continue;
        await this.bump([w.ownerId]);
        this.channels.deliver(n);
      } catch (e) {
        reportError(e, { where: "notifyMissed", workerId: w.id });
      }
    }
  }
  /**
   * The customer's screen hides workers with 0 customers, so when nobody is left to show it reports the try here.
   * Nothing is booked or charged, and the answer never says who (if anyone) was told.
   */
  async reportMissed(userId: string, req: { workerId?: string | undefined; trade?: string | undefined; city: string; area: string; lat?: number | undefined; lng?: number | undefined; date: string; time: string; urgent: boolean }) {
    const user = await this.user(userId);
    if (!user || user.status !== "Active") return;
    const settings = await this.settings();
    await this.workers.ready();
    const at = this.clock();
    // Everything a real request needs, apart from the customer count.
    const fitting = this.workers.all().filter((w) => {
      if (req.workerId ? w.id !== req.workerId : w.trade !== req.trade) return false;
      if ([w.contact?.phone ?? "", w.contact?.whatsapp ?? ""].some((p) => normalizeIndianMobile(p) === user.phone)) return false;
      const pinned = req.lat !== undefined && req.lng !== undefined;
      if (!pinned && w.city.trim().toLowerCase() !== req.city.trim().toLowerCase()) return false;
      const input = { city: req.city, area: req.area, address: "Not given yet", lat: req.lat ?? w.lat ?? 0, lng: req.lng ?? w.lng ?? 0, estimate: 0 };
      if (engine.bookingProblem({ ...w, leadCredits: 1 }, userId, input, settings, false)) return false;
      if (engine.scheduleProblem(w, { date: req.date, time: req.time, urgent: req.urgent, at })) return false;
      return [{ city: req.city, area: req.area }, { city: w.city, area: w.area }].every((place) => zoneDecision(settings.zones ?? [], settings.openByDefault ?? true, place, w.trade).open);
    });
    // An urgent report says nobody can take the job. If someone with customers left fits, that is not so: tell no one.
    if (!req.workerId && fitting.some((w) => w.leadCredits >= 1)) return;
    await this.notifyMissed(fitting.filter((w) => w.leadCredits < 1), userId);
  }

  async notify(userId: string, n: Notice) {
    const account = await this.user(userId);
    if (account?.deletionStatus === "pending deletion") return;
    await this.store.set("notifications", this.notice({ ...n, userId }, this.clock()));
    this.channels.deliver({ ...n, userId });
  }
  async markRead(userId: string, ids: string[] | "all") {
    const rows = await this.store.query<NotificationDoc>("notifications", {
      where: [["userId", "==", userId], ["read", "==", false]],
      limit: 100,
    });
    const hit = rows.filter((n) => ids === "all" || ids.includes(n.id));
    await Promise.all(hit.map((n) => this.store.update("notifications", n.id, { read: true })));
    if (hit.length) await this.bump([userId]);
  }

  // ---------- workers ----------
  async listWorkers(f: { city?: string | undefined; trade?: string | undefined; lat?: number | undefined; lng?: number | undefined }): Promise<{ version: number; items: (Worker & { matchDistanceKm?: number | undefined; matchKind?: "local" | "outstation" | undefined; matchMinOrder?: number | undefined })[]; matchingCount: number }> {
    await this.workers.ready();
    const city = f.city?.toLowerCase();
    const hasPoint = typeof f.lat === "number" && typeof f.lng === "number" &&
      Number.isFinite(f.lat) && Number.isFinite(f.lng);
    const base = this.workers.all().filter((w) =>
      w.accepting && w.leadCredits >= 1 && (!f.trade || w.trade === f.trade) &&
      (hasPoint || !city || w.city.trim().toLowerCase() === city.trim() || w.travel?.mode === "nearby" || w.travel?.mode === "anywhere")
    );
    const matches = hasPoint
      ? base.map((worker) => ({
          worker,
          fit: serveabilityAtPoint(worker, { lat: f.lat!, lng: f.lng! }, 0, f.city ?? "", ""),
        })).filter(({ fit }) => fit.ok)
      : base.map((worker) => ({ worker, fit: serveability(worker, f.city ?? worker.city, 0) }))
          .filter(({ fit }) => fit.ok);
    const ranked = matches
      .sort((a, b) => (a.fit.distanceKm ?? Number.POSITIVE_INFINITY) - (b.fit.distanceKm ?? Number.POSITIVE_INFINITY))
      .map(({ worker, fit }) => ({
        ...noContact(withoutMedia(worker)),
        ...(hasPoint && typeof fit.distanceKm === "number" ? { matchDistanceKm: Math.round(fit.distanceKm) } : {}),
        ...(fit.kind !== "none" ? { matchKind: fit.kind } : {}),
        ...(fit.minOrder > 0 ? { matchMinOrder: fit.minOrder } : {}),
      }));
    const matchingCount = ranked.length;
    return { version: this.workers.version, items: ranked, matchingCount };
  }
  /** Minimal public fields for canonical worker URLs in the XML sitemap. */
  async publicWorkersForSitemap(): Promise<Pick<Worker, "id" | "name" | "trade" | "city">[]> {
    await this.workers.ready();
    return this.workers.all().map((worker) => ({ id: worker.id, name: worker.name, trade: worker.trade, city: worker.city }));
  }
  /** One worker. Phone and social links only reach the owner, or a customer with a paid booking. */
  async workerFor(id: string, viewerId: string | null): Promise<Worker | undefined> {
    await this.workers.ready();
    const w = this.workers.get(id) ?? (await this.store.get<WorkerDoc>("workers", id));
    if (!w) return undefined;
    const mine = viewerId !== null && w.ownerId === viewerId;
    if (w.status !== "Live" && !mine) return undefined;
    if (mine) return withoutMedia(w);
    const rows = viewerId
      ? await this.store.query<BookingDoc>("bookings", {
          where: [["customerId", "==", viewerId], ["workerId", "==", id]],
          limit: 100,
        })
      : [];
    const activeBooking = rows.some((b) =>
      ["Confirmed", "Quote sent", "In progress", "Awaiting confirmation"].includes(b.status),
    );
    // Date of birth and verification material are private for every non-owner, including
    // customers with an active booking. A confirmed booking only unlocks contact numbers.
    const publicView = noContact(withoutMedia(w));
    if (!activeBooking || viewerId === null) return publicView;
    return {
      ...publicView,
      contact: { ...publicView.contact, phone: w.contact?.phone ?? "", whatsapp: w.contact?.whatsapp ?? "" },
    };
  }
  async saveWorker(userId: string, incoming: Partial<Worker>): Promise<Worker> {
    const user = await this.mustUser(userId);
    const settings = await this.settings();
    const existing = user.workerId ? await this.store.get<WorkerDoc>("workers", user.workerId) : undefined;
    const at = this.clock();
    const text = (v: string | undefined, n: number, keep = "") => (v === undefined ? keep : cleanText(v, n));
    const base: Worker =
      existing ??
      ({
        ...seedWorkers()[0]!,
        id: newId("w"),
        rating: 0,
        reviews: 0,
        jobsDone: 0,
        verified: false,
        proUntil: "",
        photo: "",
        portfolio: [],
        busyDates: [],
        busyUntil: "",
        serviceAreas: [],
        leadCredits: settings.freeLeads,
        createdAt: at,
        source: "user",
      } satisfies Worker);
    const status: Worker["status"] = !existing
      ? settings.requireWorkerReview ? "Pending review" : "Live"
      : existing.status === "Rejected" ? "Pending review" : existing.status;
    const pro = isPro(base);
    const media = mediaEnabled();
    // Only files this person uploaded through the server count. Anything else (links, inline data) is ignored.
    const photo =
      !media || incoming.photo === undefined
        ? base.photo
        : incoming.photo === "" || isOwnMedia(incoming.photo, userId)
          ? incoming.photo
          : base.photo;
    const portfolio =
      !media || incoming.portfolio === undefined
        ? base.portfolio
        : [...new Set(incoming.portfolio.filter((u) => isOwnMedia(u, userId)))].slice(0, workPhotoLimit(base));
    // A profile photo is compulsory: customers should see who is coming to their door.
    if (media && (!existing || incoming.photo !== undefined) && !photo)
      throw new HttpError(400, "Add your profile photo. It is required so customers can trust who is coming.");
    const rawContact = { ...workerContactDefaults, ...(base.contact ?? {}), ...(incoming.contact ?? {}) };
    const workerLat = incoming.lat ?? base.lat;
    const workerLng = incoming.lng ?? base.lng;
    if ((workerLat === undefined) !== (workerLng === undefined) ||
        (workerLat !== undefined && !engine.validPin(workerLat, workerLng))) {
      throw new HttpError(400, "Choose a valid location pin in India.");
    }
    const travel = {
      ...(base.travel ?? { mode: "local" as const, localRadiusKm: 10, maxTripKm: 0, minOutstationOrder: 0, outstationNote: "" }),
      ...(incoming.travel ?? {}),
    };
    if (!Number.isInteger(travel.localRadiusKm) || travel.localRadiusKm < 1 || travel.localRadiusKm > 200)
      throw new HttpError(400, "Enter a distance between 1 and 200 km");
    // City rules: a worker belongs to the live city their pin is in, and their local distance stays inside that city.
    let workerCity = text(incoming.city, 40, base.city);
    const pinMoved = workerLat !== undefined && (workerLat !== base.lat || workerLng !== base.lng);
    const cityTyped = incoming.city !== undefined && incoming.city.trim().toLowerCase() !== (base.city ?? "").trim().toLowerCase();
    if (!existing || pinMoved || cityTyped) {
      if (workerLat === undefined || workerLng === undefined) throw new HttpError(400, "Place your location pin on the map.");
      const here = cityForPoint({ lat: workerLat, lng: workerLng });
      if (!here) throw new HttpError(400, `Your location is outside our live cities. We work in: ${liveCityNames()}.`);
      workerCity = here.city.name;
    }
    const cityCap = findServiceCity(workerCity)?.maxRadiusKm ?? 15;
    if (incoming.travel?.localRadiusKm !== undefined && incoming.travel.localRadiusKm > cityCap)
      throw new HttpError(400, `In ${workerCity}, choose a distance of up to ${cityCap} km from home.`);
    travel.localRadiusKm = Math.min(travel.localRadiusKm, cityCap);
    const dateOfBirth = incoming.dateOfBirth ?? base.dateOfBirth ?? "";
    if (incoming.dateOfBirth !== undefined) {
      const parsed = new Date(`${incoming.dateOfBirth}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(incoming.dateOfBirth) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== incoming.dateOfBirth)
        throw new HttpError(400, "Enter a valid date of birth.");
      const today = new Date(this.clock());
      const todayDay = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
      const birthDay = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
      const oldestAllowedDay = Date.UTC(today.getUTCFullYear() - 80, today.getUTCMonth(), today.getUTCDate());
      let age = today.getUTCFullYear() - parsed.getUTCFullYear();
      if (today.getUTCMonth() < parsed.getUTCMonth() || (today.getUTCMonth() === parsed.getUTCMonth() && today.getUTCDate() < parsed.getUTCDate())) age -= 1;
      if (birthDay > todayDay || birthDay < oldestAllowedDay || age > 80) throw new HttpError(400, "Enter a valid date of birth.");
      if (age < 18) throw new HttpError(400, "You must be 18 or older to register");
    }
    const record: WorkerDoc = withMediaKept(
      {
        ...base,
        dateOfBirth,
        photo,
        portfolio,
        // One name everywhere: the Google sign-in name is the worker name.
        name: user.name ? cleanText(user.name, 60) : text(incoming.name, 60, base.name),
        trade: incoming.trade ?? base.trade,
        headline: text(incoming.headline, 100, base.headline),
        bio: text(incoming.bio, 600, base.bio),
        city: workerCity,
        area: text(incoming.area, 60, base.area),
        ...(workerLat !== undefined && workerLng !== undefined ? { lat: workerLat, lng: workerLng } : {}),
        experienceYears: clampInt(incoming.experienceYears, 0, 60, base.experienceYears),
        languages: (incoming.languages ?? base.languages).slice(0, 8),
        skills: (incoming.skills ?? base.skills).map((s) => cleanText(s, 40)).slice(0, 30),
        // Kept only for work that is still on the list.
        workLevels: Object.fromEntries(
          Object.entries(incoming.workLevels ?? base.workLevels ?? {})
            .map(([name, level]) => [cleanText(name, 40), level] as const)
            .filter(([name]) => (incoming.skills ?? base.skills).some((s) => cleanText(s, 40) === name))
            .slice(0, 30),
        ),
        price: clampInt(incoming.price, 0, 100000, base.price),
        dayRate: clampInt(incoming.dayRate, 0, 100000, base.dayRate),
        responseMins: clampInt(incoming.responseMins, 1, 1440, base.responseMins),
        accepting: incoming.accepting ?? base.accepting,
        availableToday: incoming.availableToday ?? base.availableToday,
        workingDays: incoming.workingDays ?? base.workingDays,
        hours: incoming.hours ?? base.hours,
        busyDates: (incoming.busyDates ?? base.busyDates).slice(0, 120),
        busyUntil: incoming.busyUntil ?? base.busyUntil,
        serviceAreas: [...new Set((incoming.serviceAreas ?? base.serviceAreas).map((a) => cleanText(a, 30)).filter(Boolean))].slice(0, 15),
        acceptsUrgent: incoming.acceptsUrgent ?? base.acceptsUrgent,
        acceptsNight: incoming.acceptsNight ?? base.acceptsNight ?? false,
        // 0 or empty means "worked out by the platform". A number is the worker's own choice, kept within ₹100 to ₹500.
        visitFee: incoming.visitFee === undefined ? base.visitFee : incoming.visitFee <= 0 ? 0 : clampInt(incoming.visitFee, MIN_VISIT_FEE, MAX_VISIT_FEE, MIN_VISIT_FEE),
        priceTiers: incoming.priceTiers === undefined ? base.priceTiers : cleanTiers(incoming.priceTiers),
        jobPrices: incoming.jobPrices === undefined ? base.jobPrices : cleanJobPrices(incoming.jobPrices),
        travel,
        // Instagram and Facebook links are for Pro workers only.
        contact: pro ? rawContact : { ...rawContact, instagram: "", facebook: "" },
        notify: incoming.notify ?? base.notify,
        // These come from real work and payments, never from the form.
        id: base.id,
        ownerId: userId,
        status,
        reason: status === "Pending review" ? "" : (existing?.reason ?? ""),
      },
      at,
    );
    await this.store.set("workers", record);
    if (incoming.jobPrices !== undefined) {
      if (process.env["NODE_ENV"] === "production" && config.store !== "firestore") {
        throw new HttpError(503, "Starting prices cannot be confirmed because persistent Firestore storage is not enabled.");
      }
      const persisted = await this.store.get<WorkerDoc>("workers", record.id);
      const expected = JSON.stringify(Object.entries(record.jobPrices ?? {}).sort(([a], [b]) => a.localeCompare(b)));
      const actual = JSON.stringify(Object.entries(persisted?.jobPrices ?? {}).sort(([a], [b]) => a.localeCompare(b)));
      if (!persisted || expected !== actual) {
        throw new HttpError(503, "Starting prices could not be confirmed in persistent storage. Please try again.");
      }
    }
    this.workers.upsert(record);
    // Keep the account's default city aligned with the worker's service city. Public discovery
    // must not depend on a stale customer/account city after a worker edits their location.
    if (!existing || incoming.city !== undefined) {
      await this.store.update("users", userId, {
        ...(!existing ? { workerId: record.id } : {}),
        ...(incoming.city !== undefined ? { city: record.city } : {}),
      });
      this.userCache.drop(userId);
    }
    // Worker data is part of /sync, whose cache key is the user's rev. Advance it after
    // every worker save so the next sync cannot return a cached snapshot with old jobPrices.
    await this.bump([userId]);
    // Delete the files the worker removed, so storage stays small.
    const kept = new Set([record.photo, record.voiceIntro, ...record.portfolio]);
    // Legacy voice recordings stay retained even though the app no longer exposes or edits them.
    void deleteMedia([base.photo, ...base.portfolio].filter((u) => u && !kept.has(u)), userId);
    // Also remove anything else this person left in storage: earlier uploads that were never saved.
    void pruneMedia(userId, [...kept].filter((url): url is string => typeof url === "string" && Boolean(url)));
    // Saving an edit to a live profile needs no notification; a first submission, or one that goes back to review, does.
    if (!existing || status === "Pending review")
      await this.notify(userId, {
        userId,
        kind: "worker",
        title: existing ? "Worker profile saved" : "Worker profile submitted",
        text: status === "Pending review" ? "The team checks new profiles within a day." : "Your profile is live.",
        to: "/worker",
      });
    await this.bump([userId]);
    return withoutMedia(record);
  }
  private async ownWorker(userId: string): Promise<WorkerDoc> {
    const u = await this.mustUser(userId);
    const w = u.workerId ? await this.store.get<WorkerDoc>("workers", u.workerId) : undefined;
    return w ?? bad("Create your worker profile first.", 404);
  }
  private async patchWorker(w: WorkerDoc, patch: Partial<Worker>): Promise<WorkerDoc> {
    const next = { ...w, ...patch, updatedAt: this.clock() };
    await this.store.set("workers", next);
    this.workers.upsert(next);
    return next;
  }
  /** Parses saved plan pricing. A missing document means first-run defaults; malformed data fails closed. */
  private normalizeWorkerPlanPricing(saved?: WorkerPlanPricingConfig): WorkerPlanPricingConfig {
    if (!saved) return structuredClone(DEFAULT_WORKER_PLAN_PRICING);
    const result = {} as WorkerPlanPricingConfig;
    for (const id of ["mistri", "karigar", "ustaad"] as const) {
      const entry = saved[id] as WorkerPlanPricingEntry | undefined;
      if (!entry || !Number.isSafeInteger(entry.actualPrice) || entry.actualPrice < 1 || entry.actualPrice > 100000 ||
          typeof entry.offerActive !== "boolean" ||
          (entry.offerPrice !== null && (!Number.isSafeInteger(entry.offerPrice) || entry.offerPrice < 1 || entry.offerPrice >= entry.actualPrice)) ||
          (entry.offerActive && entry.offerPrice === null) ||
          (entry.offerEndsAt != null && (typeof entry.offerEndsAt !== "string" || !Number.isFinite(Date.parse(entry.offerEndsAt))))) {
        throw new HttpError(503, "Worker plan pricing is temporarily unavailable. Please try again.");
      }
      result[id] = { actualPrice: entry.actualPrice, offerPrice: entry.offerPrice, offerActive: entry.offerActive, offerEndsAt: entry.offerEndsAt ?? null };
    }
    return result;
  }

  /** A database read/shape failure is surfaced; never silently price a live checkout from defaults. */
  private async readWorkerPlanPricing(): Promise<WorkerPlanPricingConfig> {
    try {
      const saved = await this.store.get<MetaDoc<WorkerPlanPricingConfig>>("meta", "worker_plan_pricing");
      return this.normalizeWorkerPlanPricing(saved?.value);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, "Worker plan pricing is temporarily unavailable. Please try again.");
    }
  }

  private effectiveWorkerPlanPrice(entry: WorkerPlanPricingEntry, now = this.clock()) {
    const inDate = !entry.offerEndsAt || Date.parse(entry.offerEndsAt) > Date.parse(now);
    return entry.offerActive && entry.offerPrice !== null && inDate ? entry.offerPrice : entry.actualPrice;
  }

  async publicWorkerPlanPricing() {
    const config = await this.readWorkerPlanPricing();
    return {
      plans: WORKER_PLANS.map((plan) => {
        const entry = config[plan.id];
        const offerActive = entry.offerActive && entry.offerPrice !== null &&
          (!entry.offerEndsAt || Date.parse(entry.offerEndsAt) > Date.parse(this.clock()));
        return {
          id: plan.id, name: plan.name, price: this.effectiveWorkerPlanPrice(entry),
          offerActive,
          ...(offerActive ? { actualPrice: entry.actualPrice, offerEndsAt: entry.offerEndsAt ?? null } : {}),
        };
      }),
    };
  }

  async adminWorkerPlanPricing() {
    return { plans: await this.readWorkerPlanPricing() };
  }

  async updateWorkerPlanPricing(
    planId: "mistri" | "karigar" | "ustaad",
    entry: WorkerPlanPricingEntry,
    reason: string,
    adminId: string,
    actor: string,
  ) {
    if (!Number.isSafeInteger(entry.actualPrice) || entry.actualPrice < 1 || entry.actualPrice > 100000)
      bad("Actual price must be a whole rupee amount between ₹1 and ₹1,00,000.");
    if (entry.offerPrice !== null && (!Number.isSafeInteger(entry.offerPrice) || entry.offerPrice < 1 || entry.offerPrice >= entry.actualPrice))
      bad("Offer price must be a whole rupee amount below the actual price.");
    if (entry.offerActive && entry.offerPrice === null) bad("Enter an offer price before activating the offer.");
    if (entry.offerEndsAt != null && (!Number.isFinite(Date.parse(entry.offerEndsAt)) || Date.parse(entry.offerEndsAt) <= Date.parse(this.clock())))
      bad("Offer end date must be in the future.");
    if (reason.trim().length < 10) bad("Enter a reason with at least 10 characters.");
    const nextEntry: WorkerPlanPricingEntry = {
      actualPrice: entry.actualPrice,
      offerPrice: entry.offerPrice,
      offerActive: entry.offerActive,
      offerEndsAt: entry.offerEndsAt ?? null,
    };
    const at = this.clock();
    const audit: AuditDoc = {
      id: newId("a"), at, actor, action: `Worker plan pricing updated: ${planId}`,
      adminId, field: planId, newValue: nextEntry, reason: reason.trim(),
    };
    const next = await this.store.tx(async (tx) => {
      const saved = await tx.get<MetaDoc<WorkerPlanPricingConfig>>("meta", "worker_plan_pricing");
      const all = this.normalizeWorkerPlanPricing(saved?.value);
      const oldValue = all[planId];
      const updated = { ...all, [planId]: nextEntry };
      await tx.set<MetaDoc<WorkerPlanPricingConfig>>("meta", {
        id: "worker_plan_pricing", value: updated, updatedAt: at,
      });
      await tx.set<AuditDoc>("audit", { ...audit, oldValue });
      return updated;
    });
    this.invalidateAdmin("audit");
    return { plans: next };
  }

  /** What a purchase costs right now: the exact customer-facing amount shown on screen. */
  private async purchaseAmount(userId: string, kind: PurchaseKind, o: PurchaseOpts): Promise<number> {
    if (kind === "worker-plan") {
      const plan = workerPlanById(o.planId ?? "");
      if (!plan) return bad("That plan is not available.");
      const pricing = await this.readWorkerPlanPricing();
      return this.effectiveWorkerPlanPrice(pricing[plan.id]);
    }
    const s = await this.settings();
    if (kind === "lead-pack") return withGst(s.leadPackPrice).total;
    if (kind === "worker-pro") return withGst(o.days === 7 ? s.proWeekPrice : s.proPrice).total;
    const credits = await this.store.get<MetaDoc<JobPostCredits>>("meta", jobPostCreditsId(userId));
    if (credits?.value.remaining && credits.value.expiresAt > this.clock()) {
      bad(`You have ${credits.value.remaining} included job post(s) left. Use them before buying another package.`);
    }
    const mine = await this.store.query<{ id: string }>("listings", { where: [["ownerId", "==", userId], ["kind", "==", "Job"]], limit: 1 });
    const freeClaim = await this.store.get<MetaDoc<boolean>>("meta", `first-free-job-post_${userId}`);
    // Every account's first real employer post is free. A persisted claim survives listing deletion.
    if (mine.length === 0 && !freeClaim?.value) return 0;
    const q = jobPostQuote(o.planId ?? "", s, false);
    if (!q) return bad("That plan is not available.");
    return q.quote.total;
  }

  /** Step 1 of paying for a recharge, Pro or a job post: the server makes the order for exactly what it costs. */
  async createPurchaseOrder(userId: string, kind: PurchaseKind, o: PurchaseOpts) {
    if (kind !== "job-listing") {
      const w = await this.ownWorker(userId);
      if (kind === "worker-pro" && w.status !== "Live") bad("Your profile must be live to take a top spot.");
    }
    let description: string | undefined;
    let notes: Record<string, string> | undefined;
    // Resolve payer/order notes first so the worker-plan offer is checked immediately before the gateway order is created.
    if (this.gateway.mode === "razorpay" && kind === "worker-plan") {
      description = await this.purchaseDescription(kind, o);
      notes = await this.orderNotes(userId, { description, purchase: kind, ...(o.planId ? { plan: o.planId } : {}) });
    }
    const amount = await this.purchaseAmount(userId, kind, o);
    if (this.gateway.mode === "demo" || amount <= 0) return { mode: this.gateway.mode, keyId: "", orderId: "", amount, free: amount <= 0 };
    description ??= await this.purchaseDescription(kind, o);
    notes ??= await this.orderNotes(userId, { description, purchase: kind, ...(o.planId ? { plan: o.planId } : {}) });
    const order = await this.placeOrder({
      amountRupees: amount,
      receipt: newId("pur"),
      notes,
    });
    if (kind === "worker-plan" && order.amountPaise !== toPaise(amount))
      throw new HttpError(502, "The payment gateway returned an order for a different amount.");
    const meta: OrderMeta = { userId, kind, amount, paymentId: "", used: false, ...(o.days ? { days: o.days } : {}), ...(o.planId ? { planId: o.planId } : {}) };
    await this.store.set<MetaDoc<OrderMeta>>("meta", { id: `order_${order.orderId}`, value: meta, updatedAt: this.clock() });
    return { mode: "razorpay" as const, keyId: this.gateway.keyId, orderId: order.orderId, amount, free: false, description };
  }

  /** What Razorpay last told us, kept in memory for the admin "Payments health" box (it starts empty after a restart). */
  private readonly payHealth = { lastOrderAt: "", lastError: "", lastErrorAt: "", lastWebhookAt: "", lastPaymentAt: "" };

  /** Create a Razorpay order, and remember why if Razorpay refuses, so the team can see the real reason instead of guessing. */
  private async placeOrder(args: Parameters<Gateway["createOrder"]>[0]) {
    try {
      const o = await this.gateway.createOrder(args);
      this.payHealth.lastOrderAt = this.clock();
      return o;
    } catch (e) {
      this.payHealth.lastError = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      this.payHealth.lastErrorAt = this.clock();
      throw e;
    }
  }

  /** Is real money switched on, with which keys, and what happened last. For the admin overview. */
  paymentsHealth() {
    const id = config.razorpay.keyId;
    return {
      mode: this.gateway.mode,
      keys: !id ? "none" : id.startsWith("rzp_live_") ? "live" : id.startsWith("rzp_test_") ? "test" : "unknown",
      webhook: Boolean(config.razorpay.webhookSecret),
      payouts: this.gateway.payouts,
      testModeInProduction: razorpayTestModeInProduction,
      blockedReason: razorpayTestKeysBlockedInProduction ? "Payments are disabled: production is configured with Razorpay test credentials. Set ALLOW_TEST_KEYS=1 only for the temporary test phase." : "",
      ...this.payHealth,
    };
  }

  /** What the person is paying for, in plain words. It shows on Razorpay's payment page and in the Razorpay dashboard. */
  private async purchaseDescription(kind: PurchaseKind, o: PurchaseOpts): Promise<string> {
    if (kind === "worker-plan") {
      const p = workerPlanById(o.planId ?? "");
      return p ? `SaaraKaam ${p.name} plan for workers: ${p.customers} customers` : "SaaraKaam worker plan";
    }
    const s = await this.settings();
    if (kind === "lead-pack") return `SaaraKaam: ${s.leadPackCredits} customers pack`;
    if (kind === "worker-pro") return `SaaraKaam Pro for workers: ${o.days === 7 ? 7 : 30} days`;
    const j = s.jobPlans.find((p) => p.id === o.planId);
    return j ? `SaaraKaam ${j.name} hiring pack: ${j.posts} job post(s)` : "SaaraKaam job post";
  }

  /** Who is paying, attached to the Razorpay order so the dashboard shows a name, number and email, not just an id. */
  private async orderNotes(userId: string, extra: Record<string, string>): Promise<Record<string, string>> {
    const u = await this.store.get<UserDoc>("users", userId);
    const all: Record<string, string> = {
      customer_name: u?.name ?? "",
      customer_phone: u?.phone ?? "",
      customer_email: u?.email ?? "",
      user_id: userId,
      ...extra,
    };
    // Razorpay keeps at most 15 notes of 256 characters each, and dislikes empty ones.
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v).slice(0, 15).map(([k, v]) => [k, v.slice(0, 250)]));
  }

  /**
   * Razorpay calls the browser back the moment UPI is approved, which can be a second before the payment turns "captured".
   * Looking once and giving up made a paid plan or booking fail with "not complete yet". Ask again a few times first.
   */
  private async fetchSettledPayment(paymentId: string) {
    const wait = process.env["NODE_ENV"] === "test" ? 0 : 1200;
    let p = await this.gateway.fetchPayment(paymentId);
    for (let i = 0; i < 4 && (p.status === "authorized" || p.status === "created"); i++) {
      await new Promise((r) => setTimeout(r, wait));
      p = await this.gateway.fetchPayment(paymentId);
    }
    if (p.status === "captured") this.payHealth.lastPaymentAt = this.clock();
    return p;
  }

  /**
   * Step 2: with Razorpay switched on, nothing is given until the signature is valid AND Razorpay itself says this
   * order was captured for exactly the amount asked, and an order can be used only once. Returns null in demo mode
   * (or when it costs nothing). `again` means this very payment was already handled, so do nothing more.
   */
  async verifyPurchase(userId: string, kind: PurchaseKind, o: PurchaseOpts, proof?: PaymentProof) {
    if (this.gateway.mode === "demo") return null;
    if (kind !== "worker-plan" && (await this.purchaseAmount(userId, kind, o)) <= 0) return null;
    let orderId = proof?.razorpay_order_id ?? "";
    let paymentId = proof?.razorpay_payment_id ?? "";
    const signature = proof?.razorpay_signature ?? "";
    // If the browser callback was lost, resolve the most recently webhook-confirmed job package
    // for this employer and plan. The webhook has already authenticated the capture; we still
    // fetch the payment from Razorpay and verify its order, amount and captured status below.
    if (!orderId && kind === "job-listing") {
      const capture = await this.store.get<MetaDoc<{ orderId: string; paymentId: string }>>(
        "meta", `job_listing_capture_${userId}_${o.planId ?? ""}`,
      );
      orderId = capture?.value.orderId ?? "";
      paymentId = capture?.value.paymentId ?? "";
    }
    if (!orderId) return bad("Payment is required. Please pay first.", 402);
    const row = await this.store.get<MetaDoc<OrderMeta>>("meta", `order_${orderId}`);
    const m = row?.value;
    if (!m || m.userId !== userId || m.kind !== kind || (o.days && m.days !== o.days) || (o.planId && m.planId !== o.planId))
      return bad("This payment is for a different purchase.", 400);
    if (!paymentId && kind === "job-listing") paymentId = m.capturedPaymentId ?? "";
    if (!paymentId) return bad("Payment is required. Please pay first.", 402);
    if (m.used && m.paymentId === paymentId) return { again: true as const, orderId, paymentId, amount: m.amount, method: "UPI" as PaymentDoc["method"] };
    if (m.used) return bad("This order was already paid.", 400);
    if (signature) {
      if (!this.gateway.verifySignature(orderId, paymentId, signature)) {
        await this.audit("system", `Bad payment signature on a ${kind} purchase by ${userId}`).catch(() => undefined);
        return bad("The payment could not be verified. If money was taken it will be refunded.", 400);
      }
    } else if (!(kind === "job-listing" && m.capturedPaymentId === paymentId)) {
      return bad("The payment could not be verified. If money was taken it will be refunded.", 400);
    }
    const p = await this.fetchSettledPayment(paymentId);
    if (p.orderId !== orderId || p.amountPaise !== toPaise(m.amount) || p.status !== "captured")
      return bad("The payment is not complete yet. If money was taken it will be refunded or confirmed in a few minutes.", 402);
    // Use the order exactly once, even if two requests arrive together.
    const first = await this.store.tx(async (tx) => {
      const cur = await tx.get<MetaDoc<OrderMeta>>("meta", `order_${orderId}`);
      if (!cur) return false;
      if (cur.value.used) return cur.value.paymentId === paymentId;
      if (kind === "job-listing" && cur.value.capturedPaymentId !== paymentId && !signature) return false;
      await tx.set<MetaDoc<OrderMeta>>("meta", { ...cur, value: { ...cur.value, used: true, paymentId }, updatedAt: this.clock() });
      return true;
    });
    if (!first) return bad("This order was already paid.", 400);
    return { again: false as const, orderId, paymentId, amount: m.amount, method: realMethod(p.method, "UPI") };
  }

  /**
   * Fulfil a captured worker purchase exactly once. The worker update, payment ledger row and
   * order fulfilment marker are committed together, so a webhook or browser retry can recover safely.
   */
  private async fulfilWorkerPurchaseOrder(orderId: string, paymentId: string, method: PaymentDoc["method"]) {
    const at = this.clock();
    const settings = await this.settings();
    const result = await this.store.tx(async (tx) => {
      const key = `order_${orderId}`;
      const row = await tx.get<MetaDoc<OrderMeta>>("meta", key);
      const meta = row?.value;
      if (!meta || !["lead-pack", "worker-plan", "worker-pro"].includes(meta.kind)) return null;
      if (meta.paymentId && meta.paymentId !== paymentId) bad("This order belongs to a different payment.", 409);
      // Firestore: every read first, then every write. (A read after a write fails the whole transaction, which is how a paid
      // plan used to end in "something went wrong" with the money taken and nothing switched on.)
      const writeClaim = await this.readPaymentClaim(tx, paymentId, { kind: "worker-purchase", ref: orderId, orderId }, at);
      // Older releases could finish the entitlement and write the ledger before a webhook arrived.
      // A matching ledger row proves the purchase was already fulfilled; do not grant it twice.
      const priorPayment = meta.fulfilled ? [] : await tx.query<PaymentDoc>("payments", { where: [["orderId", "==", orderId]], limit: 1 });
      const needsEntitlement = !meta.fulfilled && priorPayment.length === 0;
      const user = needsEntitlement ? await tx.get<UserDoc>("users", meta.userId) : undefined;
      const worker = needsEntitlement && user?.workerId ? await tx.get<WorkerDoc>("workers", user.workerId) : undefined;
      // ---- writes from here on
      await writeClaim();
      if (meta.fulfilled) return { duplicate: true as const, worker: null as WorkerDoc | null, title: "", text: "" };
      if (priorPayment.length) {
        await tx.set<MetaDoc<OrderMeta>>("meta", {
          id: key, value: { ...meta, used: true, paymentId, fulfilled: true }, updatedAt: at,
        });
        return { duplicate: true as const, worker: null as WorkerDoc | null, title: "", text: "" };
      }
      if (!user || !worker) bad("The worker profile for this purchase could not be found.", 404);

      let next: WorkerDoc;
      let label: string;
      let title: string;
      let text: string;
      let kind: PaymentDoc["kind"];
      if (meta.kind === "lead-pack") {
        next = { ...worker, leadCredits: worker.leadCredits + settings.leadPackCredits, updatedAt: at };
        label = `${settings.leadPackCredits} customers pack`;
        title = "Customers added";
        text = `${settings.leadPackCredits} more customers can now book you.`;
        kind = "lead-pack";
      } else if (meta.kind === "worker-plan") {
        const plan = workerPlanById(meta.planId ?? "");
        if (!plan) bad("The purchased worker plan is no longer available.", 409);
        const currentTier = planTier(worker);
        const purchasedTier = WORKER_PLANS.findIndex((p) => p.id === plan!.id) + 1;
        next = {
          ...worker,
          leadCredits: worker.leadCredits + plan!.customers,
          plan: currentTier > purchasedTier ? worker.plan : plan!.id,
          planLeft: (worker.planLeft ?? 0) + plan!.customers,
          updatedAt: at,
        };
        label = `${plan!.name} plan · ${plan!.customers} customers`;
        title = `${plan!.name} plan is on`;
        text = `${plan!.customers} more customers can now book you.`;
        kind = "worker-plan";
      } else {
        const days = meta.days === 7 ? 7 : 30;
        const now = new Date(at);
        const from = isPro(worker, now) ? Date.parse(worker.proUntil) : now.getTime();
        next = { ...worker, proUntil: new Date(from + days * 86_400_000).toISOString(), updatedAt: at };
        label = `SaaraKaam Pro · ${days} days`;
        title = "You are a Pro worker";
        text = `Your profile is featured in your area for ${days} days.`;
        kind = "worker-pro";
      }

      const payment: PaymentDoc = {
        id: `purchase_${orderId}`.slice(0, 240), userId: meta.userId, kind, ref: worker.id, label,
        amount: meta.amount, baseAmount: gstIncludedBreakdown(meta.amount).base, gst: gstIncludedBreakdown(meta.amount).gst,
        method, status: "Paid", at, orderId, paymentId, note: "Paid through Razorpay (fulfilled by webhook or retry).",
      };
      await tx.set("workers", next);
      await tx.set("payments", payment);
      await tx.set<MetaDoc<OrderMeta>>("meta", {
        id: key,
        value: { ...meta, used: true, paymentId, fulfilled: true },
        updatedAt: at,
      });
      return { duplicate: false as const, worker: next, title, text };
    });
    if (!result) return false;
    if (result.duplicate) return true;
    if (result.worker) {
      this.workers.upsert(result.worker);
      await this.notify(result.worker.ownerId, {
        userId: result.worker.ownerId, kind: "worker", title: result.title, text: result.text, to: "/worker",
      });
      await this.bump([result.worker.ownerId]);
    }
    return true;
  }

  async buyLeadPack(userId: string, method: PaymentDoc["method"], proof?: PaymentProof) {
    const s = await this.settings();
    const w = await this.ownWorker(userId);
    const real = await this.verifyPurchase(userId, "lead-pack", {}, proof);
    if (real) {
      await this.fulfilWorkerPurchaseOrder(real.orderId, real.paymentId, real.method);
      return;
    }
    await this.patchWorker(w, { leadCredits: w.leadCredits + s.leadPackCredits });
    await this.recordPayment(userId, "lead-pack", w.id, `${s.leadPackCredits} customers pack`, s.leadPackPrice, method, undefined, real);
    await this.notify(userId, { userId, kind: "worker", title: "Customers added", text: `${s.leadPackCredits} more customers can now book you.`, to: "/worker" });
    await this.bump([userId]);
  }
  /**
   * Mistri, Karigar or Ustaad. The plan brings customers and its perks last until those customers are used.
   * A running plan can be topped up or upgraded, never replaced by a lower one.
   */
  async buyWorkerPlan(userId: string, planId: string, method: PaymentDoc["method"], proof?: PaymentProof) {
    const plan = workerPlanById(planId);
    if (!plan) bad("That plan is not available.");
    const w = await this.ownWorker(userId);
    const tier = (id: string) => WORKER_PLANS.findIndex((p) => p.id === id) + 1;
    if (planTier(w) > tier(plan!.id)) bad("A higher plan is still running. Use its customers first, or upgrade.", 409);
    const real = await this.verifyPurchase(userId, "worker-plan", { planId: plan!.id }, proof);
    if (real) {
      await this.fulfilWorkerPurchaseOrder(real.orderId, real.paymentId, real.method);
      return;
    }
    const customerPrice = await this.purchaseAmount(userId, "worker-plan", { planId: plan!.id });
    const running = planTier(w) > 0;
    await this.patchWorker(w, {
      leadCredits: w.leadCredits + plan!.customers,
      plan: plan!.id,
      planLeft: (running ? (w.planLeft ?? 0) : 0) + plan!.customers,
    });
    await this.recordPayment(userId, "worker-plan", w.id, `${plan!.name} plan · ${plan!.customers} customers`, customerPrice, method, undefined, real);
    await this.notify(userId, { userId, kind: "worker", title: `${plan!.name} plan is on`, text: `${plan!.customers} more customers can now book you.`, to: "/worker" });
    await this.bump([userId]);
  }
  async subscribePro(userId: string, days: 7 | 30, method: PaymentDoc["method"], proof?: PaymentProof) {
    const s = await this.settings();
    const w = await this.ownWorker(userId);
    if (w.status !== "Live") bad("Your profile must be live to take a top spot.");
    const price = days === 7 ? s.proWeekPrice : s.proPrice;
    const real = await this.verifyPurchase(userId, "worker-pro", { days }, proof);
    if (real) {
      await this.fulfilWorkerPurchaseOrder(real.orderId, real.paymentId, real.method);
      return;
    }
    const now = new Date(this.clock());
    const from = isPro(w, now) ? Date.parse(w.proUntil) : now.getTime();
    await this.patchWorker(w, { proUntil: new Date(from + days * 86_400_000).toISOString() });
    await this.recordPayment(userId, "worker-pro", w.id, `SaaraKaam Pro · ${days} days`, price, method, undefined, real);
    await this.notify(userId, { userId, kind: "worker", title: "You are a Pro worker", text: `Your profile is featured in your area for ${days} days.`, to: "/worker" });
    await this.bump([userId]);
  }
  async setWorkerStatus(id: string, status: Worker["status"], reason: string, actor: string) {
    const w = await this.store.get<WorkerDoc>("workers", id);
    if (!w) bad("Worker not found.", 404);
    if (status === "Live" && mediaEnabled() && !w!.photo)
      bad("This worker has no profile photo yet. Ask them to add one before you approve.", 400);
    const next = await this.patchWorker(w!, { status, reason: cleanText(reason, 200) });
    await this.notify(next.ownerId, { userId: next.ownerId, kind: "worker", title: status === "Live" ? "Your profile is live" : `Profile ${status.toLowerCase()}`, text: reason || "", to: "/worker" });
    await this.bump([next.ownerId]);
    this.invalidateAdmin();
    await this.audit(actor, `Worker ${w!.name} → ${status}`);
  }

  /** Reserve a captured Razorpay payment globally in the same transaction as its business effect. */
  private async claimCapturedPayment(
    tx: Tx,
    paymentId: string,
    owner: { kind: string; ref: string; orderId: string },
    at: string,
  ): Promise<void> {
    const write = await this.readPaymentClaim(tx, paymentId, owner, at);
    await write();
  }

  /**
   * The read half of claiming a payment. Firestore only allows a transaction to read BEFORE it writes, so a caller that still has
   * to read other documents reads the claim first and runs the returned function once all its reads are done.
   */
  private async readPaymentClaim(
    tx: Tx,
    paymentId: string,
    owner: { kind: string; ref: string; orderId: string },
    at: string,
  ): Promise<() => unknown> {
    if (!/^pay_[A-Za-z0-9_-]{3,}$/.test(paymentId)) bad("Invalid payment reference.", 400);
    const id = `payment_claim_${paymentId}`.slice(0, 240);
    const prior = await tx.get<MetaDoc<{ paymentId: string; kind: string; ref: string; orderId: string }>>("meta", id);
    if (prior && (prior.value.kind !== owner.kind || prior.value.ref !== owner.ref || prior.value.orderId !== owner.orderId))
      bad("This payment has already been used for another purchase.", 409);
    return () =>
      prior
        ? undefined
        : tx.set<MetaDoc<{ paymentId: string; kind: string; ref: string; orderId: string }>>("meta", {
            id, value: { paymentId, ...owner }, updatedAt: at,
          });
  }

  /** Records a purchase. With a real payment it keeps the real amount, method and Razorpay ids; otherwise it is a demo. */
  async recordPayment(userId: string, kind: PaymentDoc["kind"], ref: string, label: string, price: number, method: PaymentDoc["method"], tx?: Tx, real?: { orderId: string; paymentId: string; amount: number; method: PaymentDoc["method"] } | null) {
    const amount = real ? real.amount : price;
    const split = GST_ENABLED
      ? kind === "worker-plan" ? gstIncludedBreakdown(amount) : null
      : { base: amount, gst: 0, total: amount };
    const gst = GST_ENABLED
      ? split?.gst ?? Math.round((amount - amount / 1.18) * 100) / 100
      : 0;
    const doc: PaymentDoc = {
      id: newId("p"), userId, kind, ref, label, amount,
      ...(split ? { baseAmount: split.base } : GST_ENABLED ? {} : { baseAmount: amount }), gst,
      method: real ? real.method : method, status: "Paid", at: this.clock(),
      orderId: real ? real.orderId : `demo_order_${newId("o")}`, paymentId: real ? real.paymentId : `demo_pay_${newId("x")}`,
      note: real ? "Paid through Razorpay." : "Demo payment. No money moved.",
    };
    await (tx ?? this.store).set("payments", doc);
    return doc;
  }

  // ---------- bookings ----------
  async createBookings(
    userId: string,
    req: { workerIds: string[]; pickAny?: boolean; input: Omit<CreateInput, "id" | "at">; id?: string },
  ) {
    let user = await this.mustUser(userId);
    if (user.status !== "Active") bad("Your account is paused.", 403);
    await this.fraudScreen?.(userId, "booking");
    // The worker needs a number to call once the customer has paid, so a booking needs a mobile number.
    const phone = normalizeIndianMobile(req.input.phone || user.phone);
    if (!phone) return bad("Add your 10-digit mobile number to book. The worker sees it only after you pay.");
    if (phone !== user.phone) {
      await this.patchUser(userId, { phone });
      user = { ...user, phone };
    }
    // The exact spot is compulsory: the worker is sent to a pin, not to a guess.
    if (!engine.validPin(req.input.lat, req.input.lng)) return bad("Place the pin on the exact spot where the work is needed.");
    // Booking for someone else: the worker needs that person's name and number, not the customer's.
    const forName = cleanText(req.input.forName ?? "", 60);
    const forRaw = (req.input.forPhone ?? "").trim();
    let forPhone = "";
    if (forName || forRaw) {
      forPhone = normalizeIndianMobile(forRaw) ?? "";
      if (forName.length < 2 || !forPhone) return bad("Booking for someone else? Add their name and their 10-digit mobile number.");
    }
    req = { ...req, input: { ...req.input, forName, forPhone } };
    const settings = await this.settings();
    const ids = [...new Set(req.workerIds)].slice(0, 3);
    if (ids.length === 0) bad("Choose a worker.");
    const at = this.clock();
    const base = req.id && /^[A-Za-z0-9_-]{6,40}$/.test(req.id) ? req.id : newId("b");
    const dispatch = Boolean(req.pickAny || req.input.urgent);
    const groupId = dispatch || ids.length > 1 ? `g_${base}` : "";
    // Workers who would have got this request but have 0 customers left. Told after the request, even if nobody could take it.
    let missed: WorkerDoc[] = [];
    const made = await this.store.tx(async (tx) => {
      missed = [];
      const first = await tx.get<BookingDoc>("bookings", base);
      if (first) {
        if (first.customerId !== userId) bad("That booking id is taken.", 409);
        return { bookings: [first], notices: [] as NotificationDoc[], skipped: 0, skipReasons: [] as string[], again: true };
      }
      const mine = await tx.query<BookingDoc>("bookings", {
        where: [["customerId", "==", userId]],
        orderBy: ["createdAt", "desc"],
        limit: 60,
      });
      const since = new Date(Date.parse(at) - 7 * 86_400_000).toISOString();
      let freeUsed = mine.some((b) => b.advance === 0 && !["Cancelled", "Declined", "Expired"].includes(b.status) && b.createdAt > since);
      const requestedWorkers = await Promise.all(ids.map((id) => tx.get<WorkerDoc>("workers", id)));
      const primary = requestedWorkers[0];
      const pool = dispatch && primary
        ? await tx.query<WorkerDoc>("workers", { where: [["trade", "==", primary.trade], ["status", "==", "Live"]], limit: 500 })
        : requestedWorkers.filter((w): w is WorkerDoc => Boolean(w));
      // Same checks as a real request, with only the customer count ignored.
      missed = pool.filter((w) => {
        if (w.leadCredits >= 1) return false;
        const withCredit = { ...w, leadCredits: 1 };
        if ([w.contact?.phone ?? "", w.contact?.whatsapp ?? ""].some((p) => normalizeIndianMobile(p) === user.phone)) return false;
        return !engine.bookingProblem(withCredit, userId, req.input, settings, freeUsed) &&
          !("error" in engine.buildBooking(withCredit, { id: userId, name: user.name, phone: user.phone }, { ...req.input, id: base, at }, settings, base, groupId));
      });
      const eligible = (dispatch ? pool.filter((w) =>
        !engine.bookingProblem(w, userId, req.input, settings, freeUsed) &&
        !engine.scheduleProblem(w, { date: req.input.date, time: req.input.time, urgent: req.input.urgent, at }),
      ) : pool)
        .sort((a, b) => adjustedRating(b) - adjustedRating(a) || b.jobsDone - a.jobsDone || b.experienceYears - a.experienceYears || b.reviews - a.reviews);
      const workers = req.input.urgent
        ? (() => {
            const ustaad = eligible.filter(isPremium);
            const experienced = eligible.filter((w) => !isPremium(w) && !isNewWorker(w));
            const fresh = eligible.filter((w) => !isPremium(w) && isNewWorker(w));
            const firstUstaad = ustaad.slice(0, 2);
            const firstExperienced = experienced.slice(0, Math.max(0, 3 - firstUstaad.length));
            // Keep fallback candidates in priority order so a worker who fails a final booking
            // rule (for example a closed zone) does not leave the first wave short.
            return [
              ...firstUstaad,
              ...firstExperienced,
              ...ustaad.slice(firstUstaad.length),
              ...experienced.slice(firstExperienced.length),
              ...fresh,
            ];
          })()
        : dispatch
          ? [...eligible].sort((a, b) => Number(planTier(b) === 3) - Number(planTier(a) === 3) || Number(isNewWorker(a)) - Number(isNewWorker(b)) ||
              adjustedRating(b) - adjustedRating(a) || b.jobsDone - a.jobsDone || b.experienceYears - a.experienceYears)
          : eligible;
      // Why a worker was not asked. Silent skips made "the Ustaad never got my request" impossible to explain.
      const skipReasons: string[] = [];
      if (dispatch)
        for (const w of pool)
          if (!eligible.includes(w))
            skipReasons.push(
              `${w.name}: ${engine.bookingProblem(w, userId, req.input, settings, freeUsed) ?? engine.scheduleProblem(w, { date: req.input.date, time: req.input.time, urgent: req.input.urgent, at }) ?? "not eligible"}`,
            );
      // Fraud check inputs: other accounts that used this number lately, and the customer's own recent bookings.
      const phoneRows = await tx.query<BookingDoc>("bookings", { where: [["customerPhone", "==", user.phone]], limit: 40 });
      const lately = new Date(Date.parse(at) - 30 * 86_400_000).toISOString();
      const otherAccountsOnPhone = new Set(phoneRows.filter((b) => b.customerId !== userId && b.createdAt > lately).map((b) => b.customerId)).size;
      const out: BookingDoc[] = [];
      const notices: NotificationDoc[] = [];
      let skipped = 0;
      for (const [i, w] of workers.entries()) {
        if (dispatch && out.length >= 3) break;
        const risk = w
          ? assessRisk({
              estimate: req.input.estimate,
              kind: req.input.kind,
              trade: w.trade,
              now: at,
              customerCreatedAt: user.createdAt,
              customerPhone: user.phone,
              recent: mine,
              otherAccountsOnPhone,
              workerPhones: [w.contact?.phone ?? "", w.contact?.whatsapp ?? ""].filter(Boolean),
            })
          : undefined;
        // Booking your own profile (same phone) is never allowed. It is how refunds and wallets get cycled.
        if (risk?.reasons.some((r) => r.includes("worker's own number"))) {
          if (dispatch) { skipped += 1; skipReasons.push(`${w?.name ?? "A worker"}: the worker's contact number is the customer's own number`); continue; }
          bad("You cannot book your own profile.");
        }
        const input: CreateInput = { ...req.input, id: base, at, ...(risk ? { risk } : {}) };
        const problem = engine.bookingProblem(w, userId, input, settings, freeUsed);
        if (problem) {
          if (i === 0 && !dispatch) bad(problem);
          skipped += 1;
          if (dispatch) skipReasons.push(`${w?.name ?? "A worker"}: ${problem}`);
          continue;
        }
        const workerBookings = await tx.query<BookingDoc>("bookings", { where: [["workerId", "==", w!.id]] });
        const reservedFreeVisits = workerBookings.filter((booking) =>
          booking.advance === 0 &&
          !booking.visitedAt &&
          ["Requested", "Awaiting payment", "Confirmed"].includes(booking.status),
        ).length;
        const freeVisitsUsed = Math.max(w!.freeVisitsUsed ?? 0, Math.min(w!.jobsDone, settings.newWorkerVisits));
        const freeVisitAvailable = freeVisitsUsed + reservedFreeVisits < settings.newWorkerVisits;
        const built = engine.buildBooking(
          w!,
          { id: userId, name: user.name, phone: user.phone },
          input,
          settings,
          out.length === 0 ? base : `${base}-${out.length + 1}`,
          groupId,
          freeVisitAvailable,
        );
        if ("error" in built) {
          if (i === 0 && !dispatch) bad(built.error);
          skipped += 1;
          if (dispatch) skipReasons.push(`${w?.name ?? "A worker"}: ${built.error}`);
          continue;
        }
        if (built.booking.advance === 0) freeUsed = true;
        out.push({ ...built.booking, ...(dispatch ? { pickAny: true, dispatchBatch: 1 as const, dispatchAt: new Date(Date.parse(at) + 5 * 60_000).toISOString() } : {}) });
        notices.push(this.notice(built.notice, at));
      }
      // Never name a worker here: an urgent request goes to everyone who can take it, and "nobody" is the whole answer.
      if (!out.length)
        bad(req.input.urgent ? "No one is available right now." : "No eligible workers are available for this request. Please choose another worker or try a different time.");
      for (const b of out) await tx.set("bookings", b);
      for (const n of notices) await tx.set("notifications", n);
      return { bookings: out, notices, skipped, skipReasons, again: false };
    }).finally(() => this.notifyMissed(missed, userId));
    if (!made.again) {
      if (made.skipReasons?.length)
        await this.audit("system", `Urgent request ${base}: asked ${made.bookings.length} worker(s). Not asked: ${made.skipReasons.join("; ")}`.slice(0, 480)).catch(() => undefined);
      await this.bump([userId, ...made.bookings.map((b) => b.workerOwnerId)]);
      for (const n of made.notices) this.channels.deliver(n);
      // The team hears about anything the fraud check did not like, once per request.
      const flagged = made.bookings.find((b) => b.risk && b.risk.level !== "low");
      if (flagged?.risk)
        await this.tellStaff(
          flagged.risk.level === "high" ? "Booking held for a fraud check" : "Booking to look at",
          `${flagged.risk.reasons[0] ?? "Something looked unusual."}`,
          "/admin/disputes",
        ).catch((e) => reportError(e, { where: "tellStaff" }));
    }
    return { bookings: this.collapseGroups(made.bookings).map((b) => this.view(b, "customer")), skipped: made.skipped };
  }

  /**
   * One request can be sent to several workers at once (urgent bookings). The customer must see ONE booking:
   * the worker who accepted, or, while nobody has, a single "finding a worker" card that names no one.
   * Who declined or did not answer is never shown.
   */
  collapseGroups(rows: BookingDoc[]): BookingDoc[] {
    const groups = new Map<string, BookingDoc[]>();
    const out: BookingDoc[] = [];
    for (const b of rows) {
      if (!b.groupId) out.push(b);
      else groups.set(b.groupId, [...(groups.get(b.groupId) ?? []), b]);
    }
    for (const g of groups.values()) {
      const taken = g.find((b) => Boolean(b.acceptedAt));
      if (taken) {
        out.push(taken);
        continue;
      }
      const open = g.filter((b) => b.status === "Requested").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const nextWavePending = g.some((b) => b.dispatchBatch === 1 && Boolean(b.dispatchAt));
      // Keep the id the customer's screen already opened (the group's base id) whenever that request is still waiting.
      const baseId = (g[0]!.groupId ?? "").replace(/^g_/, "");
      const rep = open.find((b) => b.id === baseId) ?? open[0] ?? g.find((b) => b.id === baseId) ?? [...g].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]!;
      out.push({
        ...rep,
        provider: "Finding the best available worker",
        workerId: "",
        workerOwnerId: "",
        events: [],
        ...(!open.length && nextWavePending ? { status: "Requested" as const } : {}),
      });
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** What each side may see. The visit code never goes to the worker; the address waits for payment. */
  view(b: BookingDoc, side: "customer" | "worker" | "admin"): BookingDoc {
    // The fraud check is for the team only. Customers and workers never see it.
    if (side === "customer") {
      const { risk: _risk, ...rest } = b;
      return rest;
    }
    if (side !== "worker") return b;
    // Exact customer location is shared only while the booking is actively being fulfilled.
    // Terminal, cancelled and disputed bookings must not retain worker access to private location data.
    const addressOpen = ["Confirmed", "Quote sent", "In progress", "Awaiting confirmation"].includes(b.status);
    const contactOpen = ["Confirmed", "Quote sent", "In progress", "Awaiting confirmation"].includes(b.status);
    const { lat, lng, contactName, contactPhone, addressLabelNote, risk: _risk, ...rest } = b;
    return {
      ...rest,
      visitCode: "",
      address: addressOpen ? b.address : "",
      mapsUrl: addressOpen ? b.mapsUrl : "",
      ...(addressOpen && addressLabelNote ? { addressLabelNote } : {}),
      // Phone numbers are returned only while the booking is active, never after completion,
      // cancellation, expiry or while a dispute is being reviewed.
      customerPhone: contactOpen && !(contactName && contactPhone) ? b.customerPhone : "",
      ...(addressOpen && lat !== undefined && lng !== undefined ? { lat, lng } : {}),
      ...(contactOpen && contactName && contactPhone ? { contactName, contactPhone } : {}),
    };
  }

  /**
   * Runs one change on one booking inside a transaction: read everything first, decide with the pure
   * engine, then write the booking and all its side effects together.
   */
  async act(
    bookingId: string,
    actor: Actor,
    who: "customer" | "worker" | "any",
    decide: (c: { b: BookingDoc; worker: WorkerDoc; customer: UserDoc; settings: AdminSettings; openLeads: number; at: string }) => Outcome,
  ): Promise<BookingDoc> {
    const settings = await this.settings();
    const at = this.clock();
    const touched = new Set<string>();
    const result = await this.store.tx(async (tx) => {
      const b = await tx.get<BookingDoc>("bookings", bookingId);
      if (!b) return bad("Booking not found.", 404);
      const isCustomer = b.customerId === actor.userId;
      const isWorker = b.workerOwnerId === actor.userId;
      if (!actor.admin) {
        if (who === "customer" && !isCustomer) return bad("Not your booking.", 403);
        if (who === "worker" && !isWorker) return bad("Not your booking.", 403);
        if (who === "any" && !isCustomer && !isWorker) return bad("Not your booking.", 403);
      }
      const worker = (await tx.get<WorkerDoc>("workers", b.workerId)) ?? bad("Worker not found.", 404);
      const customer = (await tx.get<UserDoc>("users", b.customerId)) ?? bad("Customer not found.", 404);
      const mine = await tx.query<BookingDoc>("bookings", { where: [["workerId", "==", b.workerId]], orderBy: ["updatedAt", "desc"], limit: 100 });
      const openLeads = mine.filter((x) => x.id !== b.id && ["Awaiting payment", "Confirmed"].includes(x.status) && !x.visitedAt).length;
      const siblings = b.groupId && b.status === "Requested" ? await tx.query<BookingDoc>("bookings", { where: [["groupId", "==", b.groupId]] }) : [];
      const workerUser = await tx.get<UserDoc>("users", b.workerOwnerId);
      const out = decide({ b, worker: worker as WorkerDoc, customer: customer as UserDoc, settings, openLeads, at });
      if (!out.ok) return bad(out.error, out.status ?? 400);
      if (out.booking.txn && out.booking.txn !== b.txn && out.booking.txn.startsWith("pay_")) {
        await this.claimCapturedPayment(tx, out.booking.txn, { kind: "booking", ref: b.id, orderId: out.booking.orderId }, at);
      }
      // First to accept wins. The other workers' requests simply close (no notification: their list updates by itself).
      const refundDocs = await this.persist(tx, out.booking, out.effects, worker as WorkerDoc, customer as UserDoc, siblings, at, touched);
      // A free visit is consumed exactly once when the worker enters the customer's code.
      // Completion is deliberately not part of this counter; cancelled and not-home visits never reach this branch.
      if (!b.visitedAt && Boolean(out.booking.visitedAt) && b.advance === 0) {
        const used = Math.max(worker.freeVisitsUsed ?? 0, Math.min(worker.jobsDone, settings.newWorkerVisits));
        await tx.update("workers", worker.id, { freeVisitsUsed: Math.min(settings.newWorkerVisits, used + 1), updatedAt: at });
      }
      const cancelRequests: { userId: string; bookingId: string }[] = [];
      // A worker who answered their own request already closes that notification locally.
      // Other transitions out of Requested need a cancellation push to the affected worker.
      if (b.status === "Requested" && out.booking.status !== "Requested" && !(who === "worker" && isWorker)) {
        cancelRequests.push({ userId: b.workerOwnerId, bookingId: b.id });
      }
      // Accepting or cancelling a grouped request closes its still-pending sibling requests.
      if (out.booking.status === "Awaiting payment" || out.booking.status === "Cancelled") {
        for (const sibling of siblings) {
          if (sibling.status === "Requested") cancelRequests.push({ userId: sibling.workerOwnerId, bookingId: sibling.id });
        }
      }
      // The visit charge moves into (or, after a refund, out of) the worker's wallet in the same transaction.
      const delta = Math.round((out.booking.released - b.released) * 100) / 100;
      if (delta !== 0 && workerUser) {
        await tx.update("users", workerUser.id, { wallet: Math.round(((workerUser.wallet ?? 0) + delta) * 100) / 100 });
        touched.add(workerUser.id);
      }
      return { booking: out.booking, worker: worker as WorkerDoc, effects: out.effects, refundDocs, cancelRequests };
    });
    this.userCache.drop(result.booking.workerOwnerId);
    for (const n of result.effects.notices) this.channels.deliver(n);
    for (const request of result.cancelRequests) this.channels.cancelRequest(request.userId, request.bookingId);
    await this.sendRefunds(result.booking, result.refundDocs);
    touched.add(result.booking.customerId);
    touched.add(result.booking.workerOwnerId);
    if (result.effects.worker.jobsDone || result.effects.worker.failedJobs || result.effects.worker.noShow || result.effects.worker.cancelled || result.effects.worker.leadCredits || result.effects.worker.rating || result.effects.worker.responseMins) {
      const w = await this.store.get<WorkerDoc>("workers", result.booking.workerId);
      if (w) this.workers.upsert(w);
    }
    this.userCache.drop(result.booking.customerId);
    this.invalidateAdmin();
    await this.bump(touched);
    return result.booking;
  }

  private async persist(tx: Tx, booking: BookingDoc, fx: Effects, worker: WorkerDoc, customer: UserDoc, siblings: BookingDoc[], at: string, touched: Set<string>): Promise<PaymentDoc[]> {
    const refundDocs: PaymentDoc[] = [];
    await tx.set("bookings", booking);
    for (const n of fx.notices) {
      await tx.set("notifications", this.notice(n, at));
      touched.add(n.userId);
    }
    for (const r of fx.refunds) {
      // With a real gateway the money has not moved yet: it is "pending" until Razorpay confirms the refund.
      const real = this.gateway.mode === "razorpay" && booking.txn.startsWith("pay_");
      const doc: PaymentDoc = {
        id: newId("p"), userId: booking.customerId, kind: "refund", ref: booking.id, label: `Refund · ${booking.service}`,
        amount: r.amount, ...(GST_ENABLED ? {} : { baseAmount: r.amount }), gst: 0, method: booking.method, status: real ? "Refund pending" : "Refunded", at, orderId: booking.orderId, paymentId: booking.txn, note: r.why,
      };
      await tx.set<PaymentDoc>("payments", doc);
      refundDocs.push(doc);
    }
    if (fx.creditBack) await tx.update("users", customer.id, { referralCredit: Math.max(0, customer.referralCredit + fx.creditBack) });
    const w = fx.worker;
    if (w.jobsDone || w.failedJobs || w.noShow || w.cancelled || w.leadCredits || w.rating || w.responseMins) {
      const patch: Partial<WorkerDoc> = { updatedAt: at };
      if (w.responseMins) patch.responseMins = w.responseMins;
      if (w.jobsDone) patch.jobsDone = worker.jobsDone + w.jobsDone;
      if (w.failedJobs) patch.failedJobs = (worker.failedJobs ?? 0) + w.failedJobs;
      if (w.noShow) {
        const strikes = (worker.noShows ?? 0) + w.noShow;
        patch.noShows = strikes;
        // Three missed bookings pause the profile until the team has looked at it.
        if (strikes >= 3 && worker.status === "Live") {
          patch.status = "Suspended";
          patch.reason = "Three missed bookings. Our team will review your profile.";
          const paused = { userId: booking.workerOwnerId, kind: "worker" as const, title: "Your profile is paused", text: "You missed three bookings, so your profile is paused. Our team will review it and contact you.", to: "/worker" };
          await tx.set("notifications", this.notice(paused, at));
          fx.notices.push(paused);
          void this.tellStaff("Worker paused: 3 no-shows", `${worker.name} missed three bookings and was paused.`, "/admin/workers").catch(() => undefined);
        }
      }
      if (w.cancelled) {
        // Cancelling now and then happens. Three in a week is a pattern the team should look at.
        const since = Date.parse(at) - WORKER_CANCEL_WINDOW_DAYS * 86_400_000;
        const recent = [...(worker.recentCancels ?? []), at].filter((t) => Date.parse(t) >= since).slice(-10);
        patch.recentCancels = recent;
        if (recent.length >= WORKER_CANCEL_ALERT)
          void this.tellStaff("Worker is cancelling often", `${worker.name} cancelled ${recent.length} accepted bookings in the last ${WORKER_CANCEL_WINDOW_DAYS} days.`, "/admin/workers").catch(() => undefined);
      }
      if (w.leadCredits) patch.leadCredits = Math.max(0, worker.leadCredits + w.leadCredits);
      // The plan's perks last until its customers are used. Free customers are used first.
      if (patch.leadCredits !== undefined) Object.assign(patch, planAfterCredits(worker, patch.leadCredits));
      if (w.rating) {
        const total = worker.rating * worker.reviews + w.rating.value;
        patch.reviews = worker.reviews + 1;
        patch.rating = Math.round((total / (worker.reviews + 1)) * 10) / 10;
      }
      await tx.update("workers", worker.id, patch);
    }
    // Every worker asked has now said no or not answered, and no further batch is coming: say so once, in plain words.
    if (booking.groupId && (booking.status === "Declined" || booking.status === "Expired") && !booking.dispatchAt) {
      const others = siblings.filter((s) => s.id !== booking.id);
      if (!others.some((s) => s.status === "Requested" || s.acceptedAt || Boolean(s.dispatchAt))) {
        const none = { userId: booking.customerId, kind: "booking" as const, title: "No one is available right now", text: "No worker could take your urgent request. Nothing was charged. Please try again in a little while.", to: "/workers" };
        await tx.set("notifications", this.notice(none, at));
        fx.notices.push(none);
      }
    }
    for (const s of siblings) {
      if (s.id === booking.id || s.status !== "Requested") continue;
      // First to accept wins, or the customer cancelled the whole request: either way the other open requests close.
      if (booking.status === "Awaiting payment") await tx.set("bookings", engine.closeSibling(s, at));
      else if (booking.status === "Cancelled") await tx.set("bookings", engine.closeSibling(s, at, "group-cancelled"));
      else continue;
      touched.add(s.workerOwnerId);
    }
    return refundDocs;
  }

  // ---------- money: orders, confirmation, refunds ----------
  /** Asks the gateway to send the money back and records the result. A failure leaves it "pending"; the sweep retries. */
  private async sendRefunds(b: BookingDoc, docs: PaymentDoc[]) {
    for (const d of docs) if (d.status === "Refund pending") await this.tryRefund(d, b.service);
  }
  private async tryRefund(d: PaymentDoc, label: string): Promise<boolean> {
    try {
      const prior = (await this.gateway.refundsOf(d.paymentId)).filter((r) => r.note === d.id);
      const processed = prior.find((r) => r.status === "processed");
      if (processed) {
        if (d.status !== "Refunded" || d.gatewayRefundId !== processed.id) {
          await this.store.update("payments", d.id, { status: "Refunded", gatewayRefundId: processed.id });
          this.invalidateAdmin("payments");
          if (d.status !== "Refunded") await this.bump([d.userId]);
        }
        return true;
      }
      // A pending provider refund is already in flight. Only refund.processed/refund.failed can move it on.
      const pending = prior.find((r) => r.status === "pending");
      if (pending) {
        if (d.status !== "Refund pending" || d.gatewayRefundId !== pending.id) {
          await this.store.update("payments", d.id, { status: "Refund pending", gatewayRefundId: pending.id });
          this.invalidateAdmin("payments");
        }
        return false;
      }
      // A failed provider refund is terminal, so a retry gets a fresh idempotency key. A timeout on that retry
      // still reuses its key, while an earlier failed refund cannot block a new attempt forever.
      const failed = prior.filter((r) => r.status === "failed");
      const baseKey = `saara_refund_${d.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 36)}`;
      const retryKey = failed.length ? `_${failed.length}_${failed[failed.length - 1]!.id.slice(-12)}` : "";
      const idempotencyKey = `${baseKey}${retryKey}`.slice(0, 64);
      const r = await this.gateway.refund(d.paymentId, d.amount, { ref: d.id, booking: d.ref }, idempotencyKey);
      if (r.status === "processed") {
        await this.store.update("payments", d.id, { status: "Refunded", gatewayRefundId: r.id });
        this.invalidateAdmin("payments");
        if (d.status !== "Refunded") await this.bump([d.userId]);
        return true;
      }
      await this.store.update("payments", d.id, { status: "Refund pending", gatewayRefundId: r.id });
      this.invalidateAdmin("payments");
      if (r.status === "failed") await this.audit("system", `REFUND FAILED ₹${d.amount} for ${label} (${d.ref}): will retry`).catch(() => undefined);
      return false;
    } catch (e) {
      reportError(e, { where: "refund", payment: d.id });
      await this.audit("system", `REFUND FAILED ₹${d.amount} for ${label} (${d.ref}): will retry`).catch(() => undefined);
      return false;
    }
  }
  /** Process a persisted pending refund requested by another domain module. */
  async processPendingRefund(paymentId: string): Promise<boolean> {
    const row = await this.store.get<PaymentDoc>("payments", paymentId);
    if (!row || row.status !== "Refund pending") return false;
    return this.tryRefund(row, row.label);
  }

  /** Retries refunds that failed earlier. */
  private async retryRefunds(): Promise<void> {
    if (this.gateway.mode !== "razorpay") return;
    const rows = await this.store.query<PaymentDoc>("payments", { where: [["status", "==", "Refund pending"]], limit: 10 });
    for (const d of rows) await this.tryRefund(d, d.label);
  }

  /** Step 1 of paying: the server makes the order for exactly what the booking costs. */
  async createOrder(id: string, a: Actor) {
    const b = await this.store.get<BookingDoc>("bookings", id);
    if (!b || b.customerId !== a.userId) return bad("Booking not found.", 404);
    if (b.status !== "Awaiting payment") return bad("There is nothing to pay for on this booking.");
    if (b.payBy && b.payBy <= this.clock()) return bad("The payment time has passed. Please book again.");
    const amount = b.total;
    if (this.gateway.mode === "demo" || amount <= 0) return { mode: this.gateway.mode, keyId: "", orderId: "", amount, free: amount <= 0 };
    let orderId = b.orderId;
    if (!orderId.startsWith("order_")) {
      const o = await this.placeOrder({
        amountRupees: amount,
        receipt: b.id,
        notes: await this.orderNotes(b.customerId, {
          description: `${b.service} booking with ${b.provider}`,
          booking: b.id,
          service: b.service,
          worker: b.provider,
        }),
      });
      orderId = o.orderId;
      await this.store.update("bookings", b.id, { orderId });
    }
    return { mode: "razorpay" as const, keyId: this.gateway.keyId, orderId, amount, free: false, description: `${b.service} booking with ${b.provider}` };
  }

  /**
   * Step 2: the browser says "paid". Nothing is believed until the signature is valid AND Razorpay itself says the
   * payment for this order was captured for exactly this amount.
   */
  async pay(id: string, a: Actor, method: PaymentDoc["method"], proof?: { orderId: string; paymentId: string; signature: string }) {
    const b0 = await this.store.get<BookingDoc>("bookings", id);
    if (!b0 || (b0.customerId !== a.userId && !a.admin)) return bad("Booking not found.", 404);
    // This very payment is already on the booking (the webhook was first, or the answer came twice), whatever stage it is in now.
    if (proof && b0.txn === proof.paymentId && b0.status !== "Awaiting payment") {
      await this.ensureBookingPaymentRecord(b0, b0.method, "Paid through Razorpay (ledger reconciled).");
      return b0;
    }
    if (this.gateway.mode === "demo" || b0.total <= 0) {
      return this.confirmPaid(id, a, method, { orderId: `demo_order_${newId("o")}`, paymentId: `demo_pay_${newId("x")}` }, b0.total <= 0 ? "No money moved (credit covered it)." : "Demo payment. No money moved.");
    }
    if (!proof) return bad("Payment details are missing.");
    if (!b0.orderId || proof.orderId !== b0.orderId) return bad("This payment is for a different order.");
    if (!this.gateway.verifySignature(proof.orderId, proof.paymentId, proof.signature)) {
      await this.audit("system", `Bad payment signature on booking ${id}`).catch(() => undefined);
      return bad("The payment could not be verified. If money was taken it will be refunded.", 400);
    }
    const p = await this.fetchSettledPayment(proof.paymentId);
    if (p.orderId !== proof.orderId || p.amountPaise !== toPaise(b0.total) || p.status !== "captured")
      return bad("The payment is not complete yet. If money was taken it will be refunded or confirmed in a few minutes.", 402);
    try {
      return await this.confirmPaid(id, a, realMethod(p.method, method), { orderId: proof.orderId, paymentId: proof.paymentId }, "Paid through Razorpay.");
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      // The webhook may have confirmed it a moment ago: that is a success, not an error.
      const fresh = await this.store.get<BookingDoc>("bookings", id);
      if (fresh && fresh.txn === proof.paymentId) return fresh;
      // The booking can no longer take this money. Give it back now and say so, instead of leaving the customer guessing.
      await this.refundStray(fresh ?? b0, proof.paymentId, p.amountPaise, "The booking was no longer open when the payment arrived.");
      return bad(`The booking closed before your payment arrived. Your ₹${p.amountPaise / 100} is being refunded to you automatically.`, 409);
    }
  }
  /** A deterministic ledger key makes browser/webhook retries repair a missing record without duplicates. */
  private async ensureBookingPaymentRecord(b: BookingDoc, method: PaymentDoc["method"], note: string) {
    const id = `booking_payment_${b.id}_${b.txn}`.slice(0, 240);
    const existing = await this.store.get<PaymentDoc>("payments", id);
    if (existing) return existing;
    const doc: PaymentDoc = {
      id, userId: b.customerId, kind: "booking", ref: b.id, label: `${b.service} · ${b.provider}`,
      amount: b.total, ...(GST_ENABLED ? {} : { baseAmount: b.total }),
      gst: GST_ENABLED ? Math.round((b.fee - b.fee / 1.18) * 100) / 100 : 0, method, status: "Paid", at: this.clock(),
      orderId: b.orderId, paymentId: b.txn, note,
    };
    await this.store.set<PaymentDoc>("payments", doc);
    return doc;
  }

  private async confirmPaid(id: string, a: Actor, method: PaymentDoc["method"], ids: { orderId: string; paymentId: string }, note: string) {
    const b = await this.act(id, a, a.admin ? "any" : "customer", (c) => engine.pay(c.b, { method, ...ids }, c.at));
    await this.ensureBookingPaymentRecord(b, method, note);
    await this.rewardReferrer(b.customerId);
    await this.bump([b.customerId]);
    return b;
  }

  /**
   * Support tool: asks Razorpay what really happened to one payment and repairs only what is safe to repair
   * (the same two steps the webhook takes: confirm a booking that is still waiting, or complete a missing ledger row).
   * It never refunds and never moves money. A payment for a booking that is no longer open is only reported.
   */
  async recheckPayment(by: string, input: { bookingId?: string | undefined; paymentId?: string | undefined }) {
    type Verdict = "demo" | "not-found" | "not-captured" | "no-booking" | "mismatch" | "ok" | "recovered" | "stray";
    const report = (verdict: Verdict, message: string, extra: { razorpay?: Record<string, unknown>; booking?: BookingDoc | null; action?: string } = {}) => ({
      verdict,
      message,
      action: extra.action ?? "none",
      razorpay: extra.razorpay ?? null,
      booking: extra.booking ? { id: extra.booking.id, status: extra.booking.status, total: extra.booking.total, orderId: extra.booking.orderId, txn: extra.booking.txn } : null,
    });
    if (this.gateway.mode !== "razorpay") return report("demo", "Demo mode: there are no real payments to check.");
    let b = input.bookingId ? await this.store.get<BookingDoc>("bookings", input.bookingId) : null;
    if (input.bookingId && !b) return bad("Booking not found.", 404);
    let paymentId = (input.paymentId ?? "").trim() || b?.txn || "";
    // Only the order is known (no payment id on the booking or in the ledger): ask Razorpay which payment belongs to it.
    if (!paymentId && b?.orderId && this.gateway.paymentsOfOrder) {
      let attempts: Awaited<ReturnType<NonNullable<Gateway["paymentsOfOrder"]>>> | null = null;
      try {
        attempts = await this.gateway.paymentsOfOrder(b.orderId);
      } catch {
        attempts = null;
      }
      if (attempts) {
        const captured = attempts.filter((x) => x.status === "captured");
        if (captured.length > 1) {
          await this.audit(by, `Payment re-check for booking ${b.id}: ${captured.length} captured payments on one order`).catch(() => undefined);
          return report("mismatch", "Razorpay shows more than one captured payment for this order. Nothing was changed. Check them in the Razorpay dashboard.", { booking: b });
        }
        const pick = captured[0] ?? attempts[attempts.length - 1];
        if (!pick) {
          await this.audit(by, `Payment re-check for booking ${b.id}: Razorpay has no payment on the order`).catch(() => undefined);
          return report("not-found", "Razorpay has no payment for this order. The customer most likely did not pay.", { booking: b });
        }
        paymentId = pick.id;
      }
    }
    if (!paymentId) return bad("No payment id is on file. Paste the Razorpay payment id (it starts with pay_).", 400);
    let p: Awaited<ReturnType<Gateway["fetchPayment"]>>;
    try {
      p = await this.fetchSettledPayment(paymentId);
    } catch {
      await this.audit(by, `Payment re-check for ${paymentId}: Razorpay did not return it`).catch(() => undefined);
      return report("not-found", "Razorpay did not return this payment. Check the id, or try again in a minute.");
    }
    const razorpay = { id: p.id, status: p.status, amount: p.amountPaise / 100, orderId: p.orderId, method: p.method };
    if (!b) {
      const [found] = await this.store.query<BookingDoc>("bookings", { where: [["orderId", "==", p.orderId]], limit: 1 });
      b = found ?? null;
    }
    const done = async (r: ReturnType<typeof report>) => {
      await this.audit(by, `Payment re-check ${p.id}${b ? ` (booking ${b.id})` : ""}: ${r.verdict}`).catch(() => undefined);
      return r;
    };
    if (!b) return done(report("no-booking", "No booking uses this order. It may be a plan, lead pack or job-listing payment.", { razorpay }));
    if (p.status !== "captured")
      return done(report("not-captured", `Razorpay says this payment is "${p.status}". No money has been taken for it.`, { razorpay, booking: b }));
    if (!b.orderId || p.orderId !== b.orderId || p.amountPaise !== toPaise(b.total))
      return done(report("mismatch", "The Razorpay order or amount does not match this booking. Nothing was changed.", { razorpay, booking: b }));
    const method = realMethod(p.method ?? "", b.method || "UPI");
    if (b.txn === p.id) {
      await this.ensureBookingPaymentRecord(b, method, "Paid through Razorpay (ledger checked by staff).");
      this.invalidateAdmin();
      return done(report("ok", "This payment is on the booking and the ledger entry is in place.", { razorpay, booking: b, action: "ledger-checked" }));
    }
    if (b.status === "Awaiting payment") {
      const fresh = await this.confirmPaid(b.id, { userId: "system", admin: true } as Actor, method, { orderId: p.orderId, paymentId: p.id }, "Paid through Razorpay (confirmed by staff re-check).");
      this.invalidateAdmin();
      return done(report("recovered", "Money was taken and the booking was waiting. The booking is now confirmed.", { razorpay, booking: fresh, action: "confirmed" }));
    }
    return done(report("stray", "Money was taken, but this booking is no longer waiting for payment. Nothing was changed. Decide on a refund; this tool does not refund.", { razorpay, booking: b }));
  }

  /**
   * Razorpay tells us about payments even when the customer closed the tab. A payment for a booking that is still
   * waiting confirms it; a payment for one that is no longer open is refunded at once, so no one loses money.
   */
  async handleWebhook(raw: string, signature: string, eventId: string): Promise<{ ok: boolean; note: string }> {
    if (this.gateway.mode !== "razorpay" || !this.gateway.verifyWebhook(raw, signature)) throw new HttpError(401, "Bad signature.");
    this.payHealth.lastWebhookAt = this.clock();
    if (!eventId) throw new HttpError(400, "Missing event id.");
    // Do not mark an event as completed before its business operation succeeds.
    // A failed handler must remain eligible for Razorpay's retry.
    const webhookKey = `whk_${eventId}`.slice(0, 120);
    const complete = async (note: string): Promise<{ ok: boolean; note: string }> => {
      await this.store.tx(async (tx) => {
        const prior = await tx.get<MetaDoc<string>>("meta", webhookKey);
        if (!prior || prior.value !== "completed") {
          await tx.set<MetaDoc<string>>("meta", { id: webhookKey, value: "completed", updatedAt: this.clock() });
        }
      });
      return { ok: true, note };
    };
    const prior = await this.store.get<MetaDoc<string>>("meta", webhookKey);
    if (prior?.value === "completed") return { ok: true, note: "duplicate" };
    const ev = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: { id: string; order_id: string; amount: number; method?: string; status?: string } }; refund?: { entity?: { id: string; payment_id: string; status: string; notes?: { ref?: string } } }; payout?: { entity?: { id: string; reference_id?: string; status?: string; utr?: string | null; failure_reason?: string | null } } } };
    const pay = ev.payload?.payment?.entity;
    if ((ev.event === "payment.captured" || ev.event === "order.paid") && pay) {
      const [b] = await this.store.query<BookingDoc>("bookings", { where: [["orderId", "==", pay.order_id]], limit: 1 });
      if (!b) {
        const order = await this.store.get<MetaDoc<OrderMeta>>("meta", `order_${pay.order_id}`);
        const meta = order?.value;
        if (meta && pay.amount === toPaise(meta.amount) && (meta.kind === "lead-pack" || meta.kind === "worker-plan" || meta.kind === "worker-pro")) {
          const fulfilled = await this.fulfilWorkerPurchaseOrder(pay.order_id, pay.id, realMethod(pay.method ?? "", "UPI"));
          if (fulfilled) return complete("worker purchase fulfilled");
        }
        // A job-listing order needs the employer's full listing form. Preserve the captured payment
        // reference so the authenticated listing submission can finish the purchase after a reload.
        if (meta?.kind === "job-listing" && pay.amount === toPaise(meta.amount)) {
          await this.store.tx(async (tx) => {
            const latest = await tx.get<MetaDoc<OrderMeta>>("meta", `order_${pay.order_id}`);
            if (!latest || latest.value.userId !== meta.userId || latest.value.kind !== "job-listing") return;
            await this.claimCapturedPayment(tx, pay.id, { kind: "job-listing", ref: pay.order_id, orderId: pay.order_id }, this.clock());
            await tx.set<MetaDoc<OrderMeta>>("meta", {
              ...latest,
              value: { ...latest.value, capturedPaymentId: pay.id },
              updatedAt: this.clock(),
            });
            await tx.set<MetaDoc<{ orderId: string; paymentId: string }>>("meta", {
              id: `job_listing_capture_${meta.userId}_${latest.value.planId ?? ""}`,
              value: { orderId: pay.order_id, paymentId: pay.id },
              updatedAt: this.clock(),
            });
          });
          return complete("job listing payment captured; employer can resume submission");
        }
        return complete("unknown order");
      }
      // This payment is already on the booking, whatever stage the booking is in now. Never a stray payment.
      if (b.txn === pay.id) {
        await this.ensureBookingPaymentRecord(b, realMethod(pay.method ?? "", "UPI"), "Paid through Razorpay (ledger reconciled by webhook).");
        return complete("already confirmed");
      }
      if (b.status === "Awaiting payment" && pay.amount === toPaise(b.total)) {
        try {
          await this.confirmPaid(b.id, { userId: "system", admin: true }, realMethod(pay.method ?? "", "UPI"), { orderId: pay.order_id, paymentId: pay.id }, "Paid through Razorpay (confirmed by webhook).");
          return complete("confirmed");
        } catch {
          // The customer's own confirmation may have won the race a moment ago. Check before refunding anything.
          const fresh = await this.store.get<BookingDoc>("bookings", b.id);
          if (fresh && fresh.txn === pay.id) {
            await this.ensureBookingPaymentRecord(fresh, realMethod(pay.method ?? "", "UPI"), "Paid through Razorpay (ledger reconciled by webhook).");
            return complete("already confirmed");
          }
        }
      }
      const refunded = await this.refundStray(b, pay.id, pay.amount, "The booking was no longer open when the payment arrived.");
      return complete(refunded.note);
    }
    if (ev.event === "payment.failed" && pay) {
      await this.audit("system", `Payment failed for order ${pay.order_id}`);
      return complete("failed noted");
    }
    // RazorpayX: a withdrawal we sent has finished, or bounced.
    const po = ev.payload?.payout?.entity;
    if (ev.event?.startsWith("payout.") && po?.reference_id) {
      if (ev.event === "payout.processed")
        await this.finishPayout(po.reference_id, "paid", `RazorpayX ${po.id}${po.utr ? ` · UTR ${po.utr}` : ""}`, "RazorpayX");
      else if (["payout.rejected", "payout.reversed", "payout.failed", "payout.cancelled"].includes(ev.event))
        await this.finishPayout(po.reference_id, "failed", `RazorpayX ${po.status ?? "failed"}${po.failure_reason ? `: ${po.failure_reason}` : ""}`, "RazorpayX");
      return complete(ev.event ?? "payout event");
    }
    const rf = ev.payload?.refund?.entity;
    if ((ev.event === "refund.processed" || ev.event === "refund.failed") && rf?.notes?.ref) {
      const d = await this.store.get<PaymentDoc>("payments", rf.notes.ref);
      if (d && d.status !== "Refunded") {
        const next = ev.event === "refund.processed"
          ? { status: "Refunded" as const, gatewayRefundId: rf.id }
          : { status: "Refund pending" as const, gatewayRefundId: rf.id };
        if (d.status !== next.status || d.gatewayRefundId !== next.gatewayRefundId) {
          await this.store.update("payments", d.id, next);
          if (ev.event === "refund.failed") await this.audit("system", `Razorpay refund FAILED for ${d.ref}: check the dashboard`);
          this.invalidateAdmin("payments");
          await this.bump([d.userId]);
        }
      }
      return complete(ev.event ?? "refund event");
    }
    return complete("ignored");
  }
  /**
   * A withdrawal sent through the gateway finished. Only a payout that is "Processing" moves, so a repeated webhook
   * changes nothing. "failed" puts it back to "Requested" (the wallet stays deducted) for staff to retry or reject.
   */
  /**
   * Safety net: a withdrawal sent through RazorpayX is finished by RazorpayX's webhook. If that webhook was never set up or one was
   * missed, the withdrawal would stay "Processing" for ever. So every few sweeps we ask RazorpayX about the ones that have been
   * waiting for more than 5 minutes, and finish them the same way the webhook would.
   */
  async reconcilePayouts(): Promise<number> {
    if (!this.gateway.payouts) return 0;
    const waiting = await this.store.query<PayoutDoc>("payouts", { where: [["status", "==", "Processing"]], limit: 20 });
    const cutoff = Date.parse(this.clock()) - 5 * 60_000;
    let n = 0;
    for (const p of waiting) {
      if (!p.gatewayId || Date.parse(p.decidedAt || "") > cutoff) continue;
      try {
        const r = await this.gateway.fetchPayout(p.gatewayId);
        if (r.status === "processed") await this.finishPayout(p.id, "paid", `RazorpayX ${r.id}${r.utr ? ` · UTR ${r.utr}` : ""}`, "RazorpayX");
        else if (["rejected", "cancelled", "reversed", "failed"].includes(r.status))
          await this.finishPayout(p.id, "failed", `RazorpayX ${r.status}${r.failureReason ? `: ${r.failureReason}` : ""}`, "RazorpayX");
        else continue;
        n += 1;
      } catch (e) {
        reportError(e, { where: "reconcilePayout", id: p.id });
      }
    }
    return n;
  }
  async finishPayout(id: string, outcome: "paid" | "failed", note: string, by: string) {
    const at = this.clock();
    const out = await this.store.tx(async (tx) => {
      const p = await tx.get<PayoutDoc>("payouts", id);
      if (!p || p.status !== "Processing") return null;
      const next: PayoutDoc = { ...p, status: outcome === "paid" ? "Paid" : "Requested", decidedAt: outcome === "paid" ? at : "", decidedBy: by, note: cleanText(note, 160) };
      await tx.set("payouts", next);
      return next;
    });
    if (!out) return;
    this.invalidateAdmin("payouts");
    if (outcome === "paid") {
      await this.audit(by, `Withdrawal ₹${out.amount} by ${out.workerName} → Paid (${out.note})`);
      await this.notify(out.userId, { userId: out.userId, kind: "payment", title: `₹${out.net} sent to your UPI`, text: `Reference: ${out.note}`, to: "/worker?tab=earnings" });
    } else {
      await this.audit(by, `Withdrawal ₹${out.amount} by ${out.workerName} could not be sent: ${out.note}`);
      await this.notify(out.userId, {
        userId: out.userId,
        kind: "payment",
        title: "Your payout needs attention",
        text: "Your payout failed, the team is checking it. Your money is safe.",
        to: "/worker?tab=earnings",
      });
      await this.tellStaff(
        "RazorpayX payout failed",
        `${out.workerName} · ₹${out.amount} · ${out.note}`,
        "/admin/money",
      ).catch((e) => reportError(e, { where: "payoutFailureAlert", payout: out.id }));
    }
    await this.touch([out.userId]);
  }
  private async refundStray(b: BookingDoc, paymentId: string, amountPaise: number, why: string) {
    // Reuse an existing refund row (including legacy random IDs) or atomically create one
    // deterministic row per captured payment. Concurrent webhook deliveries therefore converge.
    const already = await this.store.query<PaymentDoc>("payments", { where: [["paymentId", "==", paymentId]], limit: 10 });
    const prior = already.find((d) => d.kind === "refund");
    const doc = prior ?? await this.store.tx(async (tx) => {
      const id = `refund_${paymentId}`.slice(0, 240);
      const current = await tx.get<PaymentDoc>("payments", id);
      if (current) return current;
      const created: PaymentDoc = {
        id, userId: b.customerId, kind: "refund", ref: b.id, label: `Refund · ${b.service}`,
        amount: amountPaise / 100, ...(GST_ENABLED ? {} : { baseAmount: amountPaise / 100 }), gst: 0, method: "UPI", status: "Refund pending", at: this.clock(), orderId: b.orderId, paymentId, note: why,
      };
      await tx.set("payments", created);
      return created;
    });
    if (doc.status === "Refunded") return { ok: true, note: "already refunded" };
    await this.tryRefund(doc, b.service);
    await this.notify(b.customerId, { userId: b.customerId, kind: "payment", title: "Payment refunded", text: `We could not use your payment for ${b.service}. ₹${doc.amount} is going back to you.`, to: "/payments" });
    await this.bump([b.customerId]);
    return { ok: true, note: "refunded" };
  }

  /**
   * Staff send back a payment that no booking uses (the booking was cancelled or expired, or the customer paid twice).
   * It reuses refundStray, which creates one refund row per payment and asks Razorpay with a fixed idempotency key, so
   * pressing the button twice can never refund twice. It refuses a payment that pays for its booking: that money goes
   * back through cancelling the booking, which also fixes the booking.
   */
  async staffRefundStray(by: string, input: { bookingId: string; paymentId: string; reason: string }) {
    const reason = cleanText(input.reason, 300);
    if (reason.length < 10) return bad("Write the reason (at least 10 characters).");
    if (this.gateway.mode !== "razorpay") return bad("Real payments are not switched on, so there is nothing to refund.", 409);
    const b = await this.store.get<BookingDoc>("bookings", input.bookingId);
    if (!b) return bad("Booking not found.", 404);
    let p: Awaited<ReturnType<Gateway["fetchPayment"]>>;
    try {
      p = await this.fetchSettledPayment(input.paymentId.trim());
    } catch (e) {
      if (e instanceof HttpError) throw e;
      return bad("Razorpay did not return this payment. Try again in a minute.", 502);
    }
    if (p.status !== "captured") return bad(`Razorpay says this payment is "${p.status}", so there is nothing to refund.`, 409);
    if (!b.orderId || p.orderId !== b.orderId) return bad("This payment does not belong to this booking.", 409);
    if (b.txn === p.id) return bad("This payment pays for the booking. Cancel the booking to refund it.", 409);
    if (b.status === "Awaiting payment") return bad("This booking is still waiting for payment. Use Check with Razorpay to confirm it instead of refunding.", 409);
    // The reason stays in the staff log. The customer sees a plain note on the refund.
    const done = await this.refundStray(b, p.id, p.amountPaise, "Refunded by our team: this payment could not be used for the booking.");
    await this.audit(by, `Refunded the unused payment ${p.id} (₹${p.amountPaise / 100}) for booking ${b.id}. Reason: ${reason}`);
    this.invalidateAdmin("payments");
    const row = (await this.store.query<PaymentDoc>("payments", { where: [["paymentId", "==", p.id]], limit: 10 })).find((d) => d.kind === "refund");
    return { amount: p.amountPaise / 100, status: row?.status ?? "Refund pending", already: done.note === "already refunded" };
  }

  // The actions below are what the routes call.
  async respond(id: string, a: Actor, accept: boolean) {
    const booking = await this.act(id, a, "worker", (c) => engine.respond(c.b, accept ? "accept" : "decline", c.worker, c.openLeads, c.customer.referralCredit, c.settings, c.at));
    // The last worker of the first batch said no: ask the next workers now, not after the wait.
    if (!accept && booking.groupId) await this.dispatchDuePickAny(this.clock()).catch((e) => reportError(e, { where: "pickAnyDispatch" }));
    return booking;
  }
  /** The friend who shared a code gets credit when the new person pays for a first booking. */
  private async rewardReferrer(customerId: string) {
    const me = await this.store.get<UserDoc>("users", customerId);
    if (!me || !me.referralApplied || me.referralRewarded) return;
    const s = await this.settings();
    const [owner] = await this.store.query<UserDoc>("users", { where: [["referralCode", "==", me.referralApplied]], limit: 1 });
    await this.store.update("users", customerId, { referralRewarded: true });
    this.userCache.drop(customerId);
    if (!owner || owner.invited.length >= 20) return;
    await this.store.update("users", owner.id, {
      referralCredit: owner.referralCredit + s.referralCredit,
      invited: [...owner.invited, { name: cleanText(me.name || "A friend", 40), at: this.clock() }],
    });
    this.userCache.drop(owner.id);
    await this.notify(owner.id, { userId: owner.id, kind: "payment", title: `₹${s.referralCredit} credit added`, text: "A friend you invited made their first booking.", to: "/profile" });
    await this.bump([owner.id]);
  }
  async cancelByWorker(id: string, a: Actor, reason?: "sick" | "vehicle" | "wrong-booking" | "other") {
    const booking = await this.act(id, a, "worker", (c) => engine.cancelByWorker(c.b, c.settings, c.at));
    if (reason) await this.audit(booking.provider, `Cancelled booking ${id} (${reason})`);
    return booking;
  }
  cancel(id: string, a: Actor) {
    return this.act(id, a, a.admin ? "any" : "customer", (c) => engine.cancel(c.b, a.admin ? "admin" : "customer", c.settings, c.at));
  }
  reschedule(id: string, a: Actor, date: string, time: string) {
    return this.act(id, a, "customer", (c) => engine.reschedule(c.b, c.worker, date, time, c.at));
  }
  verifyVisit(id: string, a: Actor, code: string) {
    return this.act(id, a, "worker", (c) => engine.verifyVisit(c.b, code, c.at));
  }
  sendQuote(id: string, a: Actor, amount: number, days: number, note: string) {
    return this.act(id, a, "worker", (c) => engine.sendQuote(c.b, amount, days, note, c.at));
  }
  /** After the visit the customer does not want to go ahead. Not a cancellation: the visit charge goes to the worker. */
  rejectAfterVisit(id: string, a: Actor, reason: string) {
    return this.act(id, a, "customer", (c) => engine.closeAfterVisit(c.b, c.at, cleanText(reason, 120) || "The customer chose not to go ahead"));
  }
  respondQuote(id: string, a: Actor, accept: boolean) {
    return this.act(id, a, "customer", (c) => engine.respondQuote(c.b, accept, c.at));
  }
  startWork(id: string, a: Actor, photos: number) {
    return this.act(id, a, "worker", (c) => engine.startWork(c.b, photos, c.at));
  }
  markDone(id: string, a: Actor, input: { finalAmount: number; receivedAmount: number; note: string; photoCount: number }) {
    return this.act(id, a, "worker", (c) => engine.markDone(c.b, input, c.settings, c.at));
  }
  confirmDone(id: string, a: Actor) {
    return this.act(id, a, a.admin ? "any" : "customer", (c) => engine.confirmDone(c.b, a.admin ? "admin" : "customer", c.at));
  }
  async raiseIssue(id: string, a: Actor, reason: string) {
    const booking = await this.act(id, a, "customer", (c) => engine.raiseIssue(c.b, reason, c.at));
    await this.tellStaff("Complaint to review", `${booking.service} · ${booking.provider}: “${cleanText(reason, 80)}”`, "/admin/disputes").catch((e) => reportError(e, { where: "tellStaff" }));
    return booking;
  }
  /** Staff looked at a flagged booking and it is fine: a held visit charge is released. */
  clearRisk(id: string, a: Actor) {
    return this.act(id, a, "any", (c) => engine.clearRisk(c.b, c.at));
  }
  /** The customer's answer to "the worker says nobody was home". */
  async answerNotHome(id: string, a: Actor, wasHome: boolean) {
    const booking = await this.act(id, a, "customer", (c) => engine.answerNotHome(c.b, wasHome, c.at));
    if (wasHome)
      await this.tellStaff("Customer says they were home", `${booking.service} · ${booking.provider}. Check with both sides before deciding.`, "/admin/disputes").catch((e) => reportError(e, { where: "tellStaff" }));
    return booking;
  }
  async reportNotHome(id: string, a: Actor) {
    const booking = await this.act(id, a, "worker", (c) => engine.reportNotHome(c.b, c.at));
    await this.tellStaff("Worker says customer was not home", `${booking.service} · ${booking.provider}. Call the customer to check.`, "/admin/disputes").catch((e) => reportError(e, { where: "tellStaff" }));
    return booking;
  }
  /** Staff who are also signed in as people get an alert (screen popup and phone push) for things that need a decision. */
  async tellStaff(title: string, text: string, to: string) {
    for (const adm of this.adminList()) {
      if (!adm.active || ADMIN_RANK[adm.role] < ADMIN_RANK.admin) continue;
      const people = await this.store.query<UserDoc>("users", { where: [["email", "==", adm.email]], limit: 1 });
      const u = people[0];
      if (u) await this.notify(u.id, { userId: u.id, kind: "admin", title, text, to });
    }
  }
  resolveDispute(id: string, a: Actor, outcome: "refund" | "release" | "split", note: string, split?: { refund: number; worker: number }) {
    return this.act(id, a, "any", (c) => engine.resolveDispute(c.b, outcome, note, c.at, split));
  }
  /**
   * A rating only rates. It never confirms the work and never releases the visit charge: that happens when the customer
   * confirms, or by itself when the confirm window (3 hours) ends with no problem reported.
   */
  rate(id: string, a: Actor, rating: number, feedback = "") {
    return this.act(id, a, "customer", (c) => engine.rate(c.b, rating, feedback));
  }
  /** Removes the sign-in record at Firebase when running on Firebase. Set by the server start-up. */
  removeAuthUser?: (uid: string) => Promise<void>;
  /** Forget the cached copy of a person after a change made outside `core`. */
  /** Change fields on a person, drop the cached copy and tell their screens. */
  async patchUser(id: string, patch: Record<string, unknown>) {
    await this.store.update("users", id, patch);
    this.userCache.drop(id);
    this.touch([id]);
  }
  dropUser(id: string) {
    this.userCache.drop(id);
  }
  async addPushSub(userId: string, sub: string) {
    const u = await this.mustUser(userId);
    const next = [...(u.pushSubs ?? []).filter((x) => x !== sub), sub].slice(-5);
    await this.store.update("users", userId, { pushSubs: next });
    this.userCache.drop(userId);
  }
  async setChannels(userId: string, ch: { sms: boolean; whatsapp: boolean }) {
    const u = await this.mustUser(userId);
    if ((ch.sms || ch.whatsapp) && !normalizeIndianMobile(u.phone)) return bad("Add your mobile number in your profile first.");
    await this.store.update("users", userId, { channels: ch });
    this.userCache.drop(userId);
  }
  leftForVisit(id: string, a: Actor) {
    return this.act(id, a, "worker", (c) => engine.leftForVisit(c.b, c.at));
  }

  /**
   * Durable Pick Any retry wave. All waves share groupId, so the existing accept-wins
   * transaction closes every outstanding request when any worker accepts.
   */
  private async dispatchDuePickAny(at: string): Promise<void> {
    const first = (await this.store.query<BookingDoc>("bookings", { where: [["dispatchBatch", "==", 1]], limit: 100 })).filter(
      (b) => b.pickAny && Boolean(b.dispatchAt),
    );
    // The next batch goes after the wait, or at once when every worker of the first batch has already said no (or not answered):
    // there is nothing left to wait for.
    const stillOpen = new Set(first.filter((b) => b.status === "Requested").map((b) => b.groupId));
    const due = first.filter((b) => b.dispatchAt! <= at || !stillOpen.has(b.groupId));
    for (const seed of due) {
      if (!seed.groupId) continue;
      const notices: NotificationDoc[] = [];
      const touched = new Set<string>([seed.customerId]);
      let created = 0;
      try {
        await this.store.tx(async (tx) => {
          notices.length = 0;
          touched.clear();
          touched.add(seed.customerId);
          created = 0;
          const group = await tx.query<BookingDoc>("bookings", { where: [["groupId", "==", seed.groupId]] });
          if (!group.length || !group.some((b) => b.pickAny && b.dispatchBatch === 1)) return;
          if (group.some((b) => ["Awaiting payment", "Confirmed", "Quote sent", "In progress", "Awaiting confirmation", "Completed", "Disputed"].includes(b.status))) {
            for (const b of group) if (b.dispatchBatch === 1) await tx.update("bookings", b.id, { dispatchBatch: 2, dispatchAt: "" });
            return;
          }
          if (group.every((b) => b.status === "Cancelled")) {
            for (const b of group) if (b.dispatchBatch === 1) await tx.update("bookings", b.id, { dispatchBatch: 2, dispatchAt: "" });
            return;
          }
          const parent = group[0]!;
          const alreadyAsked = new Set(group.map((b) => b.workerId));
          const settings = await this.settings();
          const customer = await tx.get<UserDoc>("users", parent.customerId);
          if (!customer || customer.status !== "Active") {
            for (const b of group) if (b.dispatchBatch === 1) await tx.update("bookings", b.id, { dispatchBatch: 2, dispatchAt: "" });
            return;
          }
          const workers = await tx.query<WorkerDoc>("workers", { where: [["trade", "==", parent.trade], ["status", "==", "Live"]], limit: 500 });
          const input: CreateInput = {
            id: newId("b"), at, city: parent.city, area: parent.area, address: parent.address,
            lat: parent.lat ?? 0, lng: parent.lng ?? 0, phone: parent.customerPhone,
            ...(parent.contactName && parent.contactPhone ? { forName: parent.contactName, forPhone: parent.contactPhone } : {}),
            date: parent.date, time: parent.time, estimate: parent.servicePrice, kind: parent.kind,
            urgent: parent.urgent, sizeLabel: parent.sizeLabel, problem: parent.problem, note: parent.note,
            ...(parent.risk ? { risk: parent.risk } : {}),
          };
          const eligible = workers.filter((w) =>
            !alreadyAsked.has(w.id) &&
            ![(w.contact?.phone ?? ""), (w.contact?.whatsapp ?? "")].some((phone) => normalizeIndianMobile(phone) === parent.customerPhone) &&
            !engine.bookingProblem(w, parent.customerId, input, settings, false) &&
            !engine.scheduleProblem(w, { date: input.date, time: input.time, urgent: input.urgent, at }),
          );
          const rank = (a: WorkerDoc, b: WorkerDoc) =>
            Number(b.availableToday) - Number(a.availableToday) || adjustedRating(b) - adjustedRating(a) ||
            b.jobsDone - a.jobsDone || b.experienceYears - a.experienceYears || b.reviews - a.reviews;
          const experienced = eligible.filter((w) => !isNewWorker(w)).sort(rank);
          const fresh = eligible.filter(isNewWorker).sort(rank);
          const selected = [...experienced.slice(0, 4), ...fresh.slice(0, 1)];
          if (selected.length < 5) {
            const used = new Set(selected.map((w) => w.id));
            for (const w of [...experienced.slice(4), ...fresh.slice(1)].sort(rank)) {
              if (selected.length >= 5) break;
              if (!used.has(w.id)) { selected.push(w); used.add(w.id); }
            }
          }
          for (const old of group) if (old.dispatchBatch === 1) await tx.update("bookings", old.id, { dispatchBatch: 2, dispatchAt: "" });
          for (const [i, worker] of selected.entries()) {
            const built = engine.buildBooking(worker, { id: customer.id, name: customer.name, phone: customer.phone }, input, settings, `${input.id}-retry-${i + 1}`, parent.groupId);
            if ("error" in built) continue;
            await tx.set("bookings", { ...built.booking, pickAny: true, dispatchBatch: 2, dispatchAt: "" });
            notices.push(this.notice(built.notice, at));
            touched.add(worker.ownerId);
            created += 1;
          }
          if (created === 0) notices.push(this.notice({ userId: customer.id, kind: "booking", title: "No one is available right now", text: "No worker could take your urgent request. Nothing was charged. Please try again in a little while.", to: "/workers" }, at));
        });
        for (const n of notices) this.channels.deliver(n);
        if (notices.length) await this.bump(touched);
      } catch (e) {
        reportError(e, { where: "pickAnyDispatchGroup", groupId: seed.groupId });
      }
    }
  }

  /** Closes bookings whose waiting time ran out. Safe to run often; it reads only what is due. */
  async sweep(): Promise<number> {
    const at = this.clock();
    await this.dispatchDuePickAny(at).catch((e) => reportError(e, { where: "pickAnyDispatch" }));
    const due = await this.store.query<BookingDoc>("bookings", {
      where: [["watchAt", ">", ""], ["watchAt", "<=", at]],
      limit: 50,
    });
    // Recover legacy/inconsistent "In progress" records periodically rather than on every
    // sweep. Normal in-progress bookings have visitedAt; the bounded scan catches old records
    // without multiplying Firestore reads on an otherwise idle server.
    const inProgress = this.sweeps % 15 === 0
      ? await this.store.query<BookingDoc>("bookings", {
          where: [["status", "==", "In progress"]],
          limit: 100,
        })
      : [];
    const legacyNoShows = inProgress.filter((b) => !b.visitedAt && engine.noShowDeadline(b) !== "" && engine.noShowDeadline(b) <= at);
    const candidates = [...new Map([...due, ...legacyNoShows].map((b) => [b.id, b])).values()];
    let n = 0;
    for (const b of candidates) {
      try {
        await this.act(b.id, { userId: "system", admin: true }, "any", (c) => engine.expire(c.b, c.at) ?? engine.remind(c.b, c.at) ?? { ok: false, error: "Nothing to do." });
        n += 1;
      } catch {
        // Someone changed it a moment ago. The next sweep looks again.
      }
    }
    const periodicMaintenance = ++this.sweeps % 5 === 1;
    if (periodicMaintenance) await this.loadAdmins().catch(() => undefined);
    this.usage.check();
    await this.retryRefunds().catch((e) => reportError(e, { where: "retryRefunds" }));
    if (periodicMaintenance) await this.reconcilePayouts().catch((e) => reportError(e, { where: "reconcilePayouts" }));
    for (const m of this.modules) {
      // Paid-listing expiry is housekeeping, not a dispatch deadline; check it every five sweeps.
      if (m.sweep && (m.name !== "jobs" || periodicMaintenance)) await m.sweep().catch(() => undefined);
    }
    return n;
  }

  // ---------- what a signed-in person's screens need ----------
  async syncFor(userId: string, since: number): Promise<{ rev: number; changed: false } | ({ changed: true } & Snapshot)> {
    // /sync can land on a different serverless instance than the write. Read the
    // authoritative revision directly so a stale per-instance user cache cannot
    // select an older 60-second snapshot.
    const u = await this.mustUserFresh(userId);
    if (since === u.rev) return { rev: u.rev, changed: false };
    const snap = await this.snapshots.get(`${userId}:${u.rev}`, async () => {
      const [asCustomer, asWorker, notes, pays, worker] = await Promise.all([
        this.store.query<BookingDoc>("bookings", { where: [["customerId", "==", userId]], orderBy: ["updatedAt", "desc"], limit: 100 }),
        u.workerId ? this.store.query<BookingDoc>("bookings", { where: [["workerOwnerId", "==", userId]], orderBy: ["updatedAt", "desc"], limit: 100 }) : Promise.resolve([] as BookingDoc[]),
        this.store.query<NotificationDoc>("notifications", { where: [["userId", "==", userId]], orderBy: ["at", "desc"], limit: 50 }),
        this.store.query<PaymentDoc>("payments", { where: [["userId", "==", userId]], orderBy: ["at", "desc"], limit: 50 }),
        u.workerId ? this.store.get<WorkerDoc>("workers", u.workerId) : Promise.resolve(undefined),
      ]);
      return {
        rev: u.rev,
        user: publicUser(u),
        worker: worker ? withoutMedia(worker) : null,
        bookings: [
          ...this.collapseGroups(asCustomer).map((b) => ({ ...this.view(b, "customer"), role: "customer" })),
          ...asWorker.map((b) => ({ ...this.view(b, "worker"), role: "worker" })),
        ],
        notifications: notes,
        payments: pays,
        referral: { code: u.referralCode, credit: u.referralCredit, appliedCode: u.referralApplied, invited: u.invited },
        x: Object.fromEntries(
          await Promise.all(
            this.modules.filter((m) => m.snapshot).map(async (m) => [m.name, await m.snapshot!(userId, u)] as const),
          ),
        ),
      } satisfies Snapshot;
    });
    return { changed: true, ...(snap as Snapshot) };
  }

  // ---------- admin ----------
  /** Everything the admin screens show. Each part is rebuilt only when its data changed (see `area`). */
  async adminData() {
    return this.buildAdminData();
  }
  async buildAdminData() {
    const [users, workers, bookings, audit, payments, settings, categories] = await Promise.all([
      this.area("users", ["users"], () => this.adminUsers()),
      this.area("workers", ["workers"], () => this.adminWorkers()),
      this.area("bookings", ["bookings"], () => this.adminBookings()),
      this.area("audit", ["audit"], () => this.auditLog()),
      this.area("payments", ["payments"], () => this.store.query<PaymentDoc>("payments", { orderBy: ["at", "desc"], limit: 200 })),
      this.settings(),
      this.area("categories", ["categories"], () => this.store.query<{ id: string; name: string; slug: string; icon: string; image: string; enabled: boolean; source: "core" | "community" }>("categories", { limit: 500 })),
    ]);
    const modules = Object.fromEntries(
      await Promise.all(
        this.modules
          .filter((m) => m.adminSnapshot)
          .map(async (m) => [m.name, await this.area(`m:${m.name}`, m.adminCollections ?? [], () => m.adminSnapshot!())] as const),
      ),
    );
    return { overview: overviewOf(users, workers, bookings), users, workers, bookings, audit, payments, settings, categories, modules, admins: this.adminList(), usage: this.usage.snapshot(), gateway: this.paymentsHealth() };
  }
  async adminOverview() {
    return (await this.adminData()).overview;
  }
  /** Real daily numbers for the analytics page. Built from the database once every 30 minutes at most (it reads every new person, booking and listing in the period). */
  private readonly analyticsCache = new TtlCache<ReturnType<Core["buildAnalytics"]> extends Promise<infer R> ? R : never>(1_800_000, 4);
  async analytics(days: number) {
    const d = Math.min(180, Math.max(7, Math.round(days)));
    return (await this.analyticsCache.get(`a${d}`, () => this.buildAnalytics(d))) ?? (await this.buildAnalytics(d));
  }
  /**
   * Incremental: days older than a week are counted once and kept in one small "rollup" document, so a refresh
   * reads only the last 7 days (new people, bookings and listings) instead of the whole period.
   * The last 7 days are always recounted because bookings finish a few days after they are made.
   */
  async buildAnalytics(days: number) {
    /** Per-booking counts for "where do bookings get lost". Days saved before this existed do not have them. */
    type Steps = { asked?: number; accepted?: number; paid?: number; completed?: number; unpaid?: number; waiting?: number; noReply?: number; declined?: number };
    type Day = { date: string; signups: number; bookings: number; listings: number; gmv: number; booked: string[]; done: string[] } & Steps;
    const DAY = 86_400_000;
    const today = new Date(this.clock());
    const todayStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const first = todayStart - (days * 2 - 1) * DAY;
    const fresh = todayStart - 6 * DAY;
    const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
    const saved = (await this.store.get<MetaDoc<{ rows: Record<string, Day> }>>("meta", "rollup"))?.value?.rows ?? {};
    // Find the oldest closed day we have not counted yet.
    let from = fresh;
    for (let t = first; t < fresh; t += DAY) if (!saved[iso(t)]) { from = t; break; }
    const since = new Date(from).toISOString();
    const [users, bookings, listings] = await Promise.all([
      this.store.query<UserDoc>("users", { where: [["createdAt", ">=", since]], orderBy: ["createdAt", "asc"], limit: 20000 }),
      this.store.query<BookingDoc>("bookings", { where: [["createdAt", ">=", since]], orderBy: ["createdAt", "asc"], limit: 20000 }),
      this.store.query<{ id: string; createdAt: string }>("listings", { where: [["createdAt", ">=", since]], orderBy: ["createdAt", "asc"], limit: 20000 }),
    ]);
    const counted = new Map<string, Day>();
    for (let t = from; t <= todayStart; t += DAY) counted.set(iso(t), { date: iso(t), signups: 0, bookings: 0, listings: 0, gmv: 0, booked: [], done: [] });
    const day = (s: string) => s.slice(0, 10);
    for (const u of users) { const r = counted.get(day(u.createdAt)); if (r) r.signups += 1; }
    for (const l of listings) { const r = counted.get(day(l.createdAt)); if (r) r.listings += 1; }
    for (const b of bookings) {
      const r = counted.get(day(b.createdAt));
      // A request sent to several workers at once: the ones that lost the race are not separate requests.
      if (r && b.closedReason !== "taken" && b.closedReason !== "group-cancelled") {
        const add = (k: keyof Steps) => { r[k] = (r[k] ?? 0) + 1; };
        add("asked");
        if (b.acceptedAt) add("accepted");
        if (b.visitCode) add("paid");
        if (b.status === "Completed") add("completed");
        if (b.status === "Awaiting payment") add("waiting");
        if (b.status === "Expired" && b.acceptedAt && !b.visitCode) add("unpaid");
        if (b.status === "Expired" && !b.acceptedAt) add("noReply");
        if (b.status === "Declined") add("declined");
      }
      if (!r || b.status === "Cancelled" || b.status === "Expired" || b.status === "Declined") continue;
      r.bookings += 1; r.gmv += b.total;
      if (r.booked.length < 500 && !r.booked.includes(b.customerId)) r.booked.push(b.customerId);
      if (b.status === "Completed" && r.done.length < 500 && !r.done.includes(b.customerId)) r.done.push(b.customerId);
    }
    // Keep closed days (older than the fresh window) for next time.
    let changed = false;
    for (const [d, row] of counted) if (d < iso(fresh) && !saved[d]) { saved[d] = row; changed = true; }
    for (const d of Object.keys(saved)) if (d < iso(todayStart - 400 * DAY)) { delete saved[d]; changed = true; }
    if (changed) await this.store.set<MetaDoc<{ rows: Record<string, Day> }>>("meta", { id: "rollup", value: { rows: saved }, updatedAt: this.clock() });
    const all: Day[] = [];
    for (let t = first; t <= todayStart; t += DAY) {
      const d = iso(t);
      all.push(counted.get(d) ?? saved[d] ?? { date: d, signups: 0, bookings: 0, listings: 0, gmv: 0, booked: [], done: [] });
    }
    const cutoff = iso(todayStart - (days - 1) * DAY);
    const recent = all.filter((r) => r.date >= cutoff);
    // Only days counted with the per-booking steps are used, so older saved days cannot make the numbers look too low.
    const counted2 = recent.filter((r) => r.asked !== undefined);
    const total = (k: keyof Steps) => counted2.reduce((n, r) => n + (r[k] ?? 0), 0);
    const payment = {
      from: counted2[0]?.date ?? "",
      days: counted2.length,
      asked: total("asked"),
      accepted: total("accepted"),
      paid: total("paid"),
      completed: total("completed"),
      unpaid: total("unpaid"),
      waiting: total("waiting"),
      noReply: total("noReply"),
      declined: total("declined"),
    };
    const bookedPeople = new Set(recent.flatMap((r) => r.booked));
    const donePeople = new Set(recent.flatMap((r) => r.done));
    return {
      days,
      payment,
      series: all.slice(-days * 2).map(({ booked: _b, done: _d, asked: _a, accepted: _ac, paid: _p, completed: _c, unpaid: _u, waiting: _w, noReply: _n, declined: _dc, ...r }) => r),
      funnel: [
        { step: "New people", value: recent.reduce((n, r) => n + r.signups, 0) },
        { step: "Asked for a booking", value: bookedPeople.size },
        { step: "Finished a booking", value: donePeople.size },
      ],
      builtAt: this.clock(),
    };
  }
  /** A money check staff can run any time: finds bookings and payments that do not agree with each other. Read-only. */
  async reconcile() {
    const since = new Date(new Date(this.clock()).getTime() - 14 * 86_400_000).toISOString();
    const [bookings, pays] = await Promise.all([
      this.store.query<BookingDoc>("bookings", { where: [["createdAt", ">=", since]], orderBy: ["createdAt", "desc"], limit: 1000 }),
      this.store.query<PaymentDoc>("payments", { where: [["at", ">=", since]], orderBy: ["at", "desc"], limit: 2000 }),
    ]);
    const paid = new Map<string, PaymentDoc>();
    const refunds = new Map<string, PaymentDoc>();
    for (const p of pays) {
      if (p.kind === "booking" && p.status !== "Failed") paid.set(p.ref, p);
      if (p.kind === "refund") refunds.set(p.ref, p);
    }
    const problems: { booking: string; problem: string }[] = [];
    const ON = ["Confirmed", "In progress", "Awaiting confirmation", "Completed", "Disputed"];
    const OFF = ["Cancelled", "Declined", "Expired"];
    for (const b of bookings) {
      const p = paid.get(b.id);
      if (ON.includes(b.status) && b.advance > 0 && !p) problems.push({ booking: b.id, problem: "Booking is confirmed but no payment record was found." });
      if (OFF.includes(b.status) && p?.status === "Paid" && !refunds.has(b.id)) problems.push({ booking: b.id, problem: "Booking is closed and paid, but no refund was started." });
    }
    const stuck = pays.filter((p) => p.status === "Refund pending" && p.at < new Date(new Date(this.clock()).getTime() - 3_600_000).toISOString());
    for (const p of stuck) problems.push({ booking: p.ref, problem: "A refund has been pending for over an hour." });
    const negative = (await this.store.query<UserDoc>("users", { where: [["wallet", "<", 0]], limit: 20 })).map((u) => ({ booking: "", problem: `Wallet of ${u.id} is negative (₹${u.wallet}).` }));
    return { checkedAt: this.clock(), bookings: bookings.length, payments: pays.length, problems: [...problems, ...negative] };
  }
  adminWorkers() {
    return this.store.query<WorkerDoc>("workers", { orderBy: ["updatedAt", "desc"], limit: 300 }).then((r) => r.map(withoutMedia));
  }
  adminUsers() {
    return this.store.query<UserDoc>("users", { orderBy: ["createdAt", "desc"], limit: 300 });
  }
  /**
   * The team's booking list. A booking with an open problem also carries both people's names and numbers, so a dispute can be
   * settled by calling the customer and the worker straight away.
   */
  async adminBookings() {
    const rows = await this.store.query<BookingDoc>("bookings", { orderBy: ["updatedAt", "desc"], limit: 200 });
    const open = rows.filter((b) => b.status === "Disputed" || b.issueStatus === "Open");
    const ids = [...new Set(open.map((b) => b.workerId))];
    const workers = new Map((await Promise.all(ids.map((id) => this.store.get<WorkerDoc>("workers", id)))).filter(Boolean).map((w) => [w!.id, w!]));
    const customers = new Map(
      (await Promise.all([...new Set(open.map((b) => b.customerId))].map((id) => this.store.get<UserDoc>("users", id)))).filter(Boolean).map((u) => [u!.id, u!]),
    );
    return rows.map((b) => {
      if (!open.includes(b)) return b;
      const w = workers.get(b.workerId);
      const u = customers.get(b.customerId);
      return {
        ...b,
        customerName: b.customerName || u?.name || "",
        customerPhone: b.customerPhone || u?.phone || "",
        customerEmail: u?.email ?? "",
        workerPhone: w?.contact?.phone ?? "",
        workerWhatsapp: w?.contact?.whatsapp ?? "",
      };
    });
  }
  async setUserStatus(id: string, status: "Active" | "Suspended", actor: string) {
    const u = await this.mustUserFresh(id);
    await this.store.update("users", id, { status, updatedAt: this.clock() });
    this.userCache.drop(id);
    this.invalidateAdmin();
    await this.notify(id, { userId: id, kind: "system", title: status === "Suspended" ? "Your account is paused" : "Your account is active again", text: status === "Suspended" ? "Contact support if you think this is a mistake." : "You can use SaaraKaam as before.", to: "/support" });
    await this.audit(actor, `User ${u.email || id} → ${status}`);
    await this.bump([id]);
  }
  async setUserFlags(id: string, patch: { verified?: boolean; roleLabel?: string; note?: string }, actor: string) {
    const u = await this.mustUserFresh(id);
    const clean: Record<string, unknown> = { updatedAt: this.clock() };
    if (patch.verified !== undefined) clean["verified"] = patch.verified;
    if (patch.roleLabel !== undefined) clean["roleLabel"] = cleanText(patch.roleLabel, 40);
    if (patch.note !== undefined) clean["note"] = cleanText(patch.note, 300);
    await this.store.update("users", id, clean);
    this.userCache.drop(id);
    this.invalidateAdmin();
    await this.audit(actor, `User ${u.email || id} updated: ${Object.keys(patch).join(", ")}`);
    await this.bump([id]);
  }
  async setWorkerVerified(id: string, verified: boolean, actor: string) {
    const w = await this.store.get<WorkerDoc>("workers", id);
    if (!w) bad("Worker not found.", 404);
    const next = await this.patchWorker(w!, { verified });
    this.invalidateAdmin();
    await this.audit(actor, `Worker ${w!.name} ${verified ? "verified" : "unverified"}`);
    await this.bump([next.ownerId]);
  }
  /**
   * Staff can remove failed jobs from a worker record, for example after a real emergency. The reason is required and
   * goes to the audit log. Only the failed-job count changes: no-show strikes and wallet money stay as they are.
   */
  async forgiveFailedJobs(id: string, count: number, note: string, actor: string) {
    const w = await this.store.get<WorkerDoc>("workers", id);
    if (!w) bad("Worker not found.", 404);
    const had = w!.failedJobs ?? 0;
    if (had <= 0) bad("This worker has no failed jobs to forgive.", 400);
    const removed = Math.min(Math.max(1, Math.round(count)), had);
    const next = await this.patchWorker(w!, { failedJobs: had - removed });
    this.invalidateAdmin();
    await this.audit(actor, `Forgave ${removed} failed job${removed === 1 ? "" : "s"} for ${w!.name}: ${note}`);
    await this.bump([next.ownerId]);
    return { failedJobs: next.failedJobs ?? 0, forgiven: removed };
  }
  private async mustUserFresh(id: string): Promise<UserDoc> {
    // One server (Render): userCache already holds this for 120 s and bump() refreshes it on local writes.
    // Serverless: many instances, so always read the authoritative store.
    if (config.serverless) return (await this.store.get<UserDoc>("users", id)) ?? bad("Person not found.", 404);
    return (await this.user(id)) ?? bad("Person not found.", 404);
  }
  auditLog() {
    return this.store.query<AuditDoc>("audit", { orderBy: ["at", "desc"], limit: 200 });
  }
}

const clampInt = (v: number | undefined, lo: number, hi: number, keep: number) =>
  v === undefined || !Number.isFinite(v) ? keep : Math.min(hi, Math.max(lo, Math.round(v)));
const withMediaKept = (w: Worker, at: string): WorkerDoc => ({ ...w, updatedAt: at });

function overviewOf(users: UserDoc[], workers: Worker[], bookings: BookingDoc[]) {
  const by = (s: string) => bookings.filter((b) => b.status === s).length;
  return {
    users: users.length,
    workers: workers.length,
    pendingWorkers: workers.filter((w) => w.status === "Pending review").length,
    bookings: { total: bookings.length, requested: by("Requested"), confirmed: by("Confirmed"), completed: by("Completed"), disputed: by("Disputed") },
    platformChargesCollected: bookings.filter((b) => b.txn).reduce((sum, b) => sum + b.fee - b.creditUsed, 0),
  };
}
