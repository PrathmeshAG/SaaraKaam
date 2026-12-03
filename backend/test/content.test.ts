import { describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { setup, uploadResume } from "./helpers.js";

const PASS = "correct-horse-battery";
describe("legal pages, careers, resume", () => {
  it("serves drafts, lets admin edit with audit, filters careers, stores resume on applications", async () => {
    const s = await setup("memory");
    (config as { adminPasscode: string }).adminPasscode = PASS;
    const adm = (await s.call("POST", "/auth/admin", null, { passcode: PASS })).body["token"] as string;
    const list = (await s.call("GET", "/legal", null)).body["pages"] as { id: string }[];
    expect(list.map((p) => p.id)).toEqual(expect.arrayContaining(["terms", "privacy", "refund", "disclaimer", "rules", "grievance"]));
    const t = (await s.call("GET", "/legal/terms", null)).body;
    expect(t["body"]).not.toContain("{{");
    expect((await s.call("GET", "/legal/nope", null)).status).toBe(404);
    expect((await s.call("PUT", "/admin/legal/terms", null, { title: "Terms", body: "x".repeat(30) })).status).toBe(401);
    const put = await s.call("PUT", "/admin/legal/terms", adm, { title: "Terms & Conditions", body: "New terms text for {{companyName}} — long enough." });
    expect(put.body["version"]).toBe(3);
    expect((await s.call("GET", "/legal/terms", null)).body["body"]).toContain("New terms text");

    await s.call("POST", "/admin/careers", adm, { title: "Support executive", department: "Support", city: "Nagpur", type: "Full-time", description: "Help customers on chat.", apply: "jobs@saarakaam.example" });
    await s.call("POST", "/admin/careers", adm, { title: "Field agent", department: "Operations", city: "Pune", type: "Part-time", description: "Verify workers on site.", apply: "jobs@saarakaam.example" });
    const all = (await s.call("GET", "/careers", null)).body;
    expect(all["careers"]).toHaveLength(2);
    expect((await s.call("GET", "/careers?city=pune", null)).body["careers"]).toHaveLength(1);
    expect((await s.call("GET", "/careers?department=Support&type=Full-time", null)).body["careers"]).toHaveLength(1);
    expect(all["filters"].cities).toEqual(["Nagpur", "Pune"]);

    const u = await s.login("9610000001");
    expect((await s.call("PUT", "/me/resume", u.token, { fullName: "A", age: 16 })).status).toBe(400);
    const ok = await s.call("PUT", "/me/resume", u.token, { fullName: "Ravi Kumar", age: 24, education: "12th pass", experienceYears: 2, lastJob: "Helper", skills: ["Painting"], languages: ["Hindi"], about: "Hard working.", link: "" });
    expect(ok.status).toBe(200);
    expect((await s.call("POST", "/me/accept-terms", u.token, {})).status).toBe(200);
    const sync = (await s.call("GET", "/sync?since=0", u.token)).body;
    expect(sync["x"]["content"].resume.fullName).toBe("Ravi Kumar");
    expect((await s.call("POST", "/applications", u.token, { id: "ap_res_0", jobId: "sample-1", title: "Helper", employer: "Shop" })).status).toBe(422); // no resume file yet
    expect((await s.call("PUT", "/me/resume-file", u.token, { name: "x.pdf", data: Buffer.from("MZ not a document at all").toString("base64") })).status).toBe(400);
    await uploadResume(s, u.token);
    const ap = await s.call("POST", "/applications", u.token, { id: "ap_res_1", jobId: "sample-1", title: "Helper", employer: "Shop" });
    expect(ap.body["application"].resume.education).toBe("12th pass");
    expect((await s.call("GET", "/applications/ap_res_1/resume", u.token)).body["mime"]).toBe("application/pdf");
    const other = await s.login("9610000002");
    expect((await s.call("GET", "/applications/ap_res_1/resume", other.token)).status).toBe(404);
  });

  it("serves Repeat Booking Perks from the backend terms fallback when no database override exists", async () => {
    const s = await setup("memory");
    const response = await s.call("GET", "/legal/terms", null);
    expect(response.status).toBe(200);
    expect(response.body["body"]).toContain("## 6. Repeat Booking Perks");
    expect(response.body["body"]).toContain("Visit Code Safety and the Service Guarantee are available only when you book through the SaaraKaam app or website.");
    expect(response.body["body"]).not.toMatch(/hiring|employer|job seeker|businesses and job seekers/i);
    expect(await s.store.get("pages", "terms")).toBeUndefined();
  });

});
