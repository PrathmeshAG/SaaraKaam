import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { idProblem, normalizeId, verhoeffValid } from "../src/shared/govid.js";
import { openSealed, seal } from "../src/security.js";
import { TEST_ID_IMAGE, aadhaar, setup } from "./helpers.js";

const PASS = "correct-horse-battery";
const profile = {
  name: "Person 9811111111", dateOfBirth: "1990-01-01", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work.", city: "Nagpur", area: "Dharampeth", lat: 21.1458, lng: 79.0882,
  experienceYears: 5, languages: ["Hindi"], skills: ["Leak repair"], price: 300, dayRate: 0, responseMins: 10, accepting: true, travel: { mode: "local", localRadiusKm: 10 }, contact: { phone: "9811111111", whatsapp: "9811111111", instagram: "", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true },
  availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
};
const govId = { idType: "Aadhaar", idNumber: "1234", nameOnId: "Person 9811111111", maskedImage: TEST_ID_IMAGE, maskConfirmed: true, liveSelfie: TEST_ID_IMAGE, selfieConsent: true };
const flag = config as { requireWorkerId: boolean; adminPasscode: string };

describe("ID number rules", () => {
  it("each kind of ID has its own shape, and Aadhaar has a check digit", () => {
    expect(verhoeffValid(aadhaar())).toBe(true);
    expect(idProblem("Aadhaar", "1234")).toBeNull();
    expect(idProblem("Aadhaar", "123456789012")).toMatch(/last 4 Aadhaar digits/);
    expect(idProblem("Aadhaar", "12A4")).toMatch(/last 4 Aadhaar digits/);
    expect(idProblem("PAN", "abcde1234f")).toBeNull();
    expect(idProblem("PAN", "ABCDE12345")).toMatch(/PAN/);
    expect(idProblem("Voter ID", "ABC1234567")).toBeNull();
    expect(idProblem("Voter ID", "AB12345678")).toMatch(/Voter ID/);
    expect(idProblem("Driving licence", "MH12 2011 0062821")).toBeNull();
    expect(idProblem("Driving licence", "MH-12-20110062821")).toBeNull();
    expect(idProblem("Passport", "K1234567")).toBeNull();
    expect(idProblem("Passport", "Q1234567")).toMatch(/Passport/);
    expect(idProblem("PAN", "")).toMatch(/Enter your PAN/);
    expect(normalizeId("mh12-2011 0062821")).toBe("MH1220110062821");
  });
  it("sealed text can be read back only with the same secret", () => {
    const sealed = seal("ABCDE1234F", "secret-one-secret-one-secret-one");
    expect(sealed).not.toContain("ABCDE");
    expect(openSealed(sealed, "secret-one-secret-one-secret-one")).toBe("ABCDE1234F");
    expect(openSealed(sealed, "secret-two-secret-two-secret-two")).toBeNull();
    expect(openSealed(sealed.slice(0, -2) + "xx", "secret-one-secret-one-secret-one")).toBeNull();
  });
});

describe("worker registration needs a government ID with its photo", () => {
  beforeEach(() => { flag.requireWorkerId = true; flag.adminPasscode = PASS; });
  afterEach(() => { flag.requireWorkerId = false; flag.adminPasscode = ""; });

  it("refuses a first registration without an ID, with a wrong number, without a photo, or with a different name", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    const none = await s.call("PUT", "/me/worker", w.token, profile);
    expect(none.status).toBe(400);
    expect(none.body["error"]).toMatch(/government ID/i);
    const badNumber = await s.call("PUT", "/me/worker", w.token, { ...profile, govId: { ...govId, idNumber: "234567890123" } });
    expect(badNumber.status).toBe(400);
    const extraFullNumber = await s.call("PUT", "/me/worker", w.token, { ...profile, govId: { ...govId, idNumber: "123456789012" } });
    expect(extraFullNumber.status).toBe(400);
    const noPhoto = await s.call("PUT", "/me/worker", w.token, { ...profile, govId: { ...govId, maskedImage: "" } });
    expect(noPhoto.status).toBe(400);
    const notPicture = await s.call("PUT", "/me/worker", w.token, { ...profile, govId: { ...govId, maskedImage: `data:image/jpeg;base64,${Buffer.alloc(4000, 65).toString("base64")}` } });
    expect(notPicture.status).toBe(400); // right label, but the bytes are not a JPEG
    const wrong = await s.call("PUT", "/me/worker", w.token, { ...profile, govId: { ...govId, nameOnId: "Someone Else" } });
    expect(wrong.status).toBe(400);
    expect((await s.call("GET", "/sync?since=0", w.token)).body["worker"]).toBeNull(); // nothing was created
  });


  it("requires complete fields for a new worker but still accepts partial updates after registration", async () => {
    const s = await setup("memory");
    const incomplete = await s.login("9811111122");
    const { dateOfBirth: _dateOfBirth, ...withoutDob } = profile;
    const missingDob = await s.call("PUT", "/me/worker", incomplete.token, {
      ...withoutDob,
      govId: { ...govId, nameOnId: "Person 9811111122" },
    });
    expect(missingDob.status).toBe(400);
    expect(missingDob.body["error"]).toMatch(/date of birth/i);
    expect((await s.call("GET", "/sync?since=0", incomplete.token)).body["worker"]).toBeNull();

    const existing = await s.login("9811111133");
    const created = await s.call("PUT", "/me/worker", existing.token, {
      ...profile,
      name: "Person 9811111133",
      govId: { ...govId, nameOnId: "Person 9811111133" },
    });
    expect(created.status).toBe(200);
    const partial = await s.call("PUT", "/me/worker", existing.token, { bio: "Updated profile description." });
    expect(partial.status).toBe(200);
    expect(partial.body["worker"]).toMatchObject({
      name: "Person 9811111133",
      trade: "plumber",
      city: "Nagpur",
      bio: "Updated profile description.",
    });
  });

  it("enforces the 18-to-80 age range on new worker registrations", async () => {
    const s = await setup("memory");
    const register = async (phoneNumber: string, dateOfBirth: string) => {
      const w = await s.login(phoneNumber);
      return s.call("PUT", "/me/worker", w.token, {
        ...profile,
        name: `Person ${phoneNumber}`,
        dateOfBirth,
        govId: { ...govId, nameOnId: `Person ${phoneNumber}` },
      });
    };

    const exactly18 = await register("9811111151", "2008-10-27");
    expect(exactly18.status).toBe(200);

    const oneDayShort = await register("9811111152", "2008-10-28");
    expect(oneDayShort.status).toBe(400);
    expect(oneDayShort.body["error"]).toBe("You must be 18 or older to register");

    const future = await register("9811111153", "2026-10-28");
    expect(future.status).toBe(400);
    expect(future.body["error"]).toBe("Enter a valid date of birth.");

    const over80 = await register("9811111154", "1946-10-26");
    expect(over80.status).toBe(400);
    expect(over80.body["error"]).toBe("Enter a valid date of birth.");
  });

  it("accepts a custom job type entered through Other as the required registration skill", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111144");
    const customSkill = "Custom modular kitchen fitting";
    const result = await s.call("PUT", "/me/worker", w.token, {
      ...profile,
      name: "Person 9811111144",
      skills: [customSkill],
      govId: { ...govId, nameOnId: "Person 9811111144" },
    });
    expect(result.status).toBe(200);
    expect(result.body["worker"].skills).toEqual([customSkill]);
  });

  it("registers with number and photo; only the last 4 reach the worker's screen; the badge waits for staff", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    const ok = await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
    expect(ok.status).toBe(200);
    expect(ok.body["worker"].verified).toBe(false);
    const snapJson = JSON.stringify((await s.call("GET", "/sync?since=0", w.token)).body);
    expect(snapJson).toContain('"status":"Submitted"');
    expect(snapJson).toContain('"idLast4":"1234"');
    expect(snapJson).not.toContain(aadhaar());
    expect(snapJson).not.toContain("base64");
    // what is stored is sealed
    const stored = JSON.stringify(await s.store.get("verifications", w.id)) + JSON.stringify(await s.store.get("verificationImages", w.id));
    expect(stored).not.toContain(aadhaar());
    expect((await s.store.get<{ id: string; idNumberSealed?: string }>("verifications", w.id))?.idNumberSealed).toBeUndefined();
    expect((await s.store.get<{ id: string; masked?: boolean; maskStatus?: string }>("verificationImages", w.id))?.masked).toBe(false);
    expect((await s.store.get<{ id: string; maskStatus?: string }>("verificationImages", w.id))?.maskStatus).toBe("Pending");
    expect((await s.store.get<{ id: string; imageMaskStatus?: string; idNumberSealed?: string }>("verifications", w.id))?.imageMaskStatus).toBe("Pending");
    expect((await s.store.get<{ id: string; idNumberSealed?: string }>("verifications", w.id))?.idNumberSealed).toBeUndefined();
    expect(stored).not.toContain(TEST_ID_IMAGE.slice(30, 80));
    const selfieStored = JSON.stringify(await s.store.get("verificationSelfies", w.id));
    expect(selfieStored).not.toContain(TEST_ID_IMAGE.slice(30, 80));
  });



  it("keeps Aadhaar images pending until an admin confirms the mask, and blocks approval before that", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    const created = await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
    expect(created.status).toBe(200);
    expect((await s.store.get<{ id: string; imageMaskStatus?: string }>("verifications", w.id))?.imageMaskStatus).toBe("Pending");
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    await s.call("POST", `/admin/verifications/${w.id}/open`, adm, {});
    const blocked = await s.call("POST", `/admin/verifications/${w.id}/decide`, adm, { decision: "approve", note: "" });
    expect(blocked.status).toBe(409);
    const confirmed = await s.call("POST", `/admin/verifications/${w.id}/mask-review`, adm, { decision: "confirm" });
    expect(confirmed.status).toBe(200);
    expect((await s.store.get<{ id: string; maskStatus?: string }>("verificationImages", w.id))?.maskStatus).toBe("Confirmed");
    const approved = await s.call("POST", `/admin/verifications/${w.id}/decide`, adm, { decision: "approve", note: "" });
    expect(approved.status).toBe(200);
    expect((await s.store.get<{ id: string; status: string }>("verifications", w.id))?.status).toBe("Approved");
  });

  it("limits Aadhaar submissions to three per user per day across retries", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111199");
    const rateProfile = { ...profile, name: "Person 9811111199", contact: { ...profile.contact, phone: "9811111199", whatsapp: "9811111199" } };
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const submitted = await s.call("PUT", "/me/worker", w.token, { ...rateProfile, govId: { ...govId, nameOnId: rateProfile.name } });
      expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
      await s.call("POST", `/admin/verifications/${w.id}/open`, adm, {});
      const rejected = await s.call("POST", `/admin/verifications/${w.id}/decide`, adm, { decision: "reject", note: "Please correct the image." });
      expect(rejected.status).toBe(200);
    }
    const fourth = await s.call("PUT", "/me/worker", w.token, { ...rateProfile, govId: { ...govId, nameOnId: rateProfile.name } });
    expect(fourth.status).toBe(429);
    expect(fourth.body["error"]).toMatch(/3 times per day/i);
  });

  it("deletes an unmasked Aadhaar image and asks the worker to upload a replacement", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    await s.call("POST", `/admin/verifications/${w.id}/open`, adm, {});
    const review = await s.call("POST", `/admin/verifications/${w.id}/mask-review`, adm, {
      decision: "reupload", note: "The Aadhaar number is still visible. Please cover the first 8 digits and upload again.",
    });
    expect(review.status).toBe(200);
    expect(await s.store.get("verificationImages", w.id)).toBeFalsy();
    expect(await s.store.get("verificationSelfies", w.id)).toBeFalsy();
    expect(await s.store.get<{ id: string; status: string; imageMaskStatus?: string }>("verifications", w.id)).toMatchObject({ status: "Rejected", imageMaskStatus: "Pending" });
    const resubmitted = await s.call("PUT", "/me/worker", w.token, { ...profile, govId: { ...govId, idNumber: "5678" } });
    expect(resubmitted.status).toBe(200);
    expect(await s.store.get<{ id: string; status: string; tries: number; idLast4: string; imageMaskStatus?: string }>("verifications", w.id)).toMatchObject({ status: "Submitted", tries: 2, idLast4: "5678", imageMaskStatus: "Pending" });
  });

  it("exposes the live selfie only through the admin review endpoint", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
    // Aadhaar full numbers are never sealed or retained, even for admin review.
    expect((await s.store.get<{ id: string; idNumberSealed?: string }>("verifications", w.id))?.idNumberSealed).toBeUndefined();
    const denied = await s.call("POST", `/admin/verifications/${w.id}/open`, w.token, {});
    expect(denied.status).toBe(401);
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    const opened = await s.call("POST", `/admin/verifications/${w.id}/open`, adm, {});
    expect(opened.status).toBe(200);
    expect(opened.body["details"].selfie).toBe(TEST_ID_IMAGE);
    expect(opened.body["details"].idNumber).toBe("");
    expect(JSON.stringify(opened.body)).not.toContain(aadhaar());
    expect(opened.body["details"].idLast4).toBe("1234");
    expect(opened.body["worker"]).toHaveProperty("photo");
  });

  it("allows a worker to resubmit a rejected ID with a fresh live selfie", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    await s.call("POST", `/admin/verifications/${w.id}/open`, adm, {});
    const rejected = await s.call("POST", `/admin/verifications/${w.id}/decide`, adm, { decision: "reject", note: "Please retake the selfie." });
    expect(rejected.status).toBe(200);
    expect(await s.store.get("verificationImages", w.id)).toBeFalsy();
    expect(await s.store.get("verificationSelfies", w.id)).toBeFalsy();
    const resubmitted = await s.call("PUT", "/me/worker", w.token, {
      ...profile, govId: { ...govId, idNumber: "5678" },
    });
    expect(resubmitted.status).toBe(200);
    expect(await s.store.get("verifications", w.id)).toMatchObject({ status: "Submitted", tries: 2, idLast4: "5678" });
    expect(await s.store.get("verificationSelfies", w.id)).toBeTruthy();
  });

  it("locks the ID: no second ID, no name change; support can clear it (and the photo)", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
    const other = { ...govId, idNumber: "5678" };
    const again = await s.call("POST", "/me/verification", w.token, other);
    expect(again.status).toBe(409);
    expect(again.body["error"]).toMatch(/contact support/i);
    expect((await s.call("PUT", "/me/worker", w.token, { ...profile, govId: other })).status).toBe(409);
    const rename = await s.call("PATCH", "/me", w.token, { name: "New Name" });
    expect(rename.status).toBe(409);
    expect(rename.body["error"]).toMatch(/contact support/i);

    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    expect((await s.call("POST", `/admin/verifications/${w.id}/reset`, adm, {})).status).toBe(200);
    expect(await s.store.get("verificationImages", w.id)).toBeFalsy();
    expect((await s.call("POST", "/me/verification", w.token, other)).status).toBe(200);
  });
});

describe("changing a name", () => {
  beforeEach(() => { flag.requireWorkerId = true; flag.adminPasscode = PASS; });
  afterEach(() => { flag.requireWorkerId = false; flag.adminPasscode = ""; });
  const adminOf = async (s: Awaited<ReturnType<typeof setup>>) => (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;

  it("a customer with no worker profile can change their own name", async () => {
    const s = await setup("memory");
    const c = await s.login("9822222222");
    const r = await s.call("PATCH", "/me", c.token, { name: "Asha Verma" });
    expect(r.status).toBe(200);
    expect(r.body["user"].name).toBe("Asha Verma");
  });

  it("support can change a worker's name; the ID stays if it still matches, and is cleared if it does not", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
    const adm = await adminOf(s);
    // only staff, and a reason is needed
    expect((await s.call("POST", `/admin/users/${w.id}/rename`, w.token, { name: "X Y", reason: "typo" })).status).toBe(401);
    expect((await s.call("POST", `/admin/users/${w.id}/rename`, adm, { name: "PERSON 9811111111", reason: "" })).status).toBe(400);
    // same name apart from capitals: the ID on file still matches, so it stays
    const same = await s.call("POST", `/admin/users/${w.id}/rename`, adm, { name: "PERSON 9811111111", reason: "Capital letters as on the ID" });
    expect(same.status).toBe(200);
    expect(same.body["idCleared"]).toBe(false);
    expect(await s.store.get("verifications", w.id)).toBeTruthy();
    // a different name: the ID no longer matches, so it is cleared and the worker gives it again
    const diff = await s.call("POST", `/admin/users/${w.id}/rename`, adm, { name: "Ravi Sharma", reason: "Legal name change, certificate seen" });
    expect(diff.status).toBe(200);
    expect(diff.body["idCleared"]).toBe(true);
    expect(await s.store.get("verifications", w.id)).toBeFalsy();
    expect(await s.store.get("verificationImages", w.id)).toBeFalsy();
    expect(await s.store.get("verificationSelfies", w.id)).toBeFalsy();
    const snap = (await s.call("GET", "/sync?since=0", w.token)).body;
    expect(snap["worker"].name).toBe("Ravi Sharma");
    expect(snap["worker"].verified).toBe(false);
    // the worker can give the ID again, now with the new name
    const again = await s.call("POST", "/me/verification", w.token, { ...govId, nameOnId: "Ravi Sharma" });
    expect(again.status).toBe(200);
    // the worker still cannot rename themselves
    expect((await s.call("PATCH", "/me", w.token, { name: "Someone Else" })).status).toBe(409);
  });
});
