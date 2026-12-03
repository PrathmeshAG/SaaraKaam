import { createHash } from "node:crypto";
import { config } from "../config.js";
import { canAccessBusinessFlow, isLegacyBusinessJob } from "../business-flow.js";
import { z } from "zod";
import { cityDistanceKm } from "../shared/geo.js";
/** Jobs farther than this are not shown as open to apply. */
const MAX_JOB_KM = 200;
import { bad } from "../errors.js";
import { cleanText, containsPhoneNumber, expectedPayProblem } from "../shared/contact.js";
import {
  type ApplicationDoc, type ApplicationStatus, type BusinessDoc, type ListingDoc, type PostedJob,
  cleanInterview, jobApplicantCap, jobPostQuote, nextStatus, publicListing, statusForNewPost, statusForNewJob,
} from "../domain/jobs.js";
import type { MetaDoc, PaymentDoc, UserDoc } from "../domain/docs.js";
import { jobPostCreditsId, type JobPostCredits } from "../shared/payments.js";
import { newId } from "../security.js";
import { TtlCache } from "../store/cache.js";
import { RateLimit } from "../domain/social.js";
import type { Core } from "../core.js";
import type { Module } from "./index.js";
import type { ListingStatus } from "../shared/admin-data.js";

const id = z.string().regex(/^[A-Za-z0-9_-]{4,60}$/, "Bad id.");
const list = (max: number, n = 12) => z.array(z.string().max(max)).max(n).default([]);
const method = z.enum(["UPI", "Card", "Netbanking", "Wallet"]).default("UPI");

const workBody = z.object({
  id, title: z.string().min(3).max(120), workKind: z.string().max(40).default(""),
  people: z.number().int().min(1).max(100).default(1), when: z.string().max(60).default(""),
  location: z.string().max(80).default(""), budget: z.string().max(20).default(""),
  skills: list(40), category: z.string().max(60), description: z.string().max(1000).default(""),
  suggestion: z.object({ name: z.string().min(2).max(40), parent: z.string().max(60) }).nullable().default(null),
});
const jobBody = z.object({
  id, title: z.string().min(3).max(120), category: z.string().max(60), description: z.string().max(1500).default(""),
  skills: list(40), city: z.string().max(40), area: z.string().max(60).default(""), planId: z.string().max(30), method,
  razorpay_order_id: z.string().max(60).optional(), razorpay_payment_id: z.string().max(60).optional(), razorpay_signature: z.string().max(200).optional(),
  /** Check the listing only (every rule, nothing saved, nothing charged). The screen asks this BEFORE it opens the payment. */
  dryRun: z.boolean().optional(),
  job: z.object({
    address: z.string().max(200), mapsUrl: z.string().max(300).default(""), hrName: z.string().max(60).default(""),
    hrPhone: z.string().max(20), shift: z.string().max(80).default(""), vacancies: z.number().int().min(1).max(500),
    perks: list(60, 8), experience: z.string().max(60).default(""), interviewDays: z.string().max(60).default(""),
    interviewTime: z.string().max(60).default(""), bring: list(40, 8),
    jobType: z.enum(["Full-time", "Part-time", "Temporary"]), salary: z.string().max(60),
  }),
});
const businessBody = z.object({
  name: z.string().max(80), category: z.string().max(60), city: z.string().max(40), locality: z.string().max(60),
  about: z.string().max(600), address: z.string().max(200), mapsUrl: z.string().max(300), hrName: z.string().max(60),
  hrPhone: z.string().max(20), hours: z.string().max(60),
}).partial();
const applyBody = z.object({
  id, jobId: z.string().min(1).max(80), title: z.string().min(1).max(120), employer: z.string().max(80).default(""),
  note: z.string().max(600).default(""), phone: z.string().max(20).default(""),
  availability: z.string().max(60).default(""), expectedPay: z.string().max(40).default(""),
});
const interviewBody = z.object({
  date: z.string().max(10), time: z.string().max(5), message: z.string().max(200).default(""),
  address: z.string().max(200).optional(), mapsUrl: z.string().max(300).optional(),
  hrName: z.string().max(60).optional(), hrPhone: z.string().max(20).optional(), bring: list(40, 8).optional(),
});

const ACTIVE: ApplicationStatus[] = ["Application sent", "Under review", "Shortlisted", "Interview scheduled", "Hired"];

let coreRef: Core;
export const jobsModule: Module = {
  name: "jobs",

  register(app, core, h) {
    coreRef = core;
    const store = core.store;
    // The list is dropped the moment a listing changes (see changed()), so it can be kept for a long time. Each reload reads up to
    // 100 documents from the database, and every open browser tab asks every minute: 20 seconds here ate the free read quota.
    const feed = new TtlCache<ListingDoc[]>(config.serverless ? 20_000 : 900_000, 1);
    const jobPostLimit = new RateLimit(3, 86_400_000);
    const applicationLimit = new RateLimit(25, 3_600_000);
    let feedVersion = 0;
    const changed = () => {
      feed.clear();
      feedVersion += 1;
    };
    const today = () => core.clock().slice(0, 10);
    const ownerName = async (u: UserDoc) => u.name || u.email;

    app.get("/jobs", async (req, reply) => {
      const rows = await feed.get("f", () =>
        store.query<ListingDoc>("listings", { where: [["status", "==", "Live"]], orderBy: ["createdAt", "desc"], limit: 100 }),
      );
      const now = core.clock();
      const live = (rows ?? [])
        .filter((l) => !l.expiresAt || l.expiresAt > now)
        .map(publicListing)
        .sort((a, b) => {
          const aTier = a.promotionUntil && a.promotionUntil > now ? (a.promotionTier ?? 0) : 0;
          const bTier = b.promotionUntil && b.promotionUntil > now ? (b.promotionTier ?? 0) : 0;
          return bTier - aTier || b.createdAt.localeCompare(a.createdAt);
        });
      const etag = `W/"j${feedVersion}-${live.length}-${live[0]?.id ?? ""}"`;
      void reply.header("etag", etag).header("cache-control", "public, max-age=15");
      if (req.headers["if-none-match"] === etag) return reply.code(304).send();
      return { listings: live };
    });

    // ----- work posts and job posts -----
    app.post("/listings/work", async (req) => {
      const a = await h.user(req);
      const b = h.parse(workBody, req.body);
      const u = await core.mustUser(a.userId);
      const settings = await core.settings();
      const text = `${b.title} ${b.description}`;
      if (containsPhoneNumber(text)) bad("Do not write phone numbers. Workers contact you through the app.");
      const prev = await store.get<ListingDoc>("listings", b.id);
      if (prev) {
        if (prev.ownerId !== a.userId) bad("That id is taken.", 409);
        return { listing: prev };
      }
      if (!jobPostLimit.allow(a.userId)) bad("You have posted several jobs today. Please try again tomorrow.", 429);
      const { status, reason } = statusForNewPost(text, settings);
      const at = core.clock();
      const doc: ListingDoc = {
        id: b.id, kind: "Work post", title: cleanText(b.title, 120), owner: await ownerName(u), ownerId: a.userId,
        city: cleanText(b.location, 80) || u.city, locality: u.locality, category: b.category,
        price: b.budget ? `₹${cleanText(b.budget, 20)}` : "Pay to be discussed", createdAt: at, updatedAt: at, status, reason,
        source: "user", people: b.people, when: cleanText(b.when, 60), budget: cleanText(b.budget, 20),
        skills: b.skills.map((s) => cleanText(s, 40)), workKind: b.workKind, description: cleanText(b.description, 1000), expiresAt: "",
      };
      await store.set("listings", doc);
      if (b.suggestion && settings.allowCategorySuggestions) {
        const name = cleanText(b.suggestion.name, 40);
        const dup = await store.query("suggestions", { where: [["nameLower", "==", name.toLowerCase()]], limit: 1 });
        if (dup.length === 0)
          await store.set("suggestions", {
            id: newId("sug"), name, nameLower: name.toLowerCase(), parent: cleanText(b.suggestion.parent, 60),
            requestedBy: doc.owner, requesterId: a.userId, from: doc.title, status: "Pending", mergedInto: "", createdAt: at,
          });
      }
      await core.notify(a.userId, { userId: a.userId, kind: "system", title: "Work post submitted", to: "/activity",
        text: `“${doc.title}” ${status === "Live" ? "is live now." : status === "Flagged" ? "was held for a safety check." : "is waiting for review."}` });
      changed();
      await core.touch([a.userId]);
      return { listing: doc };
    });

    app.post("/listings/job", { preHandler: h.requireBusinessFlow }, async (req) => {
      const a = await h.user(req);
      const b = h.parse(jobBody, req.body);
      const u = await core.mustUser(a.userId);
      const settings = await core.settings();
      const text = `${b.title} ${b.description}`;
      if (containsPhoneNumber(text)) bad("Do not write phone numbers in the title or description.");
      const hr = b.job.hrPhone.replace(/\D/g, "").slice(-10);
      if (!/^[6-9]\d{9}$/.test(hr)) bad("Enter a 10-digit HR number.");
      if (b.job.address.trim().length < 5) bad("Add the shop address.");
      // Every rule above has passed. A listing the server would refuse must never reach the payment screen.
      if (b.dryRun) return { ok: true, listing: null };
      const prev = await store.get<ListingDoc>("listings", b.id);
      if (prev) {
        if (prev.ownerId !== a.userId) bad("That id is taken.", 409);
        return { listing: prev };
      }
      if (!jobPostLimit.allow(a.userId)) bad("You have posted several jobs today. Please try again tomorrow.", 429);
      const at = core.clock();
      const creditId = jobPostCreditsId(a.userId);
      const firstFreeId = `first-free-job-post_${a.userId}`;
      const firstFreeMarker = await store.get<MetaDoc<boolean>>("meta", firstFreeId);
      const creditRow = await store.get<MetaDoc<JobPostCredits>>("meta", creditId);
      const hasCredits = Boolean(
        creditRow?.value.remaining && creditRow.value.expiresAt > at,
      );
      const mine = await store.query<ListingDoc>("listings", {
        where: [["ownerId", "==", a.userId], ["kind", "==", "Job"]],
        limit: 1,
      });
      const firstPostFree = !hasCredits && mine.length === 0 && !firstFreeMarker?.value;
      if (!hasCredits && !settings.jobPlans.some((p) => p.id === b.planId)) bad("That plan is not available.");
      // The free first post always gets the smallest plan's days and applicant limit, whatever was picked on screen.
      const planId = hasCredits ? creditRow!.value.planId : firstPostFree ? (settings.jobPlans[0]?.id ?? b.planId) : b.planId;
      if (hasCredits && b.planId !== planId) {
        bad("You have posts remaining in another package. Refresh and use those credits first.");
      }
      const q = jobPostQuote(planId, settings, false);
      if (!q) bad("That plan is not available.");

      // A new employer receives exactly one free listing, independent of the package size.
      // All later paid-package credits remain unchanged.
      const real = hasCredits || firstPostFree ? null : await core.verifyPurchase(a.userId, "job-listing", { planId }, b);
      const paymentId = hasCredits || firstPostFree || q.quote.total <= 0
        ? ""
        : real ? real.paymentId : `demo_pay_${newId("x")}`;
      const business = await store.get<BusinessDoc>("businesses", a.userId);
      const { status, reason } = statusForNewJob(text, settings, Boolean(business?.verified));
      const expiresAt = new Date(Date.parse(at) + q.plan.days * 86_400_000).toISOString();
      const job: PostedJob = {
        ...b.job,
        hrPhone: hr,
        hrName: cleanText(b.job.hrName, 60),
        address: cleanText(b.job.address, 200),
        shift: cleanText(b.job.shift, 80),
        perks: b.job.perks.map((p) => cleanText(p, 60)),
        bring: b.job.bring.map((p) => cleanText(p, 40)),
        experience: cleanText(b.job.experience, 60),
        salary: cleanText(b.job.salary, 60),
        planId,
        expiresAt,
        paymentId,
      };
      const doc: ListingDoc = {
        id: b.id,
        kind: "Job",
        title: cleanText(b.title, 120),
        owner: (await store.get<BusinessDoc>("businesses", a.userId))?.name || (await ownerName(u)),
        ownerId: a.userId,
        city: b.city,
        locality: b.area,
        category: b.category,
        price: job.salary,
        createdAt: at,
        updatedAt: at,
        status,
        reason,
        source: "user",
        people: job.vacancies,
        when: "",
        budget: "",
        skills: b.skills.map((s) => cleanText(s, 40)),
        workKind: job.jobType,
        description: cleanText(b.description, 1500),
        job,
        expiresAt,
        applicantCount: 0,
        employerVerified: Boolean(business?.verified),
        ...(planId === "pro" || planId === "premium"
          ? {
              promotionTier: planId === "premium" ? 2 : 1,
              promotionUntil: new Date(Date.parse(at) + (planId === "premium" ? 30 : 7) * 86_400_000).toISOString(),
            }
          : {}),
      };

      const saved = await store.tx(async (tx) => {
        const existing = await tx.get<ListingDoc>("listings", b.id);
        const balance = await tx.get<MetaDoc<JobPostCredits>>("meta", creditId);
        const freeClaim = await tx.get<MetaDoc<boolean>>("meta", firstFreeId);
        if (existing) {
          if (existing.ownerId !== a.userId) bad("That id is taken.", 409);
          return { listing: existing, remaining: balance?.value.remaining ?? 0, duplicate: true };
        }
        const creditsNowActive = Boolean(
          balance?.value.remaining && balance.value.expiresAt > at,
        );
        let nextCredits: JobPostCredits;
        if (hasCredits) {
          if (!creditsNowActive || balance!.value.planId !== planId) {
            bad("Your package credits changed. Refresh and try again.");
          }
          nextCredits = { ...balance!.value, remaining: balance!.value.remaining - 1 };
        } else if (firstPostFree) {
          const alreadyPosted = await tx.query<ListingDoc>("listings", {
            where: [["ownerId", "==", a.userId], ["kind", "==", "Job"]],
            limit: 1,
          });
          if (freeClaim?.value || alreadyPosted.length > 0) {
            bad("Your first free job post has already been used. Choose a paid package.");
          }
          nextCredits = {
            planId,
            total: 1,
            remaining: 0,
            purchasedAt: at,
            expiresAt: new Date(Date.parse(at) + q.plan.days * 86_400_000).toISOString(),
            orderId: "",
          };
          await tx.set<MetaDoc<boolean>>("meta", { id: firstFreeId, value: true, updatedAt: at });
        } else {
          if (creditsNowActive) {
            bad("You already have included job posts. Refresh and use those credits before buying another package.");
          }
          nextCredits = {
            planId,
            total: q.plan.posts,
            remaining: Math.max(0, q.plan.posts - 1),
            purchasedAt: at,
            expiresAt: new Date(Date.parse(at) + q.plan.days * 86_400_000).toISOString(),
            orderId: real?.orderId ?? "",
          };
        }

        if (!hasCredits && !firstPostFree && q.quote.total > 0) {
          const existingPayment = real?.orderId
            ? await tx.query<PaymentDoc>("payments", {
                where: [["orderId", "==", real.orderId]],
                limit: 1,
              })
            : [];
          if (!existingPayment.length) {
            await tx.set<PaymentDoc>("payments", {
              id: newId("p"),
              userId: a.userId,
              kind: "job-listing",
              ref: b.id,
              label: `${q.plan.name} package · ${q.plan.posts} local job post(s)`,
              amount: real ? real.amount : q.quote.total,
              gst: q.quote.gst,
              method: real ? real.method : b.method,
              status: "Paid",
              at,
              orderId: real ? real.orderId : `demo_order_${newId("o")}`,
              paymentId,
              note: real ? "Paid through Razorpay." : "Demo payment. No money moved.",
            });
          }
        }
        await tx.set("listings", doc);
        await tx.set<MetaDoc<JobPostCredits>>("meta", {
          id: creditId,
          value: nextCredits,
          updatedAt: at,
        });
        return { listing: doc, remaining: nextCredits.remaining, duplicate: false };
      }).catch(async (e: unknown) => {
        // The customer has already paid by now. Never let that vanish quietly: the team sees who, which payment, and why.
        if (real)
          await core
            .tellStaff("Paid job post was not saved", `${a.userId} paid ${real.paymentId} (order ${real.orderId}) but the listing failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300), "/admin/payments")
            .catch(() => undefined);
        throw e;
      });

      if (!saved.duplicate) {
        await core.notify(a.userId, {
          userId: a.userId,
          kind: "system",
          title: "Job post submitted",
          to: "/activity",
          text: `“${doc.title}” ${status === "Live" ? "is live now." : status === "Flagged" ? "was held for a safety check." : "is waiting for review."}`,
        });
      }

      // Pro and Premium include nearby-candidate alerts. Only active job seekers with a
      // saved resume and matching skills in the same city receive an alert.
      if (!saved.duplicate && status === "Live" && doc.promotionTier && doc.promotionTier > 0) {
        const candidates = await store.query<UserDoc>("users", { where: [["city", "==", doc.city]], limit: 250 });
        const terms = [doc.title, doc.category, ...doc.skills].join(" ").toLowerCase();
        const words = terms.split(/[^a-z0-9+#.]+/).filter((word) => word.length >= 3);
        const matched = candidates.filter((candidate) => {
          if (candidate.id === a.userId || candidate.status !== "Active" || !candidate.resumeFile || !candidate.resume) return false;
          const resumeText = [candidate.resume.lastJob, candidate.resume.about, ...candidate.resume.skills]
            .join(" ").toLowerCase();
          return words.some((word) => resumeText.includes(word));
        }).slice(0, 100);
        await Promise.all(matched.map((candidate) => core.notify(candidate.id, {
          userId: candidate.id,
          kind: "job",
          title: doc.promotionTier === 2 ? "Urgent job opening nearby" : "A new job matching your skills",
          text: `${doc.title} · ${doc.city}${doc.locality ? `, ${doc.locality}` : ""}`,
          to: "/jobs",
        })));
      }
      changed();
      await core.touch([a.userId]);
      return {
        listing: saved.listing,
        charged: hasCredits || firstPostFree ? 0 : q.quote.total,
        creditsRemaining: saved.remaining,
        freeFirstPost: firstPostFree,
      };
    });

    app.post("/listings/:id/close", { preHandler: async (req) => {
      const a = await h.user(req);
      const l = await store.get<ListingDoc>("listings", h.idParam(req));
      if (l?.kind === "Job" && l.ownerId === a.userId && !canAccessBusinessFlow({ id: a.userId })) bad("Business features are temporarily unavailable.", 403);
    } }, async (req) => {
      const a = await h.user(req);
      const l = await store.get<ListingDoc>("listings", h.idParam(req));
      if (!l || l.ownerId !== a.userId) bad("Listing not found.", 404);
      if (l!.status === "Closed" || l!.status === "Removed") return { ok: true };
      await store.update("listings", l!.id, { status: "Closed", updatedAt: core.clock() });
      changed();
      await core.touch([a.userId]);
      return { ok: true };
    });

    // ----- saved jobs and business profile -----
    app.post("/me/saved", async (req) => {
      const a = await h.user(req);
      const { id: jobId } = h.parse(z.object({ id: z.string().min(1).max(80) }), req.body);
      const row = await store.get<{ id: string; jobs: string[] }>("saved", a.userId);
      const cur = row?.jobs ?? [];
      const jobs = cur.includes(jobId) ? cur.filter((x) => x !== jobId) : [...cur, jobId].slice(-200);
      await store.set("saved", { id: a.userId, jobs });
      await core.touch([a.userId]);
      return { saved: jobs };
    });
    app.put("/me/business", { preHandler: h.requireBusinessFlow }, async (req) => {
      const a = await h.user(req);
      const b = h.parse(businessBody, req.body);
      const cur = (await store.get<BusinessDoc>("businesses", a.userId)) ??
        ({ id: a.userId, name: "", category: "", city: "", locality: "", about: "", address: "", mapsUrl: "", hrName: "", hrPhone: "", hours: "", photos: [] } as BusinessDoc);
      // A business profile keeps no pictures. Anything stored before is dropped with this save.
      const next: BusinessDoc = { ...cur, photos: [] };
      for (const [k, v] of Object.entries(b)) if (typeof v === "string") (next as unknown as Record<string, string>)[k] = cleanText(v, 600);
      if (next.hrPhone) next.hrPhone = next.hrPhone.replace(/\D/g, "").slice(-10);
      const identityChanged = Boolean(cur.name) && next.name.trim().toLowerCase() !== cur.name.trim().toLowerCase();
      if (identityChanged) {
        next.verified = false;
        const verification = await store.get<{ id: string; status: string }>("businessVerifications", a.userId);
        if (verification && verification.status !== "Rejected") {
          await store.update("businessVerifications", a.userId, {
            status: "Rejected", note: "Business name changed. Submit updated proof for review.", tries: 0,
          });
        }
      }
      await store.set("businesses", next);
      await core.touch([a.userId]);
      return { business: next };
    });

    // ----- applications -----
    app.post("/applications", async (req) => {
      const a = await h.user(req);
      const b = h.parse(applyBody, req.body);
      const u = await core.mustUser(a.userId);
      const prev = await store.get<ApplicationDoc>("applications", b.id);
      if (prev) {
        if (prev.applicantId !== a.userId) bad("That id is taken.", 409);
        return { application: prev };
      }
      if (!applicationLimit.allow(a.userId)) bad("You have sent many applications recently. Please try again later.", 429);
      const listing = await store.get<ListingDoc>("listings", b.jobId);
      if (listing) {
        if (listing.status !== "Live" || (listing.expiresAt && listing.expiresAt <= core.clock())) bad("This job is not open any more.");
        if (listing.ownerId === a.userId) bad("You cannot apply to your own job.");
        // Each plan allows a number of applications per job, so a post cannot grow without limit.
        const cap = jobApplicantCap(await core.settings(), listing);
        if ((listing.applicantCount ?? 0) >= cap) bad(`This job already has ${cap} applications and is not taking more. Please look at other jobs.`, 409);
      }
      if (!u.resumeFile) bad("Upload your resume (PDF or Word) before applying.", 422);
      if (listing?.city && u.city) {
        const km = cityDistanceKm(u.city, listing.city);
        if (km !== null && km > MAX_JOB_KM) bad(`This job is ${km} km away. You can apply only within ${MAX_JOB_KM} km.`, 422);
      }
      // Serialize applications for the same applicant + job. The deterministic guard document
      // makes concurrent requests contend on one transaction rather than racing on a query.
      const pairKey = createHash("sha256").update(`${a.userId}: ${b.jobId}`).digest("hex");
      const guardId = `application-guard-${pairKey}`;
      const guard = await store.get<{ id: string; applicationId: string }>("meta", guardId);
      if (guard?.applicationId) {
        const existing = await store.get<ApplicationDoc>("applications", guard.applicationId);
        if (existing && ACTIVE.includes(existing.status)) bad("You have already applied to this job.", 409);
      }
      if (containsPhoneNumber(b.note)) bad("Do not write phone numbers in the note. Add your number in the phone field.");
      const phone = b.phone.replace(/\D/g, "").slice(-10);
      if (phone && !/^[6-9]\d{9}$/.test(phone)) bad("Enter a 10-digit mobile number.");
      const payProblem = expectedPayProblem(b.expectedPay);
      if (payProblem) bad(payProblem);
      const at = core.clock();
      const doc: ApplicationDoc = {
        id: b.id, applicantId: a.userId, applicantName: await ownerName(u), jobId: b.jobId, ownerId: listing?.ownerId ?? "",
        title: listing?.title ?? cleanText(b.title, 120), employer: listing?.owner ?? cleanText(b.employer, 80),
        at, updatedAt: at, status: "Application sent", note: cleanText(b.note, 600), phone,
        availability: cleanText(b.availability, 60), expectedPay: cleanText(b.expectedPay, 40), decision: "",
        ...(u.resume ? { resume: u.resume } : {}),
        resumeFileName: u.resumeFile?.name ?? "",
      };
      await store.tx(async (tx) => {
        const currentGuard = await tx.get<{ id: string; applicationId: string }>("meta", guardId);
        if (currentGuard?.applicationId) {
          const existing = await tx.get<ApplicationDoc>("applications", currentGuard.applicationId);
          if (existing && ACTIVE.includes(existing.status)) bad("You have already applied to this job.", 409);
        }
        if (listing) {
          const cur = await tx.get<ListingDoc>("listings", b.jobId);
          if (cur) {
            const cap = jobApplicantCap(await core.settings(), cur);
            if ((cur.applicantCount ?? 0) >= cap) bad(`This job already has ${cap} applications and is not taking more. Please look at other jobs.`, 409);
            await tx.update("listings", cur.id, { applicantCount: (cur.applicantCount ?? 0) + 1 });
          }
        }
        await tx.set("applications", doc);
        await tx.set("meta", { id: guardId, applicationId: doc.id, applicantId: a.userId, jobId: b.jobId, updatedAt: at });
      });
      await core.notify(a.userId, { userId: a.userId, kind: "job", title: "Application sent", text: `${doc.title} at ${doc.employer}`, to: "/activity" });
      if (doc.ownerId) await core.notify(doc.ownerId, { userId: doc.ownerId, kind: "job", title: "New applicant", text: `${doc.applicantName} applied for ${doc.title}.`, to: "/business" });
      await core.touch([a.userId, doc.ownerId]);
      return { application: doc };
    });

    const mineApp = async (req: Parameters<typeof h.user>[0]) => {
      const a = await h.user(req);
      const x = await store.get<ApplicationDoc>("applications", h.idParam(req));
      if (!x) bad("Application not found.", 404);
      return { a, x: x! };
    };
    const save = async (x: ApplicationDoc, patch: Partial<ApplicationDoc>, ...touch: string[]) => {
      const next = { ...x, ...patch, updatedAt: core.clock() };
      await store.set("applications", next);
      await core.touch([x.applicantId, x.ownerId, ...touch]);
      return next;
    };

    app.post("/applications/:id/withdraw", async (req) => {
      const { a, x } = await mineApp(req);
      if (x.applicantId !== a.userId) bad("Not your application.", 403);
      if (x.status === "Not selected" || x.status === "Withdrawn") bad("This application is closed.");
      return { application: await save(x, { status: "Withdrawn" }) };
    });
    // Sample jobs have no real employer, so the applicant moves them along with the demo controls.
    app.post("/applications/:id/advance", async (req) => {
      const { a, x } = await mineApp(req);
      if (x.applicantId !== a.userId) bad("Not your application.", 403);
      if (x.ownerId) bad("Only the employer can move this application.", 403);
      if (x.status === "Withdrawn" || x.status === "Not selected") bad("This application is closed.");
      const body = h.parse(z.object({ interview: interviewBody.optional() }), req.body ?? {});
      const status = nextStatus(x.status);
      if (status === x.status) bad("Nothing more to do.");
      let interview = x.interview;
      if (status === "Interview scheduled" && body.interview) {
        const iv = cleanInterview({ ...body.interview, address: body.interview.address ?? "Sample shop address", hrPhone: body.interview.hrPhone ?? "9000000000" }, "0000-00-00");
        if (typeof iv === "string") bad(iv);
        interview = iv as never;
      }
      const next = await save(x, { status, ...(interview ? { interview } : {}) });
      await core.notify(a.userId, { userId: a.userId, kind: "job", title: status === "Interview scheduled" ? "You have an interview" : `Update: ${status}`, text: `${x.title} at ${x.employer} (sample job)`, to: "/activity" });
      return { application: next };
    });
    app.post("/applications/:id/interview-response", async (req) => {
      const { a, x } = await mineApp(req);
      if (x.applicantId !== a.userId) bad("Not your application.", 403);
      const { response } = h.parse(z.object({ response: z.enum(["Pending", "Confirmed", "Cannot attend"]) }), req.body);
      if (!x.interview) bad("There is no interview to answer.");
      const next = await save(x, { interview: { ...x.interview!, response } });
      if (x.ownerId) await core.notify(x.ownerId, { userId: x.ownerId, kind: "job", title: "Interview reply", text: `${x.applicantName}: ${response}`, to: "/business" });
      return { application: next };
    });
    // Employer side
    const requireLegacyEmployerResponse = async (req: Parameters<typeof h.user>[0]) => {
      const a = await h.user(req);
      if (canAccessBusinessFlow({ id: a.userId })) return;
      const application = await store.get<ApplicationDoc>("applications", h.idParam(req));
      if (!application || application.ownerId !== a.userId) bad("Not your applicant.", 403);
      const listing = await store.get<ListingDoc>("listings", application.jobId);
      if (!listing || listing.kind !== "Job" || listing.ownerId !== a.userId || !isLegacyBusinessJob(listing.createdAt))
        bad("Business features are temporarily unavailable for new listings.", 403);
    };
    const employerApp = async (req: Parameters<typeof h.user>[0]) => {
      const { a, x } = await mineApp(req);
      if (x.ownerId !== a.userId) bad("Not your applicant.", 403);
      return { a, x };
    };
    app.post("/applications/:id/decide", { preHandler: requireLegacyEmployerResponse }, async (req) => {
      const { x } = await employerApp(req);
      const { decision } = h.parse(z.object({ decision: z.enum(["Shortlisted", "Declined"]).nullable() }), req.body);
      if (x.status === "Withdrawn") bad("The applicant withdrew.");
      const patch: Partial<ApplicationDoc> = { decision: decision ?? "" };
      if (decision === "Declined") patch.status = "Not selected";
      else if (decision === "Shortlisted" && ACTIVE.indexOf(x.status) < ACTIVE.indexOf("Shortlisted")) patch.status = "Shortlisted";
      else if (decision === null && (x.status === "Not selected" || x.status === "Shortlisted") && !x.interview) patch.status = "Under review";
      const next = await save(x, patch);
      if (decision) await core.notify(x.applicantId, { userId: x.applicantId, kind: "job", title: decision === "Shortlisted" ? "You were shortlisted" : "Update on your application", text: `${x.title} at ${x.employer}`, to: "/activity" });
      return { application: next };
    });
    app.post("/applications/:id/invite", { preHandler: requireLegacyEmployerResponse }, async (req) => {
      const { x } = await employerApp(req);
      if (x.status === "Withdrawn" || x.status === "Not selected") bad("This application is closed.");
      const b = h.parse(interviewBody, req.body);
      const biz = await store.get<BusinessDoc>("businesses", x.ownerId);
      const iv = cleanInterview({ ...b, address: b.address ?? biz?.address, mapsUrl: b.mapsUrl ?? biz?.mapsUrl, hrName: b.hrName ?? biz?.hrName, hrPhone: b.hrPhone ?? biz?.hrPhone }, today());
      if (typeof iv === "string") bad(iv);
      const next = await save(x, { status: "Interview scheduled", decision: "Shortlisted", interview: iv as never });
      await core.notify(x.applicantId, { userId: x.applicantId, kind: "job", title: "You have an interview", text: `${x.employer} · ${(iv as { date: string }).date} at ${(iv as { time: string }).time}. Address and HR number inside.`, to: "/activity" });
      return { application: next };
    });

    // ----- admin -----
    app.post("/admin/listings/:id/moderate", async (req) => {
      const adm = h.admin(req);
      const b = h.parse(z.object({ status: z.enum(["Pending review", "Live", "Flagged", "Rejected", "Removed", "Closed"]), reason: z.string().max(200).default("") }), req.body);
      const l = await store.get<ListingDoc>("listings", h.idParam(req));
      if (!l) bad("Listing not found.", 404);
      const at = core.clock();
      let refundId = "";
      const outcome = await store.tx(async (tx) => {
        const current = await tx.get<ListingDoc>("listings", h.idParam(req));
        if (!current) bad("Listing not found.", 404);
        if (current!.ownerId !== l!.ownerId) bad("Listing not found.", 404);
        if (current!.status === "Rejected" && b.status !== "Rejected") {
          // A rejection is final for compensation purposes; changing the status cannot mint another credit.
          await tx.update("listings", current!.id, { status: b.status as ListingStatus, reason: cleanText(b.reason, 200), updatedAt: at });
          return { compensation: current!.rejectionCompensation ?? "" };
        }
        if (b.status !== "Rejected" || current!.kind !== "Job" || current!.rejectionCompensationAt) {
          await tx.update("listings", current!.id, { status: b.status as ListingStatus, reason: cleanText(b.reason, 200), updatedAt: at });
          return { compensation: current!.rejectionCompensation ?? "" };
        }
        const creditId = jobPostCreditsId(current!.ownerId);
        const balance = await tx.get<MetaDoc<JobPostCredits>>("meta", creditId);
        let compensation: NonNullable<ListingDoc["rejectionCompensation"]> = "no-payment-record";
        if (balance?.value && balance.value.total > 0 && balance.value.remaining < balance.value.total) {
          const planDays = (await core.settings()).jobPlans.find((p) => p.id === balance.value.planId)?.days ?? 30;
          const expiresAt = balance.value.expiresAt > at
            ? balance.value.expiresAt
            : new Date(Date.parse(at) + planDays * 86_400_000).toISOString();
          await tx.set<MetaDoc<JobPostCredits>>("meta", {
            id: creditId,
            value: { ...balance.value, remaining: Math.min(balance.value.total, balance.value.remaining + 1), expiresAt },
            updatedAt: at,
          });
          compensation = "credit-restored";
        } else if (!balance?.value && current!.job) {
          const [paid] = await tx.query<PaymentDoc>("payments", {
            where: [["kind", "==", "job-listing"], ["ref", "==", current!.id], ["status", "==", "Paid"]],
            limit: 1,
          });
          const oldPlan = (await core.settings()).jobPlans.find((p) => p.id === current!.job!.planId);
          // Legacy single-post purchases can be refunded safely. A bundle cannot be refunded in full
          // after other posts may have consumed part of it, so we never refund a bundle blindly.
          if (paid && oldPlan?.posts === 1 && paid.paymentId && !paid.paymentId.startsWith("demo_pay_") && paid.note.includes("Razorpay")) {
            const priorRefund = await tx.query<PaymentDoc>("payments", {
              where: [["kind", "==", "refund"], ["ref", "==", current!.id]],
              limit: 1,
            });
            if (!priorRefund.length) {
              const refund = {
                id: newId("p"), userId: current!.ownerId, kind: "refund" as const, ref: current!.id,
                label: `Refund · rejected job post · ${current!.title}`, amount: paid.amount, gst: paid.gst,
                method: paid.method, status: "Refund pending" as const, at, orderId: paid.orderId,
                paymentId: paid.paymentId, note: "Job post rejected by SaaraKaam moderation.",
              };
              await tx.set<PaymentDoc>("payments", refund);
              refundId = refund.id;
              compensation = "refund-pending";
            }
          }
        } else if (balance?.value && balance.value.remaining >= balance.value.total) {
          compensation = "credit-already-available";
        }
        await tx.update("listings", current!.id, {
          status: "Rejected", reason: cleanText(b.reason, 200), updatedAt: at,
          rejectionCompensationAt: at, rejectionCompensation: compensation,
        });
        return { compensation };
      });
      if (refundId) {
        const done = await core.processPendingRefund(refundId);
        if (done) {
          await store.update("listings", l!.id, { rejectionCompensation: "refund-complete", updatedAt: core.clock() });
          outcome.compensation = "refund-complete";
        }
      }
      await core.notify(l!.ownerId, { userId: l!.ownerId, kind: "admin", to: "/activity",
        title: `Your ${l!.kind === "Job" ? "job post" : "work post"} ${b.status === "Live" ? "was approved" : "needs attention"}`,
        text: `“${l!.title}” ${b.status === "Live" ? "is now live." : b.status === "Rejected" ? `was not approved. ${b.reason} ${outcome.compensation === "credit-restored" ? "One job-post credit has been restored." : outcome.compensation === "refund-complete" ? "Your payment refund has been initiated." : ""}` : `was ${b.status.toLowerCase()}. ${b.reason}`}` });
      await core.audit(adm.label ?? "admin", `${l!.title} → ${b.status}${b.status === "Rejected" ? ` (compensation: ${outcome.compensation || "none"})` : ""}`);
      changed();
      await core.touch([l!.ownerId]);
      return { ok: true, compensation: outcome.compensation };

    });
  },

  async snapshot(userId, user) {
    const [listings, mine, theirs, saved, business, credits, freePostClaim] = await Promise.all([
      coreRef.store.query<ListingDoc>("listings", { where: [["ownerId", "==", userId]], orderBy: ["createdAt", "desc"], limit: 50 }),
      coreRef.store.query<ApplicationDoc>("applications", { where: [["applicantId", "==", userId]], orderBy: ["at", "desc"], limit: 100 }),
      coreRef.store.query<ApplicationDoc>("applications", { where: [["ownerId", "==", userId]], orderBy: ["at", "desc"], limit: 200 }),
      coreRef.store.get<{ id: string; jobs: string[] }>("saved", userId),
      coreRef.store.get<BusinessDoc>("businesses", userId),
      coreRef.store.get<MetaDoc<JobPostCredits>>("meta", jobPostCreditsId(userId)),
      coreRef.store.get<MetaDoc<boolean>>("meta", `first-free-job-post_${userId}`),
    ]);
    // Old business pictures are removed from the database the next time the owner's data is read.
    if (business?.photos?.length) await coreRef.store.update("businesses", userId, { photos: [] });
    const businessAccess = canAccessBusinessFlow(user);
    const legacyListings = listings.filter((listing) =>
      listing.kind === "Job" && isLegacyBusinessJob(listing.createdAt),
    );
    const legacyBusinessAccess = legacyListings.length > 0;
    const jobCredits =
      businessAccess && credits?.value.remaining && credits.value.expiresAt > coreRef.clock()
        ? credits.value
        : null;
    return {
      // Existing public jobs remain public via GET /jobs. Only the owner's private workspace data is filtered here.
      ...(businessAccess || legacyBusinessAccess ? { listings: businessAccess ? listings : legacyListings } : {}),
      applications: mine,
      ...(businessAccess || legacyBusinessAccess ? {
        applicants: theirs.filter((application) => {
          const listing = listings.find((item) => item.id === application.jobId);
          return businessAccess || Boolean(listing && listing.kind === "Job" && isLegacyBusinessJob(listing.createdAt));
        }).map((t) => ({
          ...t,
          // A phone number is shared with the employer only once they shortlist the person.
          phone: t.decision === "Shortlisted" || t.status === "Interview scheduled" || t.status === "Hired" ? t.phone : "",
        })),
        business: business ? { ...business, photos: [] } : null,
      } : {}),
      saved: saved?.jobs ?? [],
      ...(businessAccess ? { jobCredits, freeFirstPostUsed: Boolean(freePostClaim?.value) } : {}),
      legacyBusinessAccess,
    };
  },
  adminCollections: ["listings"] as const,
  async adminSnapshot() {
    return {
      listings: await coreRef.store.query<ListingDoc>("listings", { orderBy: ["createdAt", "desc"], limit: 200 }),
      businesses: (await coreRef.store.query<BusinessDoc>("businesses", { limit: 200 })).map((b) => ({ ...b, photos: [] })),
    };
  },

  async sweep() {
    // Close paid listings whose days ran out.
    const due = await coreRef.store.query<ListingDoc>("listings", {
      where: [["status", "==", "Live"], ["expiresAt", ">", ""], ["expiresAt", "<=", coreRef.clock()]],
      limit: 25,
    });
    for (const l of due) await coreRef.store.update("listings", l.id, { status: "Closed", updatedAt: coreRef.clock() });
    if (due.length) await coreRef.touch(due.map((l) => l.ownerId));
  },
};
