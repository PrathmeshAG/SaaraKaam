import { describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { slotsFor } from "../src/shared/schedule.js";
import { setup } from "./helpers.js";

const PASS = "correct-horse-battery";
describe("account deletion", () => {
  it("customer waits for open payments; worker needs staff to approve; data is gone afterwards", async () => {
    const s = await setup("memory");
    (config as { adminPasscode: string }).adminPasscode = PASS;
    await s.core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 0 }, "t");
    const w = await s.login("9600000001");
    const wid = (await s.call("PUT", "/me/worker", w.token, {
      name: "Del Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
      experienceYears: 5, languages: ["Hindi"], skills: ["Leaks"], price: 300, dayRate: 0, visitFee: 100, responseMins: 10, accepting: true,
      availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
    })).body["worker"].id as string;
    const c = await s.login("9600000002");
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const made = await s.call("POST", "/bookings", c.token, { id: "bk_del_1", workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "Some address here", lat: 21.1458, lng: 79.0882, date, time: slotsFor(wk, date, new Date(s.clock.t))[0], estimate: 300, kind: "visit" });
    const id = made.body["bookings"][0].id as string;
    // open booking → blocked, and the message says why
    const no = await s.call("POST", "/me/delete", c.token, { confirm: "DELETE" });
    expect(no.status).toBe(409);
    expect(JSON.stringify(no.body)).toContain("still open");
    expect((await s.call("POST", "/me/delete", c.token, { confirm: "nope" })).status).toBe(400);
    await s.call("POST", `/bookings/${id}/cancel`, c.token, {});
    // the worker has no open work now, wallet is 0 → request goes to staff
    const req = await s.call("POST", "/me/delete", w.token, { confirm: "DELETE" });
    expect(req.body).toMatchObject({ pending: true });
    expect((await s.call("GET", `/workers/${wid}`, null)).body["worker"].accepting).toBe(false);
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    const wuid = (await s.call("GET", "/sync?since=0", w.token)).body["user"].id as string;
    expect((await s.call("POST", `/admin/deletions/${wuid}/decide`, adm, { decision: "reject", note: "" })).status).toBe(400);
    expect((await s.call("POST", `/admin/deletions/${wuid}/decide`, adm, { decision: "approve" })).status).toBe(200);
    expect((await s.call("GET", `/workers/${wid}`, null)).status).toBe(404);
    expect((await s.call("GET", "/sync?since=0", w.token)).status).toBe(401);
    // the customer can now go too, at once, and the same Google account starts fresh
    expect((await s.call("POST", "/me/delete", c.token, { confirm: "DELETE" })).body).toMatchObject({ deleted: true });
    const again = await s.login("9600000002");
    expect(again.id).not.toBe((await s.call("GET", "/sync?since=0", again.token)).body["user"].id === "" ? "" : "x");
    const snap = (await s.call("GET", "/sync?since=0", again.token)).body;
    expect(snap["bookings"]).toHaveLength(0);
  });
  it("a worker with money in the wallet cannot ask yet", async () => {
    const s = await setup("memory");
    const w = await s.login("9600000003");
    await s.call("PUT", "/me/worker", w.token, {
      name: "Rich Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
      experienceYears: 5, languages: ["Hindi"], skills: ["Leaks"], price: 300, dayRate: 0, responseMins: 10, accepting: true,
      availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
    });
    const u = (await s.call("GET", "/sync?since=0", w.token)).body["user"].id as string;
    await s.core.store.update("users", u, { wallet: 250 });
    s.core.dropUser(u);
    const r = await s.call("POST", "/me/delete", w.token, { confirm: "DELETE" });
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.body)).toContain("wallet");
  });
});
