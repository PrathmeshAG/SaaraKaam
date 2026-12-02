import { describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { defaultAdminSettings } from "../src/shared/admin-data.js";
import { setup } from "./helpers.js";

const PASS = "correct-horse-battery";
describe("repro: full settings save from the admin screen", () => {
  it("saves company name and shows it on the legal page", async () => {
    const s = await setup("memory");
    (config as { adminPasscode: string }).adminPasscode = PASS;
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    const full = { ...defaultAdminSettings(), companyName: "Acme Services Pvt Ltd" };
    const r = await s.call("PUT", "/admin/settings", adm, full);
    console.log("STATUS", r.status, JSON.stringify(r.body).slice(0, 300));
    expect(r.status).toBe(200);
    const t = (await s.call("GET", "/legal/terms", null)).body["body"] as string;
    expect(t).toContain("Acme Services Pvt Ltd");
    (config as { adminPasscode: string }).adminPasscode = "";
  });
});
