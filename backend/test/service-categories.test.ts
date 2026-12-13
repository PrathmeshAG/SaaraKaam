import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { setup } from "./helpers.js";

const oldPasscode = config.adminPasscode;
const oldProduction = config.production;
afterEach(() => {
  config.adminPasscode = oldPasscode;
  config.production = oldProduction;
});

describe("database-backed worker service categories", () => {
  it("publishes admin-created categories and their job types, then hides disabled categories", async () => {
    config.production = false;
    config.adminPasscode = "service-category-test-passcode";
    const app = await setup("memory");
    const auth = await app.call("POST", "/auth/admin", null, { passcode: "service-category-test-passcode" });
    expect(auth.status).toBe(200);
    const token = auth.body["token"] as string;

    const created = await app.call("POST", "/api/admin/service-categories", token, {
      slug: "pet-grooming",
      name: "Pet Grooming",
      group: "Pets & care",
      keywords: ["pet", "grooming"],
      jobTypes: ["Bathing", "Hair trimming", "Nail care"],
      popular: false,
      order: 900,
      active: true,
    });
    expect(created.status).toBe(201);
    expect(created.body["item"]).toMatchObject({
      slug: "pet-grooming",
      jobTypes: ["Bathing", "Hair trimming", "Nail care"],
      active: true,
    });

    const publicList = await app.call("GET", "/api/categories", null);
    expect(publicList.body["items"]).toEqual(expect.arrayContaining([
      expect.objectContaining({ slug: "pet-grooming", jobTypes: ["Bathing", "Hair trimming", "Nail care"] }),
    ]));

    const disabled = await app.call("PATCH", "/api/admin/service-categories/pet-grooming", token, { active: false });
    expect(disabled.status).toBe(200);
    const afterDisable = await app.call("GET", "/api/categories", null);
    expect((afterDisable.body["items"] as Array<{ slug: string }>).some((item) => item.slug === "pet-grooming")).toBe(false);

    const adminList = await app.call("GET", "/api/admin/service-categories", token);
    expect(adminList.body["items"]).toEqual(expect.arrayContaining([
      expect.objectContaining({ slug: "pet-grooming", active: false, jobTypes: ["Bathing", "Hair trimming", "Nail care"] }),
    ]));
  });
});
