import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { setup } from "./helpers.js";

const PASS = "correct-horse-battery";
const profile = {
  name: "Person 9811111111", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work.", city: "Nagpur", area: "Dharampeth",
  experienceYears: 5, languages: ["Hindi"], skills: ["Leak repair"], price: 300, dayRate: 0, responseMins: 10, accepting: true,
  availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
};
const govId = { idType: "Aadhaar", idLast4: "1234", nameOnId: "Person 9811111111" };
const flag = config as { requireWorkerId: boolean; adminPasscode: string };

describe("worker registration needs a government ID", () => {
  beforeEach(() => { flag.requireWorkerId = true; flag.adminPasscode = PASS; });
  afterEach(() => { flag.requireWorkerId = false; flag.adminPasscode = ""; });

  it("refuses a first registration without an ID, and with a different name", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    const none = await s.call("PUT", "/me/worker", w.token, profile);
    expect(none.status).toBe(400);
    expect(none.body["error"]).toMatch(/government ID/i);
    const wrong = await s.call("PUT", "/me/worker", w.token, { ...profile, govId: { ...govId, nameOnId: "Someone Else" } });
    expect(wrong.status).toBe(400);
    // nothing was created by the failed tries
    expect((await s.call("GET", "/sync?since=0", w.token)).body["worker"]).toBeNull();
  });

  it("registers with an ID, queues it for the team, and keeps the verified badge for later", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    const ok = await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
    expect(ok.status).toBe(200);
    expect(ok.body["worker"].verified).toBe(false);
    const snap = (await s.call("GET", "/sync?since=0", w.token)).body;
    expect(snap["x"]["verification"].verification.status).toBe("Submitted");
    expect(snap["x"]["verification"].verification.idLast4).toBe("1234");
  });

  it("locks the ID: no second ID, no name change; support can clear it", async () => {
    const s = await setup("memory");
    const w = await s.login("9811111111");
    await s.call("PUT", "/me/worker", w.token, { ...profile, govId });
    const again = await s.call("POST", "/me/verification", w.token, { ...govId, idLast4: "9999" });
    expect(again.status).toBe(409);
    expect(again.body["error"]).toMatch(/contact support/i);
    const viaProfile = await s.call("PUT", "/me/worker", w.token, { ...profile, govId: { ...govId, idLast4: "9999" } });
    expect(viaProfile.status).toBe(409);
    const rename = await s.call("PATCH", "/me", w.token, { name: "New Name" });
    expect(rename.status).toBe(409);
    expect(rename.body["error"]).toMatch(/contact support/i);

    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    expect((await s.call("POST", `/admin/verifications/${w.id}/reset`, adm, {})).status).toBe(200);
    const fresh = await s.call("POST", "/me/verification", w.token, { ...govId, idLast4: "9999" });
    expect(fresh.status).toBe(200);
  });
});
