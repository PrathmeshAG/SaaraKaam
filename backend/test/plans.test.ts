import { describe, expect, it } from "vitest";
import { DEFAULT_JOB_PLANS, DEFAULT_WORKER_PLAN_PRICING, WORKER_PLANS, jobPostCreditsId, withGst } from "../src/shared/payments.js";
import { canShowSocial, isPremium, isPro, planAfterCredits, planTier, seedWorkers, sortWorkers, workPhotoLimit } from "../src/shared/workers.js";
import { setup, uploadResume } from "./helpers.js";

const worker = () => ({
  name: "Ravi Plumber", trade: "plumber", headline: "Fixes taps", bio: "Ten years of plumbing work in Nagpur.",
  city: "Nagpur", area: "Dharampeth", experienceYears: 5, price: 300, languages: ["Hindi"],
  contact: { phone: "9876543210", whatsapp: "", instagram: "ravi.paints", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true },
});

describe("plan prices", () => {
  it("worker plans cost exactly 129, 199 and 499 with GST", () => {
    expect(Object.values(DEFAULT_WORKER_PLAN_PRICING).map((p) => p.actualPrice)).toEqual([129, 199, 499]);
    expect(Object.values(DEFAULT_WORKER_PLAN_PRICING).every((p) => !p.offerActive && p.offerPrice === null)).toBe(true);
    expect(WORKER_PLANS.map((p) => p.customers)).toEqual([3, 5, 10]);
  });
  it("business plans cost exactly 499, 999 and 1999 a month with GST, each with an applicant limit", () => {
    expect(DEFAULT_JOB_PLANS.map((p) => withGst(p.price).total)).toEqual([499, 999, 1999]);
    expect(DEFAULT_JOB_PLANS.map((p) => p.days)).toEqual([30, 30, 30]);
    expect(DEFAULT_JOB_PLANS.every((p) => (p.applicantsPerJob ?? 0) > 0)).toBe(true);
  });
});

describe("worker plan ranking", () => {
  it("reserves top placement for active Ustaad and does not boost Karigar", () => {
    const sample = seedWorkers().find((w) => w.city === "Nagpur");
    if (!sample) throw new Error("Nagpur seed worker missing");
    const candidates = [
      { ...sample, id: "premium-worker", plan: "ustaad", planLeft: 5 },
      { ...sample, id: "karigar-worker", plan: "karigar", planLeft: 5 },
      { ...sample, id: "standard-worker", plan: "", planLeft: 0 },
    ];
    const ranked = sortWorkers(candidates, "Best match", { city: "Nagpur", area: "Dharampeth", budget: 0 });
    expect(ranked[0]?.id).toBe("premium-worker");
    expect(ranked).toHaveLength(3);
  });
});

describe("worker plans", () => {
  it("run until their customers are used: Karigar unlocks social links, Ustaad is premium", () => {
    expect(planTier({ plan: "karigar", planLeft: 2 })).toBe(2);
    expect(planTier({ plan: "karigar", planLeft: 0 })).toBe(0);
    expect(isPro({ proUntil: "", plan: "mistri", planLeft: 3 })).toBe(false);
    expect(isPro({ proUntil: "", plan: "karigar", planLeft: 1 })).toBe(true);
    expect(isPremium({ plan: "ustaad", planLeft: 4 })).toBe(true);
    expect(isPremium({ plan: "karigar", planLeft: 4 })).toBe(false);
    expect(isPremium({ plan: "ustaad", planLeft: 0 })).toBe(false);
    expect(workPhotoLimit({ proUntil: "", plan: "mistri", planLeft: 3 })).toBe(5);
    expect(workPhotoLimit({ proUntil: "", plan: "karigar", planLeft: 5 })).toBe(10);
    expect(workPhotoLimit({ proUntil: "", plan: "ustaad", planLeft: 10 })).toBe(10);
    expect(workPhotoLimit({ proUntil: "", plan: "ustaad", planLeft: 0 })).toBe(5);
    expect(canShowSocial({ proUntil: "", plan: "mistri", planLeft: 3 })).toBe(false);
    expect(canShowSocial({ proUntil: "", plan: "karigar", planLeft: 5 })).toBe(true);
    expect(canShowSocial({ proUntil: "", plan: "ustaad", planLeft: 10 })).toBe(true);
    expect(canShowSocial({ proUntil: "", plan: "ustaad", planLeft: 0 })).toBe(false);
    // the free customer is used first, so perks only start to run down after it
    expect(planAfterCredits({ plan: "ustaad", planLeft: 10 }, 10)).toEqual({});
    expect(planAfterCredits({ plan: "ustaad", planLeft: 10 }, 9)).toEqual({ planLeft: 9 });
    expect(planAfterCredits({ plan: "ustaad", planLeft: 1 }, 0)).toEqual({ planLeft: 0, plan: "" });
  });

  it("are bought once at the right price, stack on a running plan and never go down a tier", async () => {
    const s = await setup("memory");
    const me = await s.login("planw");
    const saved = await s.call("PUT", "/me/worker", me.token, worker());
    expect(saved.status).toBe(200);
    const free = saved.body["worker"].leadCredits as number;
    const wid = saved.body["worker"].id as string;
    const read = async () => (await s.store.get("workers", wid)) as unknown as { leadCredits: number; plan: string; planLeft: number };

    expect((await s.call("POST", "/me/worker/plan", me.token, { planId: "gold", method: "UPI" })).status).toBe(400);
    expect((await s.call("POST", "/me/worker/plan", me.token, { planId: "mistri", method: "UPI" })).status).toBe(200);
    let w = await read();
    expect(w.leadCredits).toBe(free + 3);
    expect(w.plan).toBe("mistri");
    expect(w.planLeft).toBe(3);

    expect((await s.call("POST", "/me/worker/plan", me.token, { planId: "ustaad", method: "UPI" })).status).toBe(200);
    w = await read();
    expect(w.plan).toBe("ustaad");
    expect(w.planLeft).toBe(13); // 3 left of Mistri plus 10 new
    expect(w.leadCredits).toBe(free + 13);

    // a lower plan cannot be bought while a higher one runs
    expect((await s.call("POST", "/me/worker/plan", me.token, { planId: "karigar", method: "UPI" })).status).toBe(409);
    const pays = (await s.store.query("payments", { where: [["userId", "==", me.id]], limit: 20 })) as unknown as { kind: string }[];
    expect(pays.filter((p) => p.kind === "worker-plan")).toHaveLength(2);
  });
});

describe("applications per job", () => {
  it("stop at the plan's limit and a verified business is tagged", async () => {
    const s = await setup("memory");
    await s.core.saveSettings({ requireBusinessVerification: false }, "t");
    const biz = await s.login("capbiz");
    const seeker = await s.login("capseek");
    await uploadResume(s, seeker.token);
    await s.store.set("businesses", { id: biz.id, name: "Cap Store", verified: true, updatedAt: "2026-10-27T00:00:00.000Z" } as never);
    const body = {
      id: "job_cap1", title: "Counter staff", category: "Food & restaurants", description: "Help at the counter.", skills: ["Billing"],
      city: "Nagpur", area: "Dharampeth", planId: "basic",
      job: { address: "Shop 4, Laxmi Nagar, Nagpur", mapsUrl: "", hrName: "Meera", hrPhone: "9876501234", shift: "Evening", vacancies: 2, perks: [], experience: "Any", interviewDays: "Mon-Sat", interviewTime: "11 AM", bring: ["Aadhaar"], jobType: "Part-time", salary: "₹8,000 / month" },
    };
    const made = await s.call("POST", "/listings/job", biz.token, body);
    expect(made.status).toBe(200);
    const doc = (await s.store.get("listings", "job_cap1")) as { employerVerified?: boolean; applicantCount?: number };
    expect(doc.employerVerified).toBe(true);
    expect(doc.applicantCount).toBe(0);

    // the Basic plan allows 40 applications on one job
    await s.store.update("listings", "job_cap1", { applicantCount: 40 });
    const full = await s.call("POST", "/applications", seeker.token, { id: "app_cap11", jobId: "job_cap1", title: "x", note: "I can start Monday", phone: "9123456789" });
    expect(full.status).toBe(409);
    expect(String(full.body["error"])).toContain("40 applications");

    await s.store.update("listings", "job_cap1", { applicantCount: 39 });
    const ok = await s.call("POST", "/applications", seeker.token, { id: "app_cap12", jobId: "job_cap1", title: "x", note: "I can start Monday", phone: "9123456789" });
    expect(ok.status).toBe(200);
    expect(((await s.store.get("listings", "job_cap1")) as { applicantCount?: number }).applicantCount).toBe(40);
  });

  it("gives the free first post only the smallest plan's limits, even if Premium was picked on screen", async () => {
    const s2 = await setup("memory");
    await s2.core.saveSettings({ requireBusinessVerification: false }, "t");
    const biz = await s2.login("freebiz");
    const body = {
      id: "job_free1", title: "Helper", category: "Food & restaurants", description: "Help at the shop.", skills: ["Billing"],
      city: "Nagpur", area: "Dharampeth", planId: "premium",
      job: { address: "Shop 4, Laxmi Nagar, Nagpur", mapsUrl: "", hrName: "Meera", hrPhone: "9876501234", shift: "Evening", vacancies: 1, perks: [], experience: "Any", interviewDays: "Mon-Sat", interviewTime: "11 AM", bring: ["Aadhaar"], jobType: "Part-time", salary: "₹8,000 / month" },
    };
    const made = await s2.call("POST", "/listings/job", biz.token, body);
    expect(made.status).toBe(200);
    expect(made.body["charged"]).toBe(0);
    const doc = (await s2.store.get("listings", "job_free1")) as { job?: { planId?: string } };
    expect(doc.job?.planId).toBe("basic");
  });
});

describe("business promotion and support entitlements", () => {
  it("activates Pro promotion for seven days and Premium promotion for thirty days", async () => {
    const s = await setup("memory");
    await s.core.saveSettings({ requireBusinessVerification: false }, "t");
    const make = async (key: string, planId: "pro" | "premium") => {
      const biz = await s.login(key);
      const at = s.core.clock();
      const expiresAt = new Date(Date.parse(at) + 30 * 86_400_000).toISOString();
      await s.store.set("meta", {
        id: jobPostCreditsId(biz.id),
        value: { planId, total: 5, remaining: 5, purchasedAt: at, expiresAt, orderId: key },
        updatedAt: at,
      } as never);
      const body = {
        id: `job_${key}`, title: "Store assistant", category: "Food & restaurants", description: "Assist customers and billing.", skills: ["Billing", "Customer service"],
        city: "Nagpur", area: "Dharampeth", planId,
        job: { address: "Shop 4, Laxmi Nagar, Nagpur", mapsUrl: "", hrName: "Meera", hrPhone: "9876501234", shift: "Evening", vacancies: 1, perks: [], experience: "Any", interviewDays: "Mon-Sat", interviewTime: "11 AM", bring: ["Aadhaar"], jobType: "Part-time", salary: "₹8,000 / month" },
      };
      const made = await s.call("POST", "/listings/job", biz.token, body);
      expect(made.status).toBe(200);
      return (await s.store.get("listings", body.id)) as { promotionTier?: number; promotionUntil?: string };
    };
    const pro = await make("promobiz", "pro");
    const premium = await make("premiumbiz", "premium");
    expect(pro.promotionTier).toBe(1);
    expect(Date.parse(pro.promotionUntil ?? "") - Date.parse(s.core.clock())).toBe(7 * 86_400_000);
    expect(premium.promotionTier).toBe(2);
    expect(Date.parse(premium.promotionUntil ?? "") - Date.parse(s.core.clock())).toBe(30 * 86_400_000);
  });

  it("snapshots active worker support tiers and keeps business plan behavior explicit", async () => {
    const s = await setup("memory");
    const workerUser = await s.login("ticketustaad");
    const saved = await s.call("PUT", "/me/worker", workerUser.token, worker());
    expect(saved.status).toBe(200);
    const workerId = saved.body["worker"].id as string;
    await s.store.update("workers", workerId, { plan: "ustaad", planLeft: 10 });
    const workerTicket = await s.call("POST", "/tickets", workerUser.token, {
      id: "ticket_ustaad_1", subject: "Booking help", message: "Please help with a booking issue.",
    });
    expect(workerTicket.status).toBe(200);
    expect(((await s.store.get("tickets", "ticket_ustaad_1")) as { priority?: string; supportPlan?: string }).priority).toBe("Urgent");
    expect(((await s.store.get("tickets", "ticket_ustaad_1")) as { supportPlan?: string }).supportPlan).toBe("ustaad");

    const karigarUser = await s.login("ticketkarigar");
    const karigarSaved = await s.call("PUT", "/me/worker", karigarUser.token, worker());
    await s.store.update("workers", karigarSaved.body["worker"].id as string, { plan: "karigar", planLeft: 5 });
    await s.call("POST", "/tickets", karigarUser.token, {
      id: "ticket_karigar_1", subject: "Profile help", message: "Please help with my profile.",
    });
    const karigarTicket = (await s.store.get("tickets", "ticket_karigar_1")) as { priority?: string; supportPlan?: string };
    expect(karigarTicket.priority).toBe("Priority");
    expect(karigarTicket.supportPlan).toBe("karigar");

    const mistriUser = await s.login("ticketmistri");
    const mistriSaved = await s.call("PUT", "/me/worker", mistriUser.token, worker());
    await s.store.update("workers", mistriSaved.body["worker"].id as string, { plan: "mistri", planLeft: 2 });
    await s.call("POST", "/tickets", mistriUser.token, {
      id: "ticket_mistri_1", subject: "Mistri help", message: "Please help with my plan.",
    });
    const mistriTicket = (await s.store.get("tickets", "ticket_mistri_1")) as { priority?: string; supportPlan?: string };
    expect(mistriTicket.priority).toBe("Standard");
    expect(mistriTicket.supportPlan).toBe("mistri");

    const usedUpUser = await s.login("ticketusedup");
    const usedUpSaved = await s.call("PUT", "/me/worker", usedUpUser.token, worker());
    await s.store.update("workers", usedUpSaved.body["worker"].id as string, { plan: "ustaad", planLeft: 0 });
    await s.call("POST", "/tickets", usedUpUser.token, {
      id: "ticket_used_up_1", subject: "Plan finished", message: "My plan customers are used up.",
    });
    const usedUpTicket = (await s.store.get("tickets", "ticket_used_up_1")) as { priority?: string; supportPlan?: string };
    expect(usedUpTicket.priority).toBe("Standard");
    expect(usedUpTicket.supportPlan).toBe("free");

    const normalUser = await s.login("ticketfree");
    await s.call("POST", "/tickets", normalUser.token, {
      id: "ticket_free_1", subject: "General help", message: "I need general account help.",
    });
    const normalSync = await s.call("GET", "/sync?since=0", normalUser.token);
    const ownTickets = (normalSync.body["x"] as Record<string, any>)?.["social"]?.["tickets"] as Record<string, unknown>[];
    expect(ownTickets?.[0]?.["supportPlan"]).toBeUndefined();
    expect(ownTickets?.[0]?.["supportLabel"]).toBeUndefined();
    expect(ownTickets?.[0]?.["sender"]).toBeUndefined();
    expect((await s.call("GET", "/admin/data", normalUser.token)).status).toBe(401);

    const business = await s.login("ticketpremium");
    const at = "2026-11-24T12:00:00.000Z";
    await s.store.set("meta", {
      id: jobPostCreditsId(business.id),
      value: { planId: "premium", total: 12, remaining: 0, purchasedAt: at, expiresAt: "2026-12-24T12:00:00.000Z", orderId: "premium" },
      updatedAt: at,
    } as never);
    await s.call("POST", "/tickets", business.token, {
      id: "ticket_premium_1", subject: "Hiring help", message: "Please help with a hiring issue.",
    });
    expect(((await s.store.get("tickets", "ticket_premium_1")) as { priority?: string; supportPlan?: string }).priority).toBe("Urgent");
    expect(((await s.store.get("tickets", "ticket_premium_1")) as { supportPlan?: string }).supportPlan).toBe("free");
  });
});
