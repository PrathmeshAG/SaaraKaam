import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import type { WorkerDoc } from "../src/domain/docs.js";
import { TEST_ID_IMAGE, aadhaar, setup } from "./helpers.js";

const profileName = "Person 9000000101";
const profile = {
  name: profileName,
  dateOfBirth: "1992-04-18",
  trade: "plumber",
  headline: "Legacy headline must not be required by the new form",
  bio: "I repair taps, pipes and water pumps. I explain the work before starting.",
  city: "Nagpur",
  area: "Dharampeth",
  lat: 21.1458,
  lng: 79.0882,
  experienceYears: 7,
  languages: ["Marathi", "English"],
  skills: ["Pipe fitting", "Custom job: solar pump repair"],
  price: 850,
  dayRate: 1500,
  visitFee: 200,
  priceTiers: [{ label: "Small repair", from: 850 }, { label: "Full-day work", from: 1500 }],
  responseMins: 10,
  accepting: true,
  availableToday: true,
  workingDays: "Mon – Sat",
  hours: "9 AM – 6 PM",
  busyDates: ["2026-12-25"],
  busyUntil: "",
  serviceAreas: ["Dharampeth", "Sadar"],
  acceptsUrgent: true,
  travel: { mode: "nearby", localRadiusKm: 25, maxTripKm: 80, minOutstationOrder: 2500, outstationNote: "Travel included for larger jobs." },
  contact: { phone: "9000000101", whatsapp: "9000000101", instagram: "", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true },
  notify: { push: true, whatsapp: true, telegram: false, sms: false },
  photo: "",
  portfolio: [],
  voiceIntro: "https://cdn.example.test/legacy-intro.mp3",
};
const oldRequireId = config.requireWorkerId;

beforeEach(() => { config.requireWorkerId = true; });
afterEach(() => { config.requireWorkerId = oldRequireId; });

describe("worker registration, database and profile consistency", () => {
  it("persists every registration field, restores the same values after sign-in, and keeps private identity data off the public profile", async () => {
    const s = await setup("memory");
    await s.core.saveSettings({ requireWorkerReview: false }, "profile-consistency-test");
    const account = await s.login("9000000101");
    const fullAadhaar = aadhaar();
    const idNumber = "1234";
    const govId = { idType: "Aadhaar", idNumber, nameOnId: profileName, maskedImage: TEST_ID_IMAGE, maskConfirmed: true, liveSelfie: TEST_ID_IMAGE, selfieConsent: true };

    const registered = await s.call("PUT", "/me/worker", account.token, { ...profile, govId });
    expect(registered.status).toBe(200);
    const workerId = registered.body["worker"].id as string;

    // Compare the registration request with the persisted worker document field by field.
    const stored = await s.store.get<WorkerDoc>("workers", workerId);
    expect(stored).toMatchObject({
      name: profile.name,
      dateOfBirth: profile.dateOfBirth,
      trade: profile.trade,
      experienceYears: profile.experienceYears,
      skills: profile.skills,
      bio: profile.bio,
      languages: profile.languages,
      city: profile.city,
      area: profile.area,
      lat: profile.lat,
      lng: profile.lng,
      price: profile.price,
      dayRate: profile.dayRate,
      visitFee: profile.visitFee,
      priceTiers: profile.priceTiers,
      workingDays: profile.workingDays,
      hours: profile.hours,
      busyDates: profile.busyDates,
      serviceAreas: profile.serviceAreas,
      acceptsUrgent: profile.acceptsUrgent,
      travel: profile.travel,
      contact: profile.contact,
      notify: profile.notify,
    });
    expect(stored).not.toHaveProperty("voiceIntro");
    expect(stored).not.toHaveProperty("govId");
    expect(stored).not.toHaveProperty("idNumber");
    expect(stored).not.toHaveProperty("idImage");

    // Owner sync is the source used by the worker dashboard and edit form.
    const ownerSnapshot = await s.call("GET", "/sync?since=0", account.token);
    expect(ownerSnapshot.body["worker"]).not.toHaveProperty("voiceIntro");
    expect(ownerSnapshot.body["worker"]).toMatchObject({
      dateOfBirth: profile.dateOfBirth,
      trade: profile.trade,
      experienceYears: profile.experienceYears,
      skills: profile.skills,
      bio: profile.bio,
      languages: profile.languages,
      headline: profile.headline,
      city: profile.city,
      area: profile.area,
      lat: profile.lat,
      lng: profile.lng,
      price: profile.price,
      dayRate: profile.dayRate,
      visitFee: profile.visitFee,
      priceTiers: profile.priceTiers,
      responseMins: profile.responseMins,
      accepting: profile.accepting,
      availableToday: profile.availableToday,
      workingDays: profile.workingDays,
      hours: profile.hours,
      busyDates: profile.busyDates,
      busyUntil: profile.busyUntil,
      serviceAreas: profile.serviceAreas,
      acceptsUrgent: profile.acceptsUrgent,
      travel: profile.travel,
      contact: profile.contact,
      notify: profile.notify,
      photo: profile.photo,
      portfolio: profile.portfolio,
    });

    // A new login for the same Firebase identity must load the same saved worker values.
    const signedInAgain = await s.login("9000000101");
    const afterLogin = await s.call("GET", "/sync?since=0", signedInAgain.token);
    expect(afterLogin.body["worker"]).toMatchObject({
      dateOfBirth: profile.dateOfBirth,
      trade: profile.trade,
      experienceYears: profile.experienceYears,
      skills: profile.skills,
      bio: profile.bio,
      languages: profile.languages,
      priceTiers: profile.priceTiers,
    });

    // Public customers get relevant work details, never date of birth or verification material.
    const publicResponse = await s.call("GET", `/workers/${workerId}`, null);
    expect(publicResponse.status).toBe(200);
    expect(publicResponse.body["isOwner"]).toBe(false);
    expect(publicResponse.body["worker"]).toMatchObject({
      trade: profile.trade,
      experienceYears: profile.experienceYears,
      skills: profile.skills,
      bio: profile.bio,
      languages: profile.languages,
    });
    const publicJson = JSON.stringify(publicResponse.body);
    expect(publicResponse.body["worker"]).not.toHaveProperty("voiceIntro");
    expect(publicResponse.body["worker"]).not.toHaveProperty("dateOfBirth");
    expect(publicResponse.body["worker"]).not.toHaveProperty("lat");
    expect(publicResponse.body["worker"]).not.toHaveProperty("lng");
    expect(publicResponse.body["worker"]).not.toHaveProperty("idNumber");
    expect(publicResponse.body["worker"]).not.toHaveProperty("idImage");
    expect(publicResponse.body["worker"]).not.toHaveProperty("selfie");
    expect(publicJson).not.toContain(fullAadhaar);
    expect(publicJson).not.toContain(TEST_ID_IMAGE.slice(30, 80));

    // Even an active-booking customer may only receive contact numbers, not private identity data.
    const customer = await s.login("9000000102");
    await s.store.set("bookings", {
      id: "booking-privacy-1", customerId: customer.id, workerId, status: "Confirmed",
    } as never);
    const activeCustomerView = await s.call("GET", `/workers/${workerId}`, customer.token);
    expect(activeCustomerView.body["worker"]).not.toHaveProperty("dateOfBirth");
    expect(activeCustomerView.body["worker"]).not.toHaveProperty("lat");
    expect(activeCustomerView.body["worker"]).not.toHaveProperty("lng");
    expect(activeCustomerView.body["worker"].contact.phone).toBe(profile.contact.phone);
    expect(activeCustomerView.body["worker"]).not.toHaveProperty("idNumber");
    expect(activeCustomerView.body["worker"]).not.toHaveProperty("idImage");
    expect(activeCustomerView.body["worker"]).not.toHaveProperty("selfie");

    // A partial edit must preserve unrelated saved fields and server-owned reputation counters.
    await s.store.update("workers", workerId, { rating: 4.8, reviews: 12, jobsDone: 44, voiceIntro: "https://cdn.example.test/legacy-intro.mp3" } as Partial<WorkerDoc>);
    const updated = await s.store.get<WorkerDoc>("workers", workerId);
    if (updated) s.core.workers.upsert(updated);
    const edit = await s.call("PUT", "/me/worker", signedInAgain.token, { bio: "Updated about text, still saved on the same worker record." });
    expect(edit.status).toBe(200);
    const afterEdit = await s.store.get<WorkerDoc>("workers", workerId);
    expect(afterEdit?.voiceIntro).toBe("https://cdn.example.test/legacy-intro.mp3");
    expect(afterEdit).toMatchObject({
      bio: "Updated about text, still saved on the same worker record.",
      skills: profile.skills,
      languages: profile.languages,
      priceTiers: profile.priceTiers,
      rating: 4.8,
      reviews: 12,
      jobsDone: 44,
    });
    const publicAfterEdit = await s.call("GET", `/workers/${workerId}`, null);
    expect(publicAfterEdit.body["worker"]).not.toHaveProperty("voiceIntro");
    expect(publicAfterEdit.body["worker"]).toMatchObject({
      rating: 4.8,
      reviews: 12,
      jobsDone: 44,
      skills: profile.skills,
      languages: profile.languages,
      bio: "Updated about text, still saved on the same worker record.",
    });
    expect(publicAfterEdit.body["worker"]).not.toHaveProperty("dateOfBirth");

    // A worker whose profile is not Live can still open it when signed in as its owner.
    // The same profile must remain unavailable to every other customer and anonymous visitor.
    await s.store.update("workers", workerId, { status: "Pending review" } as Partial<WorkerDoc>);
    const pendingWorker = await s.store.get<WorkerDoc>("workers", workerId);
    if (pendingWorker) s.core.workers.upsert(pendingWorker);
    const ownerProfileResponse = await s.app.inject({
      method: "GET",
      url: `/workers/${workerId}`,
      headers: { authorization: `Bearer ${signedInAgain.token}` },
    });
    expect(ownerProfileResponse.statusCode).toBe(200);
    expect(ownerProfileResponse.headers["cache-control"]).toContain("private");
    expect(ownerProfileResponse.headers["cache-control"]).toContain("no-store");
    const ownerProfile = { body: ownerProfileResponse.json() as Record<string, any> };
    expect(ownerProfile.body["isOwner"]).toBe(true);
    expect(ownerProfile.body["isOwner"]).toBe(true);
    expect(ownerProfile.body["worker"]).toMatchObject({ id: workerId, status: "Pending review" });
    expect(ownerProfile.body["worker"]).toHaveProperty("dateOfBirth", profile.dateOfBirth);

    const otherCustomerResponse = await s.app.inject({
      method: "GET",
      url: `/workers/${workerId}`,
      headers: { authorization: `Bearer ${customer.token}` },
    });
    expect(otherCustomerResponse.statusCode).toBe(404);
    expect(otherCustomerResponse.headers["cache-control"]).toContain("no-store");
    const anonymousResponse = await s.app.inject({ method: "GET", url: `/workers/${workerId}` });
    expect(anonymousResponse.statusCode).toBe(404);
    expect(anonymousResponse.headers["cache-control"]).toContain("no-store");
  });
});
