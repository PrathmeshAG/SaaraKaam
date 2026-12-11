import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { setup } from "./helpers.js";

const oldPasscode = config.adminPasscode;
const oldProduction = config.production;
afterEach(() => {
  config.adminPasscode = oldPasscode;
  config.production = oldProduction;
});

describe("admin category creation", () => {
  it("persists a category and returns it in the next admin data refresh", async () => {
    config.production = false;
    config.adminPasscode = "category-test-passcode";
    const s = await setup("memory");
    const auth = await s.call("POST", "/auth/admin", null, { passcode: "category-test-passcode" });
    expect(auth.status).toBe(200);
    const token = auth.body["token"] as string;

    const created = await s.call("POST", "/admin/categories", token, {
      name: "Pet Grooming",
      slug: "pet-grooming",
      icon: "paw-print",
      image: "https://example.test/pet-grooming.jpg",
    });
    expect(created.status).toBe(200);
    expect(created.body["category"]).toMatchObject({
      id: "pet-grooming",
      name: "Pet Grooming",
      slug: "pet-grooming",
      icon: "paw-print",
      image: "https://example.test/pet-grooming.jpg",
      enabled: true,
      source: "community",
    });
    expect(await s.store.get("categories", "pet-grooming")).toBeTruthy();

    const refreshed = await s.call("GET", "/admin/data", token);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body["categories"]).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "pet-grooming", name: "Pet Grooming" }),
    ]));
  });

  it("returns a clear conflict for a duplicate slug", async () => {
    config.production = false;
    config.adminPasscode = "category-test-passcode";
    const s = await setup("firestore");
    const auth = await s.call("POST", "/auth/admin", null, { passcode: "category-test-passcode" });
    const token = auth.body["token"] as string;
    const body = {
      name: "Pet Grooming",
      slug: "pet-grooming",
      icon: "paw-print",
      image: "https://example.test/pet-grooming.jpg",
    };
    expect((await s.call("POST", "/admin/categories", token, body)).status).toBe(200);
    const duplicate = await s.call("POST", "/admin/categories", token, { ...body, name: "Pet Care" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body["error"]).toBe("That category slug is already in use.");
  });

  it("rejects missing required fields and unauthenticated writes", async () => {
    config.production = false;
    config.adminPasscode = "category-test-passcode";
    const s = await setup("memory");
    expect((await s.call("POST", "/admin/categories", null, {
      name: "Pet Grooming", slug: "pet-grooming",
    })).status).toBe(401);
    const auth = await s.call("POST", "/auth/admin", null, { passcode: "category-test-passcode" });
    const invalid = await s.call("POST", "/admin/categories", auth.body["token"], {
      name: "Pet Grooming", slug: "pet-grooming",
    });
    expect(invalid.status).toBe(400);
  });
});
