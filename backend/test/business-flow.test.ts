import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { canAccessBusinessFlow, isLegacyBusinessJob } from "../src/business-flow.js";
import { setup, uploadResume } from "./helpers.js";

const previous = {
  enabled: config.businessFlowEnabled,
  ids: [...config.businessFlowAllowedUserIds],
  cutoff: config.businessFlowLegacyCutoff,
};

afterEach(() => {
  config.businessFlowEnabled = previous.enabled;
  config.businessFlowAllowedUserIds = [...previous.ids];
  config.businessFlowLegacyCutoff = previous.cutoff;
});

describe("business flow access policy", () => {
  it("denies access by default when disabled and the allowlist is empty", () => {
    config.businessFlowEnabled = false;
    config.businessFlowAllowedUserIds = [];
    expect(canAccessBusinessFlow({ id: "u-owner" })).toBe(false);
    expect(canAccessBusinessFlow(null)).toBe(false);
    expect(canAccessBusinessFlow(undefined)).toBe(false);
  });

  it("matches only the verified internal users.id against the server allowlist", () => {
    config.businessFlowEnabled = false;
    config.businessFlowAllowedUserIds = ["u-owner"];
    expect(canAccessBusinessFlow({ id: "u-owner" })).toBe(true);
    expect(canAccessBusinessFlow({ id: "firebase-auth-uid" })).toBe(false);
    expect(canAccessBusinessFlow({ id: "owner@example.com" })).toBe(false);
  });

  it("allows everyone only when the backend global flag is explicitly enabled", () => {
    config.businessFlowEnabled = true;
    config.businessFlowAllowedUserIds = [];
    expect(canAccessBusinessFlow({ id: "u-anyone" })).toBe(true);
  });

  it("allows only listings created before the configured deployment cutoff for legacy employer responses", () => {
    config.businessFlowLegacyCutoff = "2026-12-04T00:00:00.000Z";
    expect(isLegacyBusinessJob("2026-12-03T23:59:59.000Z")).toBe(true);
    expect(isLegacyBusinessJob("2026-12-04T00:00:00.000Z")).toBe(false);
    expect(isLegacyBusinessJob("not-a-date")).toBe(false);
    config.businessFlowLegacyCutoff = "";
    expect(isLegacyBusinessJob("2026-12-03T23:59:59.000Z")).toBe(false);
  });

  it("blocks business write and verification routes for a signed-in non-allowlisted user", async () => {
    const server = await setup();
    config.businessFlowEnabled = false;
    config.businessFlowAllowedUserIds = [];
    const owner = await server.login("featureflag");

    expect((await server.call("PUT", "/me/business", owner.token, {})).status).toBe(403);
    expect((await server.call("GET", "/me/business-verification", owner.token)).status).toBe(403);
    expect((await server.call("POST", "/me/business-verification", owner.token, {})).status).toBe(403);
    expect((await server.call("POST", "/listings/job", owner.token, {})).status).toBe(403);
    expect((await server.call("POST", "/payments/order", owner.token, { kind: "job-listing" })).status).toBe(403);
  });
  it("keeps a non-allowlisted job seeker's sync data unchanged apart from business-only fields, and permits worker-plan orders", async () => {
    const server = await setup("memory");
    config.businessFlowEnabled = true;
    config.businessFlowAllowedUserIds = [];
    config.businessFlowLegacyCutoff = "";

    const employer = await server.login("syncemployer");
    const seeker = await server.login("syncseeker");
    await server.core.saveSettings({ requireBusinessVerification: false }, "test");
    const settings = await server.call("GET", "/settings", null);
    const planId = settings.body["settings"].jobPlans[0].id as string;
    const posted = await server.call("POST", "/listings/job", employer.token, {
      id: "sync_job1", title: "Counter staff", category: "Food & restaurants",
      description: "Help at the counter.", skills: ["Billing"], city: "Nagpur",
      area: "Dharampeth", planId,
      job: {
        address: "Shop 4, Laxmi Nagar, Nagpur", mapsUrl: "", hrName: "Meera",
        hrPhone: "9876501234", shift: "Evening", vacancies: 2, perks: [],
        experience: "Any", interviewDays: "Mon-Sat", interviewTime: "11 AM",
        bring: ["Aadhaar"], jobType: "Part-time", salary: "₹8,000 / month",
      },
    });
    expect(posted.status).toBe(200);
    await uploadResume(server, seeker.token);
    expect((await server.call("POST", "/applications", seeker.token, {
      id: "sync_app1", jobId: "sync_job1", title: "Counter staff", note: "Ready to join",
      phone: "9123456789",
    })).status).toBe(200);
    expect((await server.call("POST", "/me/saved", seeker.token, { id: "sync_job1" })).status).toBe(200);

    // Capture the canonical Core sync snapshot with the feature flag off, then compare the HTTP projection.
    config.businessFlowEnabled = false;
    const expected = await server.core.syncFor(seeker.id, 0);
    const response = await server.call("GET", "/sync?since=0", seeker.token);
    expect(response.status).toBe(200);
    const actual = structuredClone(response.body);
    delete actual["businessFlowAccess"];
    delete actual["legacyBusinessAccess"];
    const actualJobs = actual["x"]["jobs"] as Record<string, unknown>;
    expect(actualJobs["listings"]).toEqual([]);
    expect(actualJobs["applicants"]).toEqual([]);
    expect(actualJobs["business"]).toBeNull();
    expect(actualJobs).not.toHaveProperty("jobCredits");
    expect(actualJobs).not.toHaveProperty("freeFirstPostUsed");
    delete actualJobs["listings"];
    delete actualJobs["applicants"];
    delete actualJobs["business"];
    expect(actual).toEqual(expected);
    expect(actualJobs["applications"]).toHaveLength(1);
    expect(actualJobs["saved"]).toEqual(["sync_job1"]);

    const worker = await server.login("syncworker");
    expect((await server.call("PUT", "/me/worker", worker.token, {
      name: "Ravi Plumber", trade: "plumber", headline: "Fixes taps",
      bio: "Ten years of plumbing work in Nagpur.", city: "Nagpur", area: "Dharampeth",
      experienceYears: 5, price: 300, languages: ["Hindi"],
      contact: { phone: "9876543210", whatsapp: "", instagram: "ravi.paints", facebook: "",
        allowCall: true, allowSms: true, allowWhatsapp: true },
    })).status).toBe(200);
    const nonJobOrder = await server.call("POST", "/payments/order", worker.token, {
      kind: "worker-plan", planId: "mistri",
    });
    expect(nonJobOrder.status).toBe(200);
    expect(nonJobOrder.body["mode"]).toBe("demo");
  });


});
