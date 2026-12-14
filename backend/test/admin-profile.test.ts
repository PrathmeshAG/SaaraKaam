import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { setup } from "./helpers.js";
const cfg = config as unknown as { adminPasscode: string; production: boolean };
describe("admin worker profile editing", () => {
  afterEach(() => { cfg.adminPasscode = ""; });
  it("updates allowed fields and records structured audit entries", async () => {
    cfg.adminPasscode = "profile-edit-test"; cfg.production = false;
    const s = await setup("memory"); const person = await s.login("profile-edit");
    const worker = await s.core.saveWorker(person.id, { trade: "plumber", headline: "Old headline", bio: "Old bio", city: "Nagpur", area: "Dharampeth", lat: 21.1458, lng: 79.0882, skills: ["Pipes"], languages: ["Hindi"] });
    const admin = (await s.call("POST", "/auth/admin", null, { passcode: "profile-edit-test" })).body["token"] as string;
    const response = await s.call("PATCH", `/admin/users/${person.id}/profile`, admin, { name: "Corrected Name", city: "Pune", area: "Kharadi", headline: "Updated headline", bio: "Updated profile biography.", skills: ["Pipe repair", "Leak repair"], reason: "Corrected details from support ticket #42" });
    expect(response.status).toBe(200);
    const savedUser = await s.store.get<any>("users", person.id); const savedWorker = await s.store.get<any>("workers", worker.id);
    expect(savedUser).toMatchObject({ name: "Corrected Name", city: "Pune", locality: "Kharadi" });
    expect(savedWorker).toMatchObject({ name: "Corrected Name", city: "Pune", area: "Kharadi", bio: "Updated profile biography.", verified: false });
    const edits = (await s.store.query<any>("audit", { limit: 100 })).filter((row) => row.targetUserId === person.id);
    expect(edits).toHaveLength(6);
    expect(edits.every((row) => row.adminId === "passcode" && row.reason === "Corrected details from support ticket #42")).toBe(true);
    expect(edits.find((row) => row.field === "name")).toMatchObject({ oldValue: "Person profile-edit", newValue: "Corrected Name" });
    expect((await s.call("DELETE", `/admin/audit/${edits[0].id}`, admin)).status).toBe(404);
  });
  it("returns 403 to a normal signed-in user", async () => {
    const s = await setup("memory"); const person = await s.login("profile-user");
    expect((await s.call("PATCH", `/admin/users/${person.id}/profile`, person.token, { name: "Not allowed", reason: "Trying to change a profile" })).status).toBe(403);
  });
  it("rejects protected fields individually, blank names and reasons shorter than 10 characters", async () => {
    cfg.adminPasscode = "profile-edit-test"; cfg.production = false;
    const s = await setup("memory"); const person = await s.login("profile-locked");
    await s.core.saveWorker(person.id, { trade: "plumber", city: "Nagpur", area: "Dharampeth", lat: 21.1458, lng: 79.0882 });
    const admin = (await s.call("POST", "/auth/admin", null, { passcode: "profile-edit-test" })).body["token"] as string;
    const path = `/admin/users/${person.id}/profile`;
    const protectedFields = [
      { role: "admin" }, { phone: "9876543210" }, { email: "new@example.com" },
      { authUid: "replacement" }, { wallet: 999999 }, { verified: true },
      { roleLabel: "admin" }, { plan: "premium" }, { leadCredits: 500 },
    ];
    for (const field of protectedFields) {
      expect((await s.call("PATCH", path, admin, { bio: "Must not save", ...field, reason: "Protected field test" })).status).toBe(400);
    }
    expect((await s.call("PATCH", path, admin, { name: "   ", reason: "Name cleanup" })).status).toBe(400);
    expect((await s.call("PATCH", path, admin, { bio: "Changed", reason: "123456789" })).status).toBe(400);
    const exactMinimum = await s.call("PATCH", path, admin, { bio: "Reason length boundary", reason: "1234567890" });
    expect(exactMinimum.status).toBe(200);
  });
});
