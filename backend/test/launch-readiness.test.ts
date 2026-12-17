import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import type { MetaDoc } from "../src/domain/docs.js";
import type { JobPostCredits } from "../src/shared/payments.js";
import { jobPostCreditsId } from "../src/shared/payments.js";
import type { BusinessDoc } from "../src/domain/jobs.js";
import { setup } from "./helpers.js";

const savedPasscode = config.adminPasscode;
afterEach(() => {
  (config as { adminPasscode: string }).adminPasscode = savedPasscode;
});

const businessProfile = (name = "Acme Local Store") => ({
  name,
  category: "Retail jobs",
  city: "Nagpur",
  locality: "Dharampeth",
  about: "A local retail shop.",
  address: "12 Ring Road, Dharampeth, Nagpur",
  mapsUrl: "",
  hrName: "Riya",
  hrPhone: "9760000001",
  hours: "10 AM – 9 PM",
});

const jobInput = (id: string, title = "Counter staff") => ({
  id,
  title,
  category: "Retail jobs",
  description: "Help customers, manage billing and maintain the shop floor.",
  skills: ["Billing", "Customer service"],
  city: "Nagpur",
  area: "Dharampeth",
  planId: "basic",
  method: "UPI",
  job: {
    address: "12 Ring Road, Dharampeth, Nagpur",
    mapsUrl: "",
    hrName: "Riya",
    hrPhone: "9760000001",
    shift: "10 AM – 7 PM",
    vacancies: 1,
    perks: ["Training"],
    experience: "Fresher can apply",
    interviewDays: "Mon – Sat",
    interviewTime: "11 AM – 5 PM",
    bring: ["Resume"],
    jobType: "Full-time",
    salary: "₹12,000 / month",
  },
});

async function ownerAndBusiness() {
  const s = await setup("memory");
  const owner = await s.login("9760000001");
  await s.call("PUT", "/me/business", owner.token, businessProfile());
  return { s, owner };
}

async function testAdmin(s: Awaited<ReturnType<typeof setup>>) {
  (config as { adminPasscode: string }).adminPasscode = "launch-readiness-test-admin";
  const result = await s.call("POST", "/auth/admin", null, { passcode: "launch-readiness-test-admin" });
  expect(result.status).toBe(200);
  return result.body["token"] as string;
}

describe("employer first free post and rejection compensation", () => {
  it("grants one free first post and restores that credit only once after rejection", async () => {
    const { s, owner } = await ownerAndBusiness();
    const first = await s.call("POST", "/listings/job", owner.token, jobInput("job-free-1001"));
    expect(first.status).toBe(200);
    expect(first.body["charged"]).toBe(0);
    expect(first.body["freeFirstPost"]).toBe(true);
    expect(first.body["listing"].status).toBe("Pending review");

    const initial = await s.store.get<MetaDoc<JobPostCredits>>("meta", jobPostCreditsId(owner.id));
    expect(initial?.value.total).toBe(1);
    expect(initial?.value.remaining).toBe(0);

    const admin = await testAdmin(s);
    const rejected = await s.call("POST", "/admin/listings/job-free-1001/moderate", admin, {
      status: "Rejected",
      reason: "Business details need review.",
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body["compensation"]).toBe("credit-restored");

    const restored = await s.store.get<MetaDoc<JobPostCredits>>("meta", jobPostCreditsId(owner.id));
    expect(restored?.value.remaining).toBe(1);

    const again = await s.call("POST", "/admin/listings/job-free-1001/moderate", admin, {
      status: "Rejected",
      reason: "Repeated moderation request.",
    });
    expect(again.status).toBe(200);
    const stillOne = await s.store.get<MetaDoc<JobPostCredits>>("meta", jobPostCreditsId(owner.id));
    expect(stillOne?.value.remaining).toBe(1);

    const repost = await s.call("POST", "/listings/job", owner.token, jobInput("job-free-1002", "Store helper"));
    expect(repost.status).toBe(200);
    expect(repost.body["charged"]).toBe(0);
    expect(repost.body["creditsRemaining"]).toBe(0);

    const paidAfterFree = await s.call("POST", "/listings/job", owner.token, jobInput("job-paid-1003", "Delivery associate"));
    expect(paidAfterFree.status).toBe(200);
    expect(paidAfterFree.body["charged"]).toBeGreaterThan(0);

    const rateLimited = await s.call("POST", "/listings/job", owner.token, jobInput("job-rate-limited-1004", "Evening cashier"));
    expect(rateLimited.status).toBe(429);
  });
});

describe("manual employer verification", () => {
  it("keeps a business pending until a reviewer approves it", async () => {
    const { s, owner } = await ownerAndBusiness();
    const submitted = await s.call("POST", "/me/business-verification", owner.token, {
      proofType: "Udyam",
      proofLast4: "A123",
      legalName: "Acme Retail Private Limited",
    });
    expect(submitted.status).toBe(200);
    expect(submitted.body["verification"].status).toBe("Submitted");

    const admin = await testAdmin(s);
    const queue = await s.call("GET", "/admin/business-verifications", admin);
    expect(queue.status).toBe(200);
    expect(queue.body["businessVerifications"].some((row: any) => row.id === owner.id)).toBe(true);
    const opened = await s.call("POST", `/admin/business-verifications/${owner.id}/open`, admin, {});
    expect(opened.status).toBe(200);
    expect(opened.body["details"].proofLast4).toBe("A123");

    const approved = await s.call("POST", `/admin/business-verifications/${owner.id}/decide`, admin, {
      decision: "approve",
      note: "",
    });
    expect(approved.status).toBe(200);
    const business = await s.store.get<BusinessDoc>("businesses", owner.id);
    expect(business?.verified).toBe(true);
    const status = await s.call("GET", "/me/business-verification", owner.token);
    expect(status.body["verification"].status).toBe("Approved");
  });

  it("does not let an ordinary account call privileged business-verification actions", async () => {
    const { s, owner } = await ownerAndBusiness();
    const denied = await s.call("POST", `/admin/business-verifications/${owner.id}/decide`, owner.token, {
      decision: "approve",
    });
    expect(denied.status).toBe(401);
  });
});

describe("worker contact privacy", () => {
  it("does not expose phone or WhatsApp to guests or unrelated signed-in users", async () => {
    const s = await setup("memory");
    await s.core.saveSettings({ contactVisibility: "always", requireWorkerReview: false }, "test");
    const worker = await s.login("9760000004");
    const created = await s.call("PUT", "/me/worker", worker.token, {
      trade: "plumber",
      city: "Nagpur",
      contact: { phone: "9760000004", whatsapp: "9760000004" },
    });
    expect(created.status).toBe(200);
    const workerId = created.body["worker"].id as string;

    const guest = await s.call("GET", `/workers/${workerId}`, null);
    expect(guest.body["worker"].contact.phone).toBe("");
    expect(guest.body["worker"].contact.whatsapp).toBe("");

    const other = await s.login("9760000005");
    const unrelated = await s.call("GET", `/workers/${workerId}`, other.token);
    expect(unrelated.body["worker"].contact.phone).toBe("");
    expect(unrelated.body["worker"].contact.whatsapp).toBe("");

    const ownerView = await s.call("GET", `/workers/${workerId}`, worker.token);
    expect(ownerView.body["worker"].contact.phone).toBe("9760000004");
  });
});

describe("business and HR privacy", () => {
  it("keeps each business profile private and masks HR contact from the public job feed", async () => {
    const s = await setup("memory");
    const ownerA = await s.login("9760000002");
    const ownerB = await s.login("9760000003");
    await s.call("PUT", "/me/business", ownerA.token, businessProfile("Alpha Retail"));
    await s.call("PUT", "/me/business", ownerB.token, businessProfile("Beta Retail"));
    await s.store.update("businesses", ownerA.id, { verified: true });

    const post = await s.call("POST", "/listings/job", ownerA.token, jobInput("job-private-1001"));
    expect(post.status).toBe(200);
    expect(post.body["listing"].status).toBe("Live");

    const publicFeed = await s.call("GET", "/jobs", null);
    const item = publicFeed.body["listings"].find((row: any) => row.id === "job-private-1001");
    expect(item).toBeTruthy();
    expect(item.job.hrPhone).toBe("");
    expect(item.job.address).toBe("");
    expect(item.job.hrName).toBe("");

    const snapA = await s.call("GET", "/sync?since=0", ownerA.token);
    expect(snapA.body["x"].jobs.business.name).toBe("Alpha Retail");
    expect(JSON.stringify(snapA.body["x"].jobs)).not.toContain("Beta Retail");
  });
});


describe("booking location privacy", () => {
  it("shares exact location only during active fulfilment states", async () => {
    const s = await setup("memory");
    const base = {
      id: "booking-privacy-1",
      status: "Confirmed",
      address: "12 Private Road",
      mapsUrl: "https://maps.example/private",
      lat: 21.1458,
      lng: 79.0882,
      customerPhone: "9760000001",
      visitCode: "123456",
    } as any;
    for (const status of ["Confirmed", "Quote sent", "In progress", "Awaiting confirmation"]) {
      const view = s.core.view({ ...base, status }, "worker");
      expect(view.address).toBe(base.address);
      expect(view.mapsUrl).toBe(base.mapsUrl);
      expect(view.lat).toBe(base.lat);
      expect(view.lng).toBe(base.lng);
    }
    for (const status of ["Requested", "Awaiting payment", "Declined", "Expired", "Cancelled", "Completed", "Disputed"]) {
      const view = s.core.view({ ...base, status }, "worker");
      expect(view.address).toBe("");
      expect(view.mapsUrl).toBe("");
      expect(view.lat).toBeUndefined();
      expect(view.lng).toBeUndefined();
    }
  });
});
