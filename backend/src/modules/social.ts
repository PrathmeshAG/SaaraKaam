import { z } from "zod";
import { config } from "../config.js";
import type { Core } from "../core.js";
import type { UserDoc } from "../domain/docs.js";
import {
  type CategoryDoc, type ConversationDoc, type ReportDoc, type ReviewDoc, type SuggestionDoc, type TicketDoc,
  RateLimit, appendMessage, cleanMessage, conversationId,
} from "../domain/social.js";
import { bad } from "../errors.js";
import { cleanText, containsPhoneNumber, findSplitLeak, isChatTemplate, CHAT_OPEN_STATUSES, LEAK_MESSAGE, TEMPLATE_ONLY_MESSAGE } from "../shared/contact.js";
import { seedCategories } from "../shared/admin-data.js";
import { jobPostCreditsId, type JobPostCredits } from "../shared/payments.js";
import { newId } from "../security.js";
import { TtlCache } from "../store/cache.js";
import type { Module } from "./index.js";

const id = z.string().regex(/^[A-Za-z0-9_-]{4,200}$/, "Bad id.");
let coreRef: Core;
let chatOpenRef: (x: string, y: string) => Promise<boolean>;

export const socialModule: Module = {
  name: "social",

  register(app, core, h) {
    coreRef = core;
    const store = core.store;
    const sendLimit = new RateLimit(30, 60_000);
    /** Free chat opens only when these two people have a paid, accepted-stage booking together. */
    const chatOpen = async (x: string, y: string) => {
      const [p, q] = await Promise.all([
        store.query<{ id: string; status: string }>("bookings", { where: [["customerId", "==", x], ["workerOwnerId", "==", y]], limit: 10 }),
        store.query<{ id: string; status: string }>("bookings", { where: [["customerId", "==", y], ["workerOwnerId", "==", x]], limit: 10 }),
      ]);
      return [...p, ...q].some((b) => CHAT_OPEN_STATUSES.includes(b.status));
    };
    chatOpenRef = chatOpen;
    const reportLimit = new RateLimit(8, 3_600_000);
    const ticketLimit = new RateLimit(5, 3_600_000);
    // Dropped by stale() whenever a review or category changes, so it can be kept long. A reload reads up to 350 documents.
    const pub = new TtlCache<{ reviews: ReviewDoc[]; categories: CategoryDoc[] }>(config.serverless ? 30_000 : 900_000, 1);
    let pubVersion = 0;
    const stale = () => {
      pub.clear();
      pubVersion += 1;
    };
    const nameOf = (u: UserDoc) => u.name || u.email.split("@")[0] || "Someone";

    // ----- public: shop reviews and categories -----
    const loadPublic = async () => {
      const [reviews, categories] = await Promise.all([
        store.query<ReviewDoc>("shopReviews", { orderBy: ["at", "desc"], limit: 150 }),
        store.query<CategoryDoc>("categories", { limit: 200 }),
      ]);
      if (categories.length === 0) {
        const seeds = seedCategories();
        for (const c of seeds) await store.set("categories", c);
        return { reviews, categories: seeds as CategoryDoc[] };
      }
      return { reviews, categories };
    };
    app.get("/social/public", async (req, reply) => {
      const data = (await pub.get("p", loadPublic)) ?? (await loadPublic());
      const etag = `W/"s${pubVersion}-${data.reviews.length}-${data.categories.length}"`;
      void reply.header("etag", etag).header("cache-control", "public, max-age=15");
      if (req.headers["if-none-match"] === etag) return reply.code(304).send();
      return { reviews: data.reviews.map(({ userId: _u, ...r }) => r), categories: data.categories };
    });
    app.post("/shops/:id/review", async (req) => {
      const a = await h.user(req);
      const b = h.parse(z.object({ rating: z.number().min(1).max(5), text: z.string().max(300) }), req.body);
      const text = cleanText(b.text, 300);
      if (text.length < 5) bad("Write a few words about your visit.");
      if (containsPhoneNumber(text)) bad("Do not write phone numbers.");
      const u = await core.mustUser(a.userId);
      const shopId = h.idParam(req);
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(shopId)) bad("Bad shop.");
      await store.set<ReviewDoc>("shopReviews", {
        id: `${shopId}:${a.userId}`, shopId, userId: a.userId, name: nameOf(u),
        rating: Math.round(b.rating), text, at: core.clock(),
      });
      stale();
      return { ok: true };
    });

    // ----- chat -----
    /** Third attempt to share contact details in an hour: staff get a report and the person a clear warning. */
    const strikes = new Map<string, { n: number; since: number }>();
    const leakStrike = async (userId: string, msgId: string) => {
      const now = Date.now();
      const s = strikes.get(userId);
      const cur = !s || now - s.since > 3_600_000 ? { n: 1, since: now } : { n: s.n + 1, since: s.since };
      strikes.set(userId, cur);
      if (cur.n !== 3) return;
      const u = await core.mustUser(userId);
      await store.set<ReportDoc>("reports", {
        id: `leak-${userId}-${now}`, targetType: "User", targetId: userId, targetName: nameOf(u),
        reason: "Tried to take bookings off the platform", details: "Three blocked attempts to share contact details in chat within an hour.",
        severity: "Medium", reporterId: "system", reporter: "SaaraKaam system", status: "Open",
        createdAt: core.clock(), resolution: "", notes: [],
      });
      await core.notify(userId, { userId, kind: "admin", title: "Please keep bookings on SaaraKaam", text: "Sharing phone numbers or social handles skips the protection of a booking. Repeated attempts can pause your account.", to: "/support" });
      void msgId;
    };
    app.post("/conversations", async (req) => {
      const a = await h.user(req);
      const b = h.parse(z.object({ withUserId: z.string().min(3).max(80), role: z.string().max(60).default(""), topic: z.string().max(80).default("Chat"), myRole: z.string().max(60).default(""), kind: z.enum(["booking", "job"]).default("booking") }), req.body);
      if (b.withUserId === a.userId) bad("You cannot message yourself.");
      const other = await store.get<UserDoc>("users", b.withUserId);
      if (!other || other.status !== "Active") bad("This person cannot be messaged.", 404);
      const me = await core.mustUser(a.userId);
      const cid = conversationId(a.userId, b.withUserId, b.topic);
      const have = await store.get<ConversationDoc>("conversations", cid);
      if (have) return { id: cid };
      const members = [a.userId, b.withUserId].sort() as [string, string];
      const mine = members[0] === a.userId;
      const doc: ConversationDoc = {
        id: cid, members,
        names: mine ? [nameOf(me), nameOf(other!)] : [nameOf(other!), nameOf(me)],
        roles: mine ? [cleanText(b.myRole, 60), cleanText(b.role, 60)] : [cleanText(b.role, 60), cleanText(b.myRole, 60)],
        topic: cleanText(b.topic, 80), unread: [0, 0], lastAt: core.clock(), recent: [],
        ...(b.kind === "job" ? { kind: "job" as const } : {}),
      };
      await store.set("conversations", doc);
      await core.touch([a.userId]);
      return { id: cid };
    });
    app.post("/conversations/:id/messages", async (req) => {
      const a = await h.user(req);
      const b = h.parse(z.object({ id, text: z.string().max(1200) }), req.body);
      if (!sendLimit.allow(a.userId)) bad("You are sending messages very fast. Wait a moment.", 429);
      const conv0 = await store.get<ConversationDoc>("conversations", h.idParam(req));
      if (!conv0 || !conv0.members.includes(a.userId)) bad("Conversation not found.", 404);
      const peer = conv0!.members.find((m) => m !== a.userId) as string;
      // The ready-made-messages rule and the contact-detail block exist to keep a customer and a worker from booking outside
      // SaaraKaam. An employer and a job seeker are not booking anything, so they talk freely.
      const isJob = conv0!.kind === "job";
      const open = isJob || (await chatOpen(a.userId, peer));
      let text: string | { error: string; leak?: boolean } = isJob ? cleanText(b.text, 1000) || { error: "Write a message first." } : cleanMessage(b.text);
      if (typeof text === "string" && !open && !isChatTemplate(text)) bad(TEMPLATE_ONLY_MESSAGE);
      if (typeof text === "string" && !isJob) {
        const mine = conv0!.recent.filter((m) => m.from === a.userId).map((m) => m.text);
        if (findSplitLeak(mine, text)) text = { error: LEAK_MESSAGE, leak: true };
      }
      if (typeof text !== "string") {
        if (text.leak) await leakStrike(a.userId, b.id);
        bad(text.error);
      }
      const at = core.clock();
      const result = await store.tx(async (tx) => {
        const c = await tx.get<ConversationDoc>("conversations", h.idParam(req));
        if (!c || !c.members.includes(a.userId)) return bad("Conversation not found.", 404);
        if (c.recent.some((m) => m.id === b.id)) return { c, notify: false };
        const idx = c.members.indexOf(a.userId) as 0 | 1;
        const wasZero = c.unread[idx === 0 ? 1 : 0] === 0;
        const next = appendMessage(c, a.userId, text as string, b.id, at);
        await tx.set("conversations", next);
        return { c: next, notify: wasZero };
      });
      const other = result.c.members.find((m) => m !== a.userId) as string;
      if (result.notify) {
        const mine = result.c.members.indexOf(a.userId);
        await core.notify(other, { userId: other, kind: "message", title: `New message from ${result.c.names[mine === 0 ? 1 : 0] === undefined ? "someone" : result.c.names[mine]}`, text: (text as string).slice(0, 80), to: `/messages?c=${encodeURIComponent(result.c.id)}` });
      }
      await core.touch([a.userId, other]);
      return { ok: true };
    });
    app.post("/conversations/:id/read", async (req) => {
      const a = await h.user(req);
      await store.tx(async (tx) => {
        const c = await tx.get<ConversationDoc>("conversations", h.idParam(req));
        if (!c || !c.members.includes(a.userId)) return bad("Conversation not found.", 404);
        const idx = c.members.indexOf(a.userId) as 0 | 1;
        if (c.unread[idx] === 0) return;
        const unread: [number, number] = [...c.unread];
        unread[idx] = 0;
        await tx.set("conversations", { ...c, unread });
      });
      await core.touch([a.userId]);
      return { ok: true };
    });

    // ----- reports and tickets -----
    /** Several different people reporting the same live listing or worker hides it until staff look. */
    const autoHide = async (targetType: string, targetId: string, targetName: string) => {
      const limit = config.autoHideReports;
      if (limit <= 0 || (targetType !== "Listing" && targetType !== "Worker")) return;
      const rows = await store.query<ReportDoc>("reports", { where: [["targetId", "==", targetId]], limit: 50 });
      const people = new Set(
        rows.filter((r) => r.targetType === targetType && (r.status === "Open" || r.status === "Investigating")).map((r) => r.reporterId),
      );
      if (people.size < limit) return;
      const why = `Hidden automatically after ${people.size} reports. Staff will review.`;
      const who = "System (auto-hide)";
      if (targetType === "Listing") {
        const l = await store.get<{ id: string; status: string; title: string; ownerId: string }>("listings", targetId);
        if (!l || l.status !== "Live") return;
        await store.update("listings", l.id, { status: "Flagged", reason: why, updatedAt: core.clock() });
        await core.notify(l.ownerId, { userId: l.ownerId, kind: "admin", title: "Your post is under review", text: `“${l.title}” was hidden after reports. Staff will check it.`, to: "/activity" });
        await core.audit(who, `${l.title} → Flagged (${people.size} reports)`);
        await core.touch([l.ownerId]);
      } else {
        const w = await core.workers.get(targetId);
        if (!w || w.status !== "Live") return;
        await core.setWorkerStatus(targetId, "Pending review", why, who);
      }
      for (const r of rows) if (r.targetType === targetType && r.status === "Open") await store.update("reports", r.id, { severity: "High" });
      void targetName;
    };
    app.post("/reports", async (req) => {
      const a = await h.user(req);
      const b = h.parse(z.object({
        id, targetType: z.enum(["Listing", "User", "Message", "Booking", "Worker"]), targetId: z.string().max(120),
        targetName: z.string().max(120), reason: z.string().min(2).max(100), details: z.string().max(600).default(""),
        severity: z.enum(["Low", "Medium", "High"]).default("Medium"),
      }), req.body);
      const prev = await store.get<ReportDoc>("reports", b.id);
      if (prev) {
        if (prev.reporterId !== a.userId) bad("That id is taken.", 409);
        return { ok: true };
      }
      if (!reportLimit.allow(a.userId)) bad("You have sent many reports. Wait a while.", 429);
      const mine = await store.query<ReportDoc>("reports", { where: [["reporterId", "==", a.userId]], limit: 100 });
      if (mine.some((r) => r.targetId === b.targetId && (r.status === "Open" || r.status === "Investigating")))
        bad("You already reported this. The team is looking at it.", 409);
      const u = await core.mustUser(a.userId);
      await store.set<ReportDoc>("reports", {
        ...b, reason: cleanText(b.reason, 100), details: cleanText(b.details, 600), targetName: cleanText(b.targetName, 120),
        reporterId: a.userId, reporter: nameOf(u), status: "Open", createdAt: core.clock(), resolution: "", notes: [],
      });
      await autoHide(b.targetType, b.targetId, b.targetName);
      // The team hears about it at once, so a report never waits unseen.
      void core.tellStaff("New report", `${b.targetType}: ${cleanText(b.targetName, 60)} · ${cleanText(b.reason, 60)}`, "/admin/reports").catch(() => undefined);
      await core.notify(a.userId, { userId: a.userId, kind: "system", title: "Report received", text: `Thanks. The team will review “${cleanText(b.targetName, 60)}”.`, to: "/notifications" });
      await core.touch([a.userId]);
      return { ok: true };
    });
    app.post("/tickets", async (req) => {
      const a = await h.user(req);
      const b = h.parse(z.object({ id, subject: z.string().min(3).max(120), message: z.string().min(5).max(1500) }), req.body);
      const prev = await store.get<TicketDoc>("tickets", b.id);
      if (prev) {
        if (prev.userId !== a.userId) bad("That id is taken.", 409);
        return { ok: true };
      }
      if (!ticketLimit.allow(a.userId)) bad("You have sent many requests. Wait a while.", 429);
      const user = await core.mustUser(a.userId);
      const worker = user.workerId ? await store.get<{ id: string; plan?: string; planLeft?: number }>("workers", user.workerId) : undefined;
      const activeWorkerPlan = (worker?.planLeft ?? 0) > 0 && ["ustaad", "karigar", "mistri"].includes(worker?.plan ?? "")
        ? worker!.plan as "ustaad" | "karigar" | "mistri"
        : "free";
      const supportPlan = activeWorkerPlan;
      const credits = await store.get<{ id: string; value: JobPostCredits }>("meta", jobPostCreditsId(a.userId));
      const businessPremium = credits?.value.planId === "premium" && credits.value.expiresAt > core.clock();
      const priority = businessPremium || supportPlan === "ustaad" ? "Urgent" : supportPlan === "karigar" ? "Priority" : "Standard";
      await store.set<TicketDoc>("tickets", { id: b.id, userId: a.userId, subject: cleanText(b.subject, 120), message: cleanText(b.message, 1500), at: core.clock(), status: "Received", answer: "", answeredAt: "", priority, supportPlan });
      void core.tellStaff(`${priority} support request`, cleanText(b.subject, 80), "/admin/reports").catch(() => undefined);
      await core.notify(a.userId, { userId: a.userId, kind: "system", title: "Support request received", text: `“${cleanText(b.subject, 60)}”. We will reply here.`, to: "/support" });
      await core.touch([a.userId]);
      return { ok: true };
    });

    // ----- admin -----
    app.post("/admin/reports/:id", async (req) => {
      const adm = h.admin(req);
      const b = h.parse(z.object({ status: z.enum(["Open", "Investigating", "Resolved", "Dismissed"]), resolution: z.string().max(300).default(""), note: z.string().max(300).default("") }), req.body);
      const r = await store.get<ReportDoc>("reports", h.idParam(req));
      if (!r) bad("Report not found.", 404);
      const note = cleanText(b.note, 300);
      await store.update("reports", r!.id, { status: b.status, resolution: cleanText(b.resolution, 300), notes: note ? [...r!.notes, note] : r!.notes });
      if (b.status === "Resolved" || b.status === "Dismissed")
        await core.notify(r!.reporterId, { userId: r!.reporterId, kind: "admin", title: `Your report was ${b.status.toLowerCase()}`, text: b.resolution || r!.targetName, to: "/notifications" });
      await core.audit(adm.label ?? "admin", `Report ${r!.id} → ${b.status}`);
      await core.touch([r!.reporterId]);
      return { ok: true };
    });
    app.post("/admin/tickets/:id/answer", async (req) => {
      const adm = h.admin(req);
      const b = h.parse(z.object({ answer: z.string().min(2).max(1500) }), req.body);
      const t = await store.get<TicketDoc>("tickets", h.idParam(req));
      if (!t) bad("Ticket not found.", 404);
      await store.update("tickets", t!.id, { status: "Answered", answer: cleanText(b.answer, 1500), answeredAt: core.clock() });
      await core.notify(t!.userId, { userId: t!.userId, kind: "admin", title: "Support replied", text: cleanText(b.answer, 80), to: "/support" });
      await core.audit(adm.label ?? "admin", `Ticket ${t!.id} answered`);
      await core.touch([t!.userId]);
      return { ok: true };
    });
    app.post("/admin/categories", async (req) => {
      const adm = h.admin(req, "reviewer");
      const b = h.parse(z.object({
        name: z.string().trim().min(3).max(60),
        slug: z.string().trim().min(3).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase URL slug with hyphens."),
        icon: z.string().trim().min(1).max(80),
        image: z.string().trim().url().max(2048),
      }).strict(), req.body);
      const all = await store.query<CategoryDoc>("categories", { limit: 500 });
      if (all.some((c) => (c.slug ?? c.id).toLowerCase() === b.slug!.toLowerCase())) bad("That category slug is already in use.", 409);
      if (all.some((c) => c.name.trim().toLowerCase() === b.name!.toLowerCase())) bad("That category name already exists.", 409);
      const category: CategoryDoc = {
        id: b.slug, slug: b.slug, name: cleanText(b.name, 60), icon: b.icon, image: b.image,
        enabled: true, source: "community", createdAt: core.clock(),
      };
      await store.set<CategoryDoc>("categories", category);
      await core.audit(adm.label ?? "admin", `Category “${category.name}” added`);
      stale();
      return { category };
    });
    app.post("/admin/categories/:id", async (req) => {
      const adm = h.admin(req);
      const b = h.parse(z.object({
        name: z.string().trim().min(3).max(60),
        slug: z.string().trim().min(3).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        icon: z.string().trim().min(1).max(80),
        image: z.string().trim().url().max(2048),
        enabled: z.boolean(),
      }).partial(), req.body);
      const c = await store.get<CategoryDoc>("categories", h.idParam(req));
      if (!c) bad("Category not found.", 404);
      const all = await store.query<CategoryDoc>("categories", { limit: 500 });
      if (b.slug !== undefined && all.some((item) => item.id !== c!.id && (item.slug ?? item.id).toLowerCase() === b.slug!.toLowerCase()))
        bad("That category slug is already in use.", 409);
      if (b.name !== undefined && all.some((item) => item.id !== c!.id && item.name.trim().toLowerCase() === b.name!.toLowerCase()))
        bad("That category name already exists.", 409);
      const patch: Record<string, unknown> = {};
      if (b.name !== undefined) patch["name"] = cleanText(b.name, 60);
      if (b.slug !== undefined) patch["slug"] = b.slug;
      if (b.icon !== undefined) patch["icon"] = b.icon;
      if (b.image !== undefined) patch["image"] = b.image;
      if (b.enabled !== undefined) patch["enabled"] = b.enabled;
      await store.update("categories", c!.id, patch);
      await core.audit(adm.label ?? "admin", `Category “${c!.name}” updated`);
      stale();
      return { ok: true };
    });
    app.delete("/admin/categories/:id", async (req) => {
      const adm = h.admin(req);
      const c = await store.get<CategoryDoc>("categories", h.idParam(req));
      if (!c) bad("Category not found.", 404);
      await store.update("categories", c!.id, { enabled: false, deletedAt: core.clock() });
      await core.audit(adm.label ?? "admin", `Category “${c!.name}” archived`);
      stale();
      return { ok: true, archived: true };
    });
    app.post("/admin/suggestions/:id", async (req) => {
      const adm = h.admin(req);
      const b = h.parse(z.object({ decision: z.enum(["approve", "reject", "merge"]), mergeInto: z.string().max(60).default("") }), req.body);
      const s = await store.get<SuggestionDoc>("suggestions", h.idParam(req));
      if (!s) bad("Suggestion not found.", 404);
      if (s!.status !== "Pending") bad("This suggestion was already decided.", 409);
      if (b.decision === "merge" && !b.mergeInto) bad("Choose a category to merge into.");
      const status = b.decision === "approve" ? "Approved" : b.decision === "merge" ? "Merged" : "Rejected";
      await store.update("suggestions", s!.id, { status, mergedInto: b.decision === "merge" ? cleanText(b.mergeInto, 60) : "" });
      if (status === "Approved") {
        const all = await store.query<CategoryDoc>("categories", { limit: 300 });
        if (!all.some((c) => c.name.toLowerCase() === s!.name.toLowerCase()))
          await store.set<CategoryDoc>("categories", { id: `cat-${s!.id}`, name: s!.name, enabled: true, source: "community" });
        stale();
      }
      if (s!.requesterId)
        await core.notify(s!.requesterId, { userId: s!.requesterId, kind: "admin", title: `Category suggestion ${status.toLowerCase()}`, text: status === "Merged" ? `“${s!.name}” was merged into ${b.mergeInto}.` : `“${s!.name}” was ${status.toLowerCase()}.`, to: "/explore" });
      await core.audit(adm.label ?? "admin", `Suggestion “${s!.name}” ${status.toLowerCase()}`);
      if (s!.requesterId) await core.touch([s!.requesterId]);
      return { ok: true };
    });
  },

  async snapshot(userId) {
    const store = coreRef.store;
    const [conversations, reports, tickets] = await Promise.all([
      store.query<ConversationDoc>("conversations", { where: [["members", "array-contains", userId]], orderBy: ["lastAt", "desc"], limit: 30 }),
      store.query<ReportDoc>("reports", { where: [["reporterId", "==", userId]], orderBy: ["createdAt", "desc"], limit: 50 }),
      store.query<TicketDoc>("tickets", { where: [["userId", "==", userId]], orderBy: ["at", "desc"], limit: 50 }),
    ]);
    const opens = await Promise.all(
      conversations.map((c) => (c.kind === "job" ? true : chatOpenRef(userId, c.members.find((m) => m !== userId) as string))),
    );
    return {
      conversations: conversations.map((c, i) => {
        const me = c.members.indexOf(userId) as 0 | 1;
        const other = (me === 0 ? 1 : 0) as 0 | 1;
        return {
          id: c.id, open: opens[i] ?? false, ...(c.kind ? { kind: c.kind } : {}), withUserId: c.members[other], name: c.names[other], role: c.roles[other], topic: c.topic,
          unread: c.unread[me], messages: c.recent.map((m) => ({ id: m.id, text: m.text, at: m.at, own: m.from === userId })),
        };
      }),
      reports: reports.map(({ reporterId: _r, ...r }) => r),
      tickets: tickets.map(({ supportPlan, ...ticket }) => ({
        ...ticket,
        ...(supportPlan === "ustaad"
          ? { supportLabel: "Special support" }
          : supportPlan === "karigar"
            ? { supportLabel: "Priority support" }
            : supportPlan === "free" && ticket.priority === "Urgent"
              ? { supportLabel: "Priority help" }
              : {}),
      })),
    };
  },

  adminCollections: ["reports", "tickets", "suggestions", "categories"] as const,
  async adminSnapshot() {
    const store = coreRef.store;
    const [reports, tickets, suggestions, categories] = await Promise.all([
      store.query<ReportDoc>("reports", { orderBy: ["createdAt", "desc"], limit: 200 }),
      store.query<TicketDoc>("tickets", { orderBy: ["at", "desc"], limit: 200 }),
      store.query<SuggestionDoc>("suggestions", { orderBy: ["createdAt", "desc"], limit: 200 }),
      store.query<CategoryDoc>("categories", { limit: 300 }),
    ]);
    // The team needs to know who wrote: name, contact, and what kind of account it is.
    const senders = new Map<string, unknown>();
    for (const id of new Set(tickets.map((t) => t.userId))) {
      const [u, biz] = await Promise.all([store.get<UserDoc>("users", id), store.get<{ id: string }>("businesses", id)]);
      senders.set(id, u ? { id, name: u.name || u.email.split("@")[0] || "", email: u.email, phone: u.phone || "", city: [u.locality, u.city].filter(Boolean).join(", "), status: u.status, kind: [u.workerId ? "Worker" : "", biz ? "Business" : ""].filter(Boolean).join(" + ") || "Customer / job seeker" } : { id, name: "Deleted account", email: "", phone: "", city: "", status: "Deleted", kind: "" });
    }
    return { reports, tickets: tickets.map((t) => ({ ...t, sender: senders.get(t.userId) })), suggestions, categories };
  },
};
void newId;
