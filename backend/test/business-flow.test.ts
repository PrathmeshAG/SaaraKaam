import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { canAccessBusinessFlow } from "../src/business-flow.js";
import type { ApplicationDoc, ListingDoc } from "../src/domain/jobs.js";
import { setup, uploadResume } from "./helpers.js";

const previous = {
  enabled: config.businessFlowEnabled,
  ids: [...config.businessFlowAllowedUserIds],
};

afterEach(() => {
  config.businessFlowEnabled = previous.enabled;
  config.businessFlowAllowedUserIds = [...previous.ids];
});

const jobBody = (id: string, planId: string) => ({
  id,
  title: "Counter staff",
  category: "Food & restaurants",
  description: "Help at the counter.",
  skills: ["Billing"],
  city: "Nagpur",
  area: "Dharampeth",
  planId,
  dryRun: true,
  job: {
    address: "Shop 4, Laxmi Nagar, Nagpur",
    mapsUrl: "",
    hrName: "Meera",
    hrPhone: "9876501234",
    shift: "Evening",
    vacancies: 2,
    perks: [],
    experience: "Any",
    interviewDays: "Mon-Sat",
    interviewTime: "11 AM",
    bring: ["Aadhaar"],
    jobType: "Part-time" as const,
    salary: "₹8,000 / month",
  },
});

const listing = (id: string, ownerId: string): ListingDoc => ({
  id,
  kind: "Job",
  title: "Counter staff",
  owner: "Test Shop",
  ownerId,
  city: "Nagpur",
  locality: "Dharampeth",
  category: "Food & restaurants",
  price: "₹8,000 / month",
  createdAt: "2026-10-27T10:00:00.000Z",
  updatedAt: "2026-10-27T10:00:00.000Z",
  status: "Live",
  reason: "",
  source: "user",
  people: 1,
  when: "",
  budget: "",
  skills: ["Billing"],
  workKind: "",
  description: "Help at the counter.",
  expiresAt: "",
});

const application = (
  id: string,
  applicantId: string,
  ownerId: string,
  jobId: string,
  interview?: ApplicationDoc["interview"],
): ApplicationDoc => ({
  id,
  applicantId,
  applicantName: "Test applicant",
  ownerId,
  jobId,
  title: "Counter staff",
  employer: "Test Shop",
  at: "2026-10-27T10:00:00.000Z",
  updatedAt: "2026-10-27T10:00:00.000Z",
  status: interview ? "Interview scheduled" : "Application sent",
  note: "",
  phone: "9876501234",
  availability: "Immediately",
  expectedPay: "",
  decision: interview ? "Shortlisted" : "",
  ...(interview ? { interview } : {}),
});

describe("business flow access policy", () => {
  it("denies access by default and trusts only the verified internal users.id allowlist", () => {
    config.businessFlowEnabled = false;
    config.businessFlowAllowedUserIds = [];
    expect(canAccessBusinessFlow({ id: "internal-owner-id" })).toBe(false);
    expect(canAccessBusinessFlow(null)).toBe(false);
    expect(canAccessBusinessFlow(undefined)).toBe(false);

    config.businessFlowAllowedUserIds = ["internal-owner-id"];
    expect(canAccessBusinessFlow({ id: "internal-owner-id" })).toBe(true);
    expect(canAccessBusinessFlow({ id: "firebase-auth-uid" })).toBe(false);
    expect(canAccessBusinessFlow({ id: "owner@example.com" })).toBe(false);
  });

  it("allows everyone only when the backend global flag is explicitly enabled", () => {
    config.businessFlowEnabled = true;
    config.businessFlowAllowedUserIds = [];
    expect(canAccessBusinessFlow({ id: "any-internal-user" })).toBe(true);
  });

  it("allows an allowlisted user through every guarded job/business endpoint", async () => {
    const server = await setup("memory");
    config.businessFlowEnabled = false;
    const employer = await server.login("allowedemployer");
    const applicant = await server.login("allowedapplicant");
    config.businessFlowAllowedUserIds = [employer.id, applicant.id];

    const settings = await server.call("GET", "/settings", null);
    const planId = settings.body["settings"].jobPlans[0].id as string;

    expect((await server.call("GET", "/jobs", employer.token)).status).toBe(200);
    expect((await server.call("PUT", "/me/business", employer.token, {
      name: "Test Shop", category: "Retail", city: "Nagpur", locality: "Dharampeth",
    })).status).toBe(200);
    expect((await server.call("GET", "/me/business-verification", employer.token)).status).toBe(200);
    expect((await server.call("POST", "/me/business-verification", employer.token, {
      proofType: "Udyam", proofLast4: "1234", legalName: "Test Shop Private Limited",
    })).status).toBe(200);
    expect((await server.call("POST", "/listings/job", employer.token, jobBody("job_dryrun", planId))).status).toBe(200);
    expect((await server.call("POST", "/payments/order", employer.token, {
      kind: "job-listing", planId,
    })).status).toBe(200);

    await server.store.set("listings", listing("job_close", employer.id));
    expect((await server.call("POST", "/listings/job_close/close", employer.token, {})).status).toBe(200);

    await uploadResume(server, applicant.token);
    await server.store.set("listings", listing("job_apply", employer.id));
    const submitted = await server.call("POST", "/applications", applicant.token, {
      id: "app_submit", jobId: "job_apply", title: "Counter staff", employer: "Test Shop",
      note: "Ready to join", phone: "9876501234",
    });
    expect(submitted.status).toBe(200);

    await server.store.set("applications", application("app_withdraw", applicant.id, employer.id, "job_apply"));
    expect((await server.call("POST", "/applications/app_withdraw/withdraw", applicant.token, {})).status).toBe(200);

    await server.store.set("applications", application("app_interview", applicant.id, employer.id, "job_apply", {
      date: "2026-10-28", time: "11:00", address: "Shop 4, Laxmi Nagar, Nagpur",
      mapsUrl: "", hrName: "Meera", hrPhone: "9876501234", bring: [], message: "", response: "Pending",
    }));
    expect((await server.call("POST", "/applications/app_interview/interview-response", applicant.token, {
      response: "Confirmed",
    })).status).toBe(200);

    await server.store.set("applications", application("app_decide", applicant.id, employer.id, "job_apply"));
    expect((await server.call("POST", "/applications/app_decide/decide", employer.token, {
      decision: "Shortlisted",
    })).status).toBe(200);
    await server.store.set("applications", application("app_invite", applicant.id, employer.id, "job_apply"));
    expect((await server.call("POST", "/applications/app_invite/invite", employer.token, {
      date: "2026-10-28", time: "11:00", message: "Please bring your resume.",
      address: "Shop 4, Laxmi Nagar, Nagpur", hrPhone: "9876501234",
    })).status).toBe(200);

    await server.store.set("applications", application("app_advance", applicant.id, "", "job_apply"));
    expect((await server.call("POST", "/applications/app_advance/advance", applicant.token, {})).status).toBe(200);
  });

  it("rejects every guarded job/business endpoint for a normal signed-in user", async () => {
    const server = await setup("memory");
    config.businessFlowEnabled = false;
    config.businessFlowAllowedUserIds = [];
    const normal = await server.login("normaluser");
    const other = await server.login("anotheruser");
    await server.store.set("listings", listing("job_hidden", normal.id));
    await server.store.set("applications", application("app_hidden", normal.id, other.id, "job_hidden"));

    const guarded = [
      ["GET", "/jobs", undefined],
      ["PUT", "/me/business", {}],
      ["GET", "/me/business-verification", undefined],
      ["POST", "/me/business-verification", {}],
      ["POST", "/listings/job", {}],
      ["POST", "/listings/job_hidden/close", {}],
      ["POST", "/applications", {}],
      ["POST", "/applications/app_hidden/withdraw", {}],
      ["POST", "/applications/app_hidden/advance", {}],
      ["POST", "/applications/app_hidden/interview-response", { response: "Confirmed" }],
      ["POST", "/applications/app_hidden/decide", { decision: "Shortlisted" }],
      ["POST", "/applications/app_hidden/invite", {}],
      ["POST", "/payments/order", { kind: "job-listing" }],
      // Future business checkout kinds must be rejected before the current PurchaseKind schema.
      ["POST", "/payments/order", { kind: "business-plan" }],
      ["POST", "/payments/order", { kind: "hiring" }],
    ] as const;

    for (const [method, path, payload] of guarded) {
      const response = await server.call(method, path, normal.token, payload);
      expect(response.status, `${method} ${path}`).toBe(403);
    }
  });

  it("hides demo jobs, businesses and applications from normal users in sync, but returns them to allowlisted users", async () => {
    const server = await setup("memory");
    config.businessFlowEnabled = false;
    const employer = await server.login("syncallowlisted");
    const normal = await server.login("syncnormal");
    config.businessFlowAllowedUserIds = [employer.id];

    await server.store.set("listings", listing("job_demo_sync", employer.id));
    await server.store.set("listings", { ...listing("work_demo_sync", normal.id), kind: "Work post" });
    await server.store.set("businesses", {
      id: employer.id, name: "Demo Shop", category: "Retail", city: "Nagpur",
      locality: "Dharampeth", about: "Demo business", address: "Shop 4",
      mapsUrl: "", hrName: "Meera", hrPhone: "9876501234", hours: "10 AM–8 PM", photos: [],
    });
    await server.store.set("applications", application("app_demo_sync", normal.id, employer.id, "job_demo_sync"));
    await server.store.set("saved", { id: normal.id, jobs: ["job_demo_sync"] });
    await server.core.touch([employer.id, normal.id]);

    const normalSync = await server.call("GET", "/sync?since=0", normal.token);
    expect(normalSync.status).toBe(200);
    const hidden = normalSync.body["x"]["jobs"];
    expect(hidden["listings"].map((row: { kind: string }) => row.kind)).toEqual(["Work post"]);
    expect(hidden["listings"].some((row: { id: string }) => row.id === "job_demo_sync")).toBe(false);
    expect(hidden["applicants"]).toEqual([]);
    expect(hidden["applications"]).toEqual([]);
    expect(hidden["business"]).toBeNull();
    expect(hidden["saved"]).toEqual(["job_demo_sync"]);

    const ownerSync = await server.call("GET", "/sync?since=0", employer.token);
    expect(ownerSync.status).toBe(200);
    const visible = ownerSync.body["x"]["jobs"];
    expect(visible["listings"]).toHaveLength(1);
    expect(visible["listings"][0].id).toBe("job_demo_sync");
    expect(visible["business"]["name"]).toBe("Demo Shop");
    expect(visible["applicants"]).toHaveLength(1);
  });

  it("keeps work-post closing, saved-job IDs, and non-business payment orders outside the business gate", async () => {
    const server = await setup("memory");
    config.businessFlowEnabled = false;
    config.businessFlowAllowedUserIds = [];
    const normal = await server.login("normalworker");

    const workPost = await server.call("POST", "/listings/work", normal.token, {
      id: "work_post_1", title: "Need a plumber", workKind: "Plumbing", people: 1,
      when: "Today", location: "Dharampeth, Nagpur", budget: "500",
      skills: ["Tap repair"], category: "Repairs", description: "Fix a leaking tap.",
      suggestion: null,
    });
    expect(workPost.status).toBe(200);
    expect((await server.call("POST", "/listings/work_post_1/close", normal.token, {})).status).toBe(200);

    const saved = await server.call("POST", "/me/saved", normal.token, { id: "job_demo_123" });
    expect(saved.status).toBe(200);
    expect(saved.body["saved"]).toEqual(["job_demo_123"]);
    // /me/saved stores and returns opaque IDs only; it does not fetch or expose job/business records.

    const worker = await server.call("PUT", "/me/worker", normal.token, {
      name: "Ravi Plumber", trade: "plumber", headline: "Fixes taps",
      bio: "Ten years of plumbing work in Nagpur.", city: "Nagpur", area: "Dharampeth",
      experienceYears: 5, price: 300, languages: ["Hindi"],
      contact: { phone: "9876543210", whatsapp: "", instagram: "ravi.paints", facebook: "",
        allowCall: true, allowSms: true, allowWhatsapp: true },
    });
    expect(worker.status).toBe(200);
    const nonBusinessOrder = await server.call("POST", "/payments/order", normal.token, {
      kind: "worker-plan", planId: "mistri",
    });
    expect(nonBusinessOrder.status).toBe(200);
    expect(nonBusinessOrder.body["mode"]).toBe("demo");

    const leadPackOrder = await server.call("POST", "/payments/order", normal.token, {
      kind: "lead-pack",
    });
    expect(leadPackOrder.status).toBe(200);
    expect(leadPackOrder.body["mode"]).toBe("demo");

    const workerProOrder = await server.call("POST", "/payments/order", normal.token, {
      kind: "worker-pro", days: 7,
    });
    expect(workerProOrder.status).toBe(200);
    expect(workerProOrder.body["mode"]).toBe("demo");
  });
});
