import { describe, expect, it } from "vitest";
import { DEFAULT_JOB_PLANS, WORKER_PLANS, withGst } from "../src/shared/payments.js";
import { canShowSocial, isPremium, isPro, planAfterCredits, planTier, seedWorkers, sortWorkers, workPhotoLimit } from "../src/shared/workers.js";
import { setup, uploadResume } from "./helpers.js";

const worker = () => ({
  name: "Ravi Plumber", trade: "plumber", headline: "Fixes taps", bio: "Ten years of plumbing work in Nagpur.",
  city: "Nagpur", area: "Dharampeth", experienceYears: 5, price: 300, languages: ["Hindi"],
  contact: { phone: "9876543210", whatsapp: "", instagram: "ravi.paints", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true },
});

describe("plan prices", () => {
  it("worker plans cost exactly 129, 199 and 499 with GST", () => {
    expect(WORKER_PLANS.map((p) => withGst(p.price).total)).toEqual([129, 199, 499]);
    expect(WORKER_PLANS.map((p) => p.customers)).toEqual([3, 5, 10]);
    expect(WORKER_PLANS.map((p) => p.mrp)).toEqual([199, 299, 599]);
  });
  it("business plans cost exactly 499, 999 and 1999 a month with GST, each with an applicant limit", () => {
    expect(DEFAULT_JOB_PLANS.map((p) => withGst(p.price).total)).toEqual([499, 999, 1999]);
    expect(DEFAULT_JOB_PLANS.map((p) => p.days)).toEqual([30, 30, 30]);
    expect(DEFAULT_JOB_PLANS.every((p) => (p.applicantsPerJob ?? 0) > 0)).toBe(true);
  });
});

describe("worker plan ranking", () => {
  it("places active Ustaad in the first three Best match slots and lifts Karigar", () => {
    const base = seedWorkers().filter((w) => w.city === "Nagpur").slice(0, 6);
    const candidates = base.map((w, i) => ({
      ...w,
      plan: i === 0 ? "ustaad" : i === 1 ? "karigar" : "",
      planLeft: i < 2 ? 5 : 0,
    }));
    const ranked = sortWorkers(candidates, "Best match", { city: "Nagpur", area: "Dharampeth", budget: 0 });
    expect(ranked.slice(0, 3).some((w) => w.plan === "ustaad")).toBe(true);
    const plain = sortWorkers(candidates.map((w) => ({ ...w, plan: "", planLeft: 0 })), "Best match", { city: "Nagpur", area: "Dharampeth", budget: 0 });
    expect(ranked.findIndex((w) => w.id === candidates[1]?.id)).toBeLessThan(
      plain.findIndex((w) => w.id === candidates[1]?.id),
    );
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
