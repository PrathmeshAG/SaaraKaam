import { describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { type Kind, setup, uploadResume } from "./helpers.js";

const ADMIN = "correct-horse-battery";
const jobBody = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: "Counter staff", category: "Food & restaurants", description: "Help at the counter.", skills: ["Billing"],
  city: "Nagpur", area: "Dharampeth", planId: "basic",
  job: {
    address: "Shop 4, Laxmi Nagar, Nagpur", mapsUrl: "", hrName: "Meera", hrPhone: "9876501234", shift: "Evening",
    vacancies: 2, perks: [], experience: "Any", interviewDays: "Mon-Sat", interviewTime: "11 AM", bring: ["Aadhaar"],
    jobType: "Part-time", salary: "₹8,000 / month",
  },
  ...over,
});

describe.each<Kind>(["memory", "firestore"])("jobs on the %s store", (kind) => {
  it("posts a job, moderates it, shows it publicly without the HR number, and runs the application flow", async () => {
    (config as { adminPasscode: string }).adminPasscode = ADMIN;
    try {
      const s = await setup(kind);
      // This test walks the open flow. The business ID check has its own test in launch-readiness.
      await s.core.saveSettings({ requireBusinessVerification: false }, "t");
      const admin = (await s.call("POST", "/auth/admin", null, { passcode: ADMIN })).body["token"] as string;
      const biz = await s.login("jobsbiz");
      const seeker = await s.login("jobsseek");
      await uploadResume(s, seeker.token);
      const planId = ((await s.call("GET", "/settings", null)).body["settings"].jobPlans[0].id) as string;

      expect((await s.call("POST", "/listings/job", null, jobBody("job_one1", { planId }))).status).toBe(401);
      expect((await s.call("POST", "/listings/job", biz.token, jobBody("job_one1", { planId: "nope" }))).status).toBe(400);
      expect((await s.call("POST", "/listings/job", biz.token, jobBody("job_one1", { title: "Call 9876543210 now", planId }))).status).toBe(400);
      const made = await s.call("POST", "/listings/job", biz.token, jobBody("job_one1", { planId }));
      expect(made.status).toBe(200);
      expect(made.body["listing"].status).toBe("Live"); // job posts go live straight away
      expect(made.body["charged"]).toBe(0); // the first job post of a new business is free
      // posting again with the same id does not charge twice
      expect((await s.call("POST", "/listings/job", biz.token, jobBody("job_one1", { planId }))).body["charged"]).toBeUndefined();
      expect((await s.call("POST", "/listings/job", seeker.token, jobBody("job_one1", { planId }))).status).toBe(409);
      const pays = (await s.call("GET", "/sync?since=0", biz.token)).body["payments"] as { kind: string }[];
      expect(pays.filter((p) => p.kind === "job-listing")).toHaveLength(0); // the first post is free, so there is no payment

      expect(((await s.call("GET", "/jobs", null)).body["listings"] as unknown[]).length).toBe(1);
      expect((await s.call("POST", "/admin/listings/job_one1/moderate", seeker.token, { status: "Live" })).status).toBe(401);
      expect((await s.call("POST", "/admin/listings/job_one1/moderate", admin, { status: "Live" })).status).toBe(200);
      const feed = (await s.call("GET", "/jobs", null)).body["listings"] as { job: { hrPhone: string; address: string } }[];
      expect(feed).toHaveLength(1);
      expect(feed[0]!.job.hrPhone).toBe("");
      expect(feed[0]!.job.address).toBe("");

      // applying
      expect((await s.call("POST", "/applications", biz.token, { id: "app_own11", jobId: "job_one1", title: "x" })).status).toBe(400);
      expect((await s.call("POST", "/applications", biz.token, { id: "app_own1", jobId: "job_one1", title: "x" })).status).toBe(400);
      const ap = await s.call("POST", "/applications", seeker.token, { id: "app_aaa1", jobId: "job_one1", title: "x", note: "I can start Monday", phone: "9123456789" });
      expect(ap.status).toBe(200);
      expect((await s.call("POST", "/applications", seeker.token, { id: "app_aaa2", jobId: "job_one1", title: "x" })).status).toBe(409);
      // employer sees the applicant, phone hidden until shortlisted
      let bizSnap = (await s.call("GET", "/sync?since=0", biz.token)).body["x"]["jobs"];
      expect(bizSnap.applicants).toHaveLength(1);
      expect(bizSnap.applicants[0].phone).toBe("");
      // a stranger cannot decide
      const other = await s.login("jobsother");
      expect((await s.call("POST", "/applications/app_aaa1/decide", other.token, { decision: "Shortlisted" })).status).toBe(403);
      expect((await s.call("POST", "/applications/app_aaa1/decide", seeker.token, { decision: "Shortlisted" })).status).toBe(403);
      expect((await s.call("POST", "/applications/app_aaa1/decide", biz.token, { decision: "Shortlisted" })).status).toBe(200);
      bizSnap = (await s.call("GET", "/sync?since=0", biz.token)).body["x"]["jobs"];
      expect(bizSnap.applicants[0].phone).toBe("9123456789");
      // invite: bad date, then good
      await s.call("PUT", "/me/business", biz.token, { name: "Meera Cafe", address: "Shop 4, Laxmi Nagar, Nagpur", hrName: "Meera", hrPhone: "9876501234" });
      expect((await s.call("POST", "/applications/app_aaa1/invite", biz.token, { date: "2020-01-01", time: "11:00" })).status).toBe(400);
      const inv = await s.call("POST", "/applications/app_aaa1/invite", biz.token, { date: "2026-12-01", time: "11:00", message: "Bring ID" });
      expect(inv.body["application"].status).toBe("Interview scheduled");
      const seekSnap = (await s.call("GET", "/sync?since=0", seeker.token)).body["x"]["jobs"];
      expect(seekSnap.applications[0].interview.hrPhone).toBe("9876501234");
      expect((await s.call("POST", "/applications/app_aaa1/interview-response", biz.token, { response: "Confirmed" })).status).toBe(403);
      expect((await s.call("POST", "/applications/app_aaa1/interview-response", seeker.token, { response: "Confirmed" })).body["application"].interview.response).toBe("Confirmed");
      expect((await s.call("POST", "/applications/app_aaa1/withdraw", seeker.token, {})).body["application"].status).toBe("Withdrawn");
      // the closed listing leaves the public feed
      expect((await s.call("POST", "/listings/job_one1/close", seeker.token, {})).status).toBe(404);
      await s.call("POST", "/listings/job_one1/close", biz.token, {});
      expect(((await s.call("GET", "/jobs", null)).body["listings"] as unknown[]).length).toBe(0);
    } finally {
      (config as { adminPasscode: string }).adminPasscode = "";
    }
  });

  it("keeps sample-job applications on the server and lets the applicant move them along", async () => {
    const s = await setup(kind);
    const u = await s.login("jobssample");
    await uploadResume(s, u.token);
    const r = await s.call("POST", "/applications", u.token, { id: "app_samp1", jobId: "pizza-crew", title: "Pizza crew", employer: "Dominos", note: "hi" });
    expect(r.body["application"].ownerId).toBe("");
    const adv = await s.call("POST", "/applications/app_samp1/advance", u.token, {});
    expect(adv.body["application"].status).toBe("Under review");
    const sv = await s.call("POST", "/me/saved", u.token, { id: "pizza-crew" });
    expect(sv.body["saved"]).toEqual(["pizza-crew"]);
    expect((await s.call("POST", "/me/saved", u.token, { id: "pizza-crew" })).body["saved"]).toEqual([]);
  });

  it("holds a work post with a risky word and lists the suggestion once", async () => {
    const s = await setup(kind);
    const u = await s.login("jobswork");
    await uploadResume(s, u.token);
    const body = { id: "work_xx1", title: "Need helper, pay a security money first", category: "Events", workKind: "One day", suggestion: { name: "Balloon artist", parent: "Events" } };
    const r = await s.call("POST", "/listings/work", u.token, body);
    expect(r.body["listing"].status).toBe("Flagged");
    await s.call("POST", "/listings/work", u.token, { ...body, id: "work_xx2" });
    const dup = await s.store.query("suggestions", { where: [["nameLower", "==", "balloon artist"]] });
    expect(dup).toHaveLength(1);
  });

  it("closes a paid listing when its days run out", async () => {
    (config as { adminPasscode: string }).adminPasscode = ADMIN;
    try {
      const s = await setup(kind);
      await s.core.saveSettings({ requireListingReview: false, requireBusinessVerification: false }, "t");
      const biz = await s.login("jobsexp");
      const planId = ((await s.call("GET", "/settings", null)).body["settings"].jobPlans[0].id) as string;
      await s.call("POST", "/listings/job", biz.token, jobBody("job_exp11", { planId }));
      expect(((await s.call("GET", "/jobs", null)).body["listings"] as unknown[]).length).toBe(1);
      s.clock.t += 400 * 86_400_000;
      await s.core.sweep();
      expect(((await s.call("GET", "/jobs", null)).body["listings"] as unknown[]).length).toBe(0);
      const mine = (await s.call("GET", "/sync?since=0", biz.token)).body["x"]["jobs"].listings;
      expect(mine[0].status).toBe("Closed");
    } finally {
      (config as { adminPasscode: string }).adminPasscode = "";
    }
  });
  it("a job post is checked in full BEFORE payment: a dry run saves nothing, and a refusal comes before any money moves", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireBusinessVerification: false }, "t");
    const biz = await s.login("jobsdry");
    const planId = ((await s.call("GET", "/settings", null)).body["settings"].jobPlans[0].id) as string;
    const good = await s.call("POST", "/listings/job", biz.token, { ...jobBody("job_dry_1", { planId }), dryRun: true });
    expect(good.status).toBe(200);
    expect(good.body["ok"]).toBe(true);
    expect(await s.store.get("listings", "job_dry_1")).toBeUndefined();
    // anything the server would refuse is refused by the dry run too, so the person is never sent to pay for it
    const long = jobBody("job_dry_2", { planId });
    (long as { job: { shift: string } }).job.shift = "x".repeat(120);
    expect((await s.call("POST", "/listings/job", biz.token, { ...long, dryRun: true })).status).toBe(400);
    expect((await s.call("POST", "/listings/job", biz.token, { ...jobBody("job_dry_3", { title: "Call 9876543210 now", planId }), dryRun: true })).status).toBe(400);
    // and dry runs do not use up the daily posting allowance
    for (let i = 0; i < 6; i++)
      expect((await s.call("POST", "/listings/job", biz.token, { ...jobBody(`job_dry_a${i}`, { planId }), dryRun: true })).status).toBe(200);
    expect((await s.call("POST", "/listings/job", biz.token, jobBody("job_real_1", { planId }))).status).toBe(200);
  });

  it("a business profile keeps no pictures: old ones are wiped from the database", async () => {
    const s = await setup();
    const biz = await s.login("bizphotos");
    await s.store.set("businesses", { id: biz.id, name: "Old Cafe", category: "", city: "Nagpur", locality: "", about: "", address: "", mapsUrl: "", hrName: "", hrPhone: "", hours: "", photos: ["data:image/png;base64,AAAA"] });
    // reading it hands back no pictures and clears them from the database
    const snap = (await s.call("GET", "/sync?since=0", biz.token)).body["x"]["jobs"];
    expect(snap.business.photos).toEqual([]);
    expect((await s.store.get<{ id: string; photos: string[] }>("businesses", biz.id))!.photos).toEqual([]);
    // sending pictures with a save is ignored
    await s.store.update("businesses", biz.id, { photos: ["data:image/png;base64,BBBB"] });
    const saved = await s.call("PUT", "/me/business", biz.token, { name: "Old Cafe", photos: ["data:image/png;base64,CCCC"] });
    expect(saved.body["business"].photos).toEqual([]);
    expect((await s.store.get<{ id: string; photos: string[] }>("businesses", biz.id))!.photos).toEqual([]);
  });
});
