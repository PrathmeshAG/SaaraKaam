import { describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import type { UserDoc } from "../src/domain/docs.js";
import { setup } from "./helpers.js";

const PASS = "correct-horse-battery";
describe("account pending deletion", () => {
  it("keeps customer data during the 60-day pending window and allows owner restore", async () => {
    const s = await setup("memory");
    const customer = await s.login("9600000002");
    const u = (await s.call("GET", "/sync?since=0", customer.token)).body["user"];
    const before = await s.core.store.get<UserDoc>("users", u.id);
    expect(before).toBeDefined();
    if (!before) throw new Error("Test user was not persisted.");
    const result = await s.call("POST", "/me/delete", customer.token, { confirm: "DELETE" });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ deleted: true, pendingDeletion: true });
    const pending = await s.core.store.get<UserDoc>("users", u.id);
    expect(pending).toBeDefined();
    if (!pending) throw new Error("Pending user was not persisted.");
    expect(pending).toMatchObject({ deletionStatus: "pending deletion", status: "Active", name: before.name, email: before.email, phone: before.phone, pushSubs: [] });
    expect(new Date(pending!.purgeAt!).getTime() - new Date(pending!.deletedAt!).getTime()).toBe(60 * 24 * 60 * 60 * 1000);
    expect((await s.call("GET", "/sync?since=0", customer.token)).status).toBe(403);
    expect((await s.call("POST", "/bookings", customer.token, {})).status).toBe(403);
    expect((await s.call("GET", "/me", customer.token)).body).toMatchObject({ deletionStatus: "pending deletion" });
    expect((await s.call("GET", "/admin/deleted-accounts", customer.token)).status).toBe(401);
    const restored = await s.call("POST", "/me/restore", customer.token, {});
    expect(restored.body).toMatchObject({ restored: true });
    expect(await s.core.store.get("users", u.id)).not.toHaveProperty("deletionStatus");
    expect((await s.call("GET", "/sync?since=0", customer.token)).status).toBe(200);
  });

  it("hard blockers return 409 and plan/referral benefits require explicit confirmation", async () => {
    const s = await setup("memory");
    const w = await s.login("9600000003");
    const workerId = (await s.call("PUT", "/me/worker", w.token, {
      name: "Rich Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
      experienceYears: 5, languages: ["Hindi"], skills: ["Leaks"], price: 300, dayRate: 0, responseMins: 10, accepting: true,
      availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
    })).body["worker"].id as string;
    const u = (await s.call("GET", "/sync?since=0", w.token)).body["user"].id as string;
    await s.core.store.update("users", u, { wallet: 250, referralCredit: 20 });
    await s.core.store.update("workers", workerId, { planLeft: 2 });
    s.core.dropUser(u);
    expect((await s.call("POST", "/me/delete", w.token, { confirm: "DELETE" })).status).toBe(409);
    await s.core.store.update("users", u, { wallet: 0 });
    s.core.dropUser(u);
    const check = await s.call("GET", "/me/delete-check", w.token);
    expect(check.body["warnings"]).toHaveLength(2);
    expect((await s.call("POST", "/me/delete", w.token, { confirm: "DELETE" })).status).toBe(400);
    expect((await s.call("POST", "/me/delete", w.token, { confirm: "DELETE", acknowledgeLoss: true })).status).toBe(200);
  });


  it("hard-blocks open bookings, pending refunds and requested payouts", async () => {
    const s = await setup("memory");
    const session = await s.login("9600000004");
    const uid = (await s.call("GET", "/sync?since=0", session.token)).body["user"].id as string;
    await s.core.store.set("bookings", { id: "pending-booking", customerId: uid, status: "Requested", updatedAt: new Date(s.clock.t).toISOString() } as never);
    expect((await s.call("POST", "/me/delete", session.token, { confirm: "DELETE" })).status).toBe(409);
    await s.core.store.delete("bookings", "pending-booking");
    await s.core.store.set("payments", { id: "pending-refund", userId: uid, status: "Refund pending" } as never);
    expect((await s.call("POST", "/me/delete", session.token, { confirm: "DELETE" })).status).toBe(409);
    await s.core.store.delete("payments", "pending-refund");
    await s.core.store.update("users", uid, { workerId: "worker-payout-test" });
    await s.core.store.set("payouts", { id: "requested-payout", userId: uid, status: "Requested" } as never);
    s.core.dropUser(uid);
    expect((await s.call("POST", "/me/delete", session.token, { confirm: "DELETE" })).status).toBe(409);
  });

  it("worker approval starts pending deletion without deleting the worker, and admin can restore", async () => {
    const s = await setup("memory");
    (config as { adminPasscode: string }).adminPasscode = PASS;
    await s.core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 0 }, "t");
    const w = await s.login("9600000001");
    const wid = (await s.call("PUT", "/me/worker", w.token, {
      name: "Del Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
      experienceYears: 5, languages: ["Hindi"], skills: ["Leaks"], price: 300, dayRate: 0, visitFee: 100, responseMins: 10, accepting: true,
      availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
    })).body["worker"].id as string;
    const req = await s.call("POST", "/me/delete", w.token, { confirm: "DELETE" });
    expect(req.body).toMatchObject({ deleted: false, pending: true });
    expect((await s.call("GET", `/workers/${wid}`, null)).body["worker"].accepting).toBe(false);
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    const uid = (await s.call("GET", "/sync?since=0", w.token)).body["user"].id as string;
    expect((await s.call("POST", `/admin/deletions/${uid}/decide`, adm, { decision: "approve" })).status).toBe(200);
    expect(await s.core.store.get("workers", wid)).toBeDefined();
    expect(await s.core.store.get("users", uid)).toMatchObject({ deletionStatus: "pending deletion" });
    expect((await s.call("GET", "/sync?since=0", w.token)).status).toBe(403);
    const list = await s.call("GET", "/admin/deleted-accounts", adm);
    expect(list.body["accounts"]).toEqual(expect.arrayContaining([expect.objectContaining({ id: uid, role: "worker", status: "pending deletion" })]));
    expect((await s.call("POST", `/admin/deleted-accounts/${uid}/restore`, w.token, {})).status).toBe(401);
    expect((await s.call("POST", `/admin/deleted-accounts/${uid}/restore`, adm, {})).body).toMatchObject({ restored: true });
    expect(await s.core.store.get("users", uid)).not.toHaveProperty("deletionStatus");
    expect((await s.call("GET", `/workers/${wid}`, null)).status).toBe(200);
  });
});
