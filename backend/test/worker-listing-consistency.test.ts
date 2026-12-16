import { describe, expect, it } from "vitest";
import type { WorkerDoc } from "../src/domain/docs.js";
import { config } from "../src/config.js";
import { setup } from "./helpers.js";

const workerProfile = (city: string) => ({
  name: "Directory Test Worker",
  trade: "plumber",
  headline: "Reliable plumbing service",
  bio: "Experienced worker serving local homes and businesses.",
  city,
  area: "Dharampeth",
  experienceYears: 5,
  languages: ["Hindi"],
  skills: ["Leak repair"],
  price: 300,
  dayRate: 0,
  responseMins: 10,
  accepting: true,
  availableToday: true,
  workingDays: "Every day",
  hours: "9 AM – 7 PM",
  busyDates: [],
  busyUntil: "",
  serviceAreas: [],
  acceptsUrgent: false,
  travel: { mode: "local" },
  contact: { phone: "", whatsapp: "", instagram: "", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true },
  notify: { push: true, whatsapp: true, telegram: false, sms: false },
  photo: "",
  portfolio: [],
  voiceIntro: "",
});

describe("public worker directory consistency", () => {
  it("keeps city edits and public results consistent for customers, workers and logged-out visitors", async () => {
    config.seedSample = false;
    const s = await setup("memory");
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const workerAccount = await s.login("9000000101");
    const customerAccount = await s.login("9000000102");

    const created = await s.call("PUT", "/me/worker", workerAccount.token, workerProfile("Wardha"));
    expect(created.status).toBe(200);
    const workerId = created.body["worker"].id as string;

    const changed = await s.call("PUT", "/me/worker", workerAccount.token, workerProfile("Nagpur"));
    expect(changed.status).toBe(200);
    expect(changed.body["worker"].city).toBe("Nagpur");
    expect((await s.store.get<{ id: string; city: string }>("users", workerAccount.id))?.city).toBe("Nagpur");

    const publicList = await s.call("GET", "/workers?city=Nagpur&trade=plumber", null);
    const customerList = await s.call("GET", "/workers?city=Nagpur&trade=plumber", customerAccount.token);
    const workerList = await s.call("GET", "/workers?city=Nagpur&trade=plumber", workerAccount.token);

    const ids = (r: typeof publicList) => (r.body["workers"] as { id: string }[]).map((w) => w.id);
    expect(ids(publicList)).toContain(workerId);
    expect(ids(customerList)).toEqual(ids(publicList));
    expect(ids(workerList)).toEqual(ids(publicList));

    // Existing credit eligibility remains unchanged and is identical for every viewer.
    await s.store.update("workers", workerId, { leadCredits: 0 } as Partial<WorkerDoc>);
    const zeroCreditWorker = await s.store.get<WorkerDoc>("workers", workerId);
    if (zeroCreditWorker) s.core.workers.upsert(zeroCreditWorker);
    const noCreditPublic = await s.call("GET", "/workers?city=Nagpur&trade=plumber", null);
    const noCreditCustomer = await s.call("GET", "/workers?city=Nagpur&trade=plumber", customerAccount.token);
    const noCreditOwner = await s.call("GET", "/workers?city=Nagpur&trade=plumber", workerAccount.token);
    expect(ids(noCreditPublic)).not.toContain(workerId);
    expect(ids(noCreditCustomer)).toEqual(ids(noCreditPublic));
    expect(ids(noCreditOwner)).toEqual(ids(noCreditPublic));
    expect(noCreditPublic.body["matchingCount"]).toBe(0);

    // Only eligible, bookable workers contribute to the public result count.
    await s.store.update("workers", workerId, { accepting: false, status: "Pending review" } as Partial<WorkerDoc>);
    const pendingWorker = await s.store.get<WorkerDoc>("workers", workerId);
    if (pendingWorker) s.core.workers.upsert(pendingWorker);
    const pending = await s.call("GET", "/workers?city=Nagpur&trade=plumber", null);
    expect(ids(pending)).not.toContain(workerId);
    expect(pending.body["matchingCount"]).toBe(0);

    const none = await s.call("GET", "/workers?city=Nagpur&trade=cook", null);
    expect(none.body["matchingCount"]).toBe(0);
  });
  it("lists city-local and eligible travelling workers only, with counts matching the returned list", async () => {
    config.seedSample = false;
    const s = await setup("memory");
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const wardhaOwner = await s.login("9000000201");
    const travellerOwner = await s.login("9000000202");
    const nagpurLocalOwner = await s.login("9000000203");

    const wardha = await s.call("PUT", "/me/worker", wardhaOwner.token, {
      ...workerProfile("Wardha"),
      lat: 20.7453, lng: 78.6022,
      travel: { mode: "local", localRadiusKm: 10, maxTripKm: 0, minOutstationOrder: 0, outstationNote: "" },
    });
    const traveller = await s.call("PUT", "/me/worker", travellerOwner.token, {
      ...workerProfile("Nagpur"),
      lat: 21.1458, lng: 79.0882,
      travel: { mode: "nearby", localRadiusKm: 10, maxTripKm: 100, minOutstationOrder: 500, outstationNote: "" },
    });
    const nagpurLocal = await s.call("PUT", "/me/worker", nagpurLocalOwner.token, {
      ...workerProfile("Nagpur"),
      lat: 21.1458, lng: 79.0882,
      travel: { mode: "local", localRadiusKm: 10, maxTripKm: 0, minOutstationOrder: 0, outstationNote: "" },
    });
    expect(wardha.status).toBe(200);
    expect(traveller.status).toBe(200);
    expect(nagpurLocal.status).toBe(200);

    const wardhaId = wardha.body["worker"].id as string;
    const travellerId = traveller.body["worker"].id as string;
    const nagpurLocalId = nagpurLocal.body["worker"].id as string;

    const wardhaResults = await s.call("GET", "/workers?city=Wardha&trade=plumber", null);
    const wardhaIds = (wardhaResults.body["workers"] as { id: string }[]).map((w) => w.id);
    expect(wardhaIds).toContain(wardhaId);
    expect(wardhaIds).toContain(travellerId);
    expect(wardhaIds).not.toContain(nagpurLocalId);
    expect(wardhaResults.body["matchingCount"]).toBe(wardhaIds.length);

    const nagpurResults = await s.call("GET", "/workers?city=Nagpur&trade=plumber", null);
    const nagpurIds = (nagpurResults.body["workers"] as { id: string }[]).map((w) => w.id);
    expect(nagpurIds).toContain(travellerId);
    expect(nagpurIds).toContain(nagpurLocalId);
    expect(nagpurIds).not.toContain(wardhaId);
    expect(nagpurResults.body["matchingCount"]).toBe(nagpurIds.length);
  });

});
