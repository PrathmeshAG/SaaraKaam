import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import type { VerificationDoc } from "../src/modules/verification.js";
import { TEST_ID_IMAGE, setup } from "./helpers.js";

const cfg = config as unknown as { adminEmails: string[]; requireWorkerId: boolean };
const token = (email: string, name = "") => ({ idToken: `dev:${email}:${name}` });
const profile = {
  name: "Aadhaar Test Worker", dateOfBirth: "1990-01-01", trade: "plumber", headline: "Test work", bio: "Test profile",
  city: "Nagpur", area: "Dharampeth", experienceYears: 5, languages: ["Hindi"], skills: ["Repair"], price: 300,
  dayRate: 0, responseMins: 10, accepting: true, travel: { mode: "local", localRadiusKm: 10 },
  contact: { phone: "9811111111", whatsapp: "9811111111", instagram: "", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true },
  availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
  govId: { idType: "Aadhaar", idNumber: "1234", nameOnId: "Aadhaar Test Worker", maskedImage: TEST_ID_IMAGE, maskConfirmed: true, liveSelfie: TEST_ID_IMAGE, selfieConsent: true },
};

beforeEach(() => { cfg.adminEmails = ["owner@test.in"]; cfg.requireWorkerId = true; });
afterEach(() => { cfg.adminEmails = []; cfg.requireWorkerId = false; });

async function world() {
  const s = await setup("memory");
  const owner = (await s.call("POST", "/auth/admin-google", null, token("owner@test.in", "Owner"))).body["token"] as string;
  const worker = await s.login("9811111111");
  await s.call("PUT", "/me/worker", worker.token, profile);
  const v = await s.store.get<VerificationDoc>("verifications", worker.id);
  if (!v) throw new Error("worker verification fixture was not created");
  return { s, owner, worker, id: v.id };
}
const path = (id: string) => `/admin/verifications/${id}`;
const body = (over: Record<string, unknown> = {}) => ({ image: TEST_ID_IMAGE, last4: "5678", ...over });

describe("admin Aadhaar remasking", () => {
  it("rejects non-admin callers", async () => {
    const { s, worker, id } = await world();
    expect([401, 403]).toContain((await s.call("POST", `${path(id)}/remask`, worker.token, body())).status);
  });

  it("requires the admin to open the image first", async () => {
    const { s, owner, id } = await world();
    expect((await s.call("POST", `${path(id)}/remask`, owner, body())).status).toBe(409);
  });

  it("rejects a check that is no longer pending", async () => {
    const { s, owner, id } = await world();
    await s.call("POST", `${path(id)}/open`, owner, {});
    await s.store.update("verifications", id, { status: "Rejected" });
    expect((await s.call("POST", `${path(id)}/remask`, owner, body())).status).toBe(409);
  });

  it("rejects invalid image data and invalid last four digits", async () => {
    const { s, owner, id } = await world();
    await s.call("POST", `${path(id)}/open`, owner, {});
    expect((await s.call("POST", `${path(id)}/remask`, owner, body({ image: "not-an-image" }))).status).toBe(400);
    expect((await s.call("POST", `${path(id)}/remask`, owner, body({ last4: "12345678" }))).status).toBe(400);
  });

  it("replaces the encrypted image, resets mask confirmation, and blocks approval until confirmed again", async () => {
    const { s, owner, id } = await world();
    await s.call("POST", `${path(id)}/open`, owner, {});
    const saved = await s.call("POST", `${path(id)}/remask`, owner, body());
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ ok: true, imageMaskStatus: "Pending" });
    const v = await s.store.get<VerificationDoc>("verifications", id);
    expect(v).toMatchObject({ idLast4: "5678", imageMaskStatus: "Pending" });
    const stored = await s.store.get<{ id: string; sealed: string; masked: boolean; maskStatus: string }>("verificationImages", id);
    expect(stored).toMatchObject({ masked: false, maskStatus: "Pending" });
    expect(stored?.sealed).not.toContain(TEST_ID_IMAGE);
    expect((await s.call("POST", `${path(id)}/decide`, owner, { decision: "approve", note: "" })).status).toBe(409);
    expect((await s.call("POST", `${path(id)}/mask-review`, owner, { decision: "confirm" })).status).toBe(200);
    expect((await s.call("POST", `${path(id)}/decide`, owner, { decision: "approve", note: "" })).status).toBe(200);
  });
});
