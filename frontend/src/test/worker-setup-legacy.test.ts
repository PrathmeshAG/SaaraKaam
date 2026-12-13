import { describe, expect, it } from "vitest";
import { formFrom } from "../components/pages/worker-setup";
import type { Worker } from "../lib/workers";

describe("worker setup legacy records", () => {
  it("loads a worker when old data has no travel or contact object", () => {
    const legacy = {
      id: "legacy-worker",
      name: "Legacy Worker",
      trade: "plumber",
      city: "Nagpur",
      area: "",
      experienceYears: 4,
      skills: ["Leak repair"],
      languages: ["Marathi"],
      price: 300,
      photo: "",
      portfolio: [],
      priceTiers: [],
      travel: undefined,
      contact: undefined,
    } as unknown as Worker;
    const form = formFrom(legacy, "9876543210", "Nagpur", "", "Legacy Worker");
    expect(form.travel.mode).toBe("local");
    expect(form.travel.localRadiusKm).toBe(10);
    expect(form.minOrderText).toBe("");
    expect(form.contact.phone).toBe("9876543210");
    expect(form.contact.whatsapp).toBe("9876543210");
    expect(form.languages).toEqual(["Marathi"]);
  });

  it("preserves an exact custom home radius when editing an existing worker", () => {
    const worker = {
      id: "custom-radius-worker",
      name: "Custom Radius Worker",
      trade: "plumber",
      city: "Pune",
      area: "Kothrud",
      experienceYears: 3,
      skills: ["Leak repair"],
      languages: ["Marathi"],
      price: 400,
      travel: { mode: "local", localRadiusKm: 37, maxTripKm: 0, minOutstationOrder: 0, outstationNote: "" },
    } as unknown as Worker;
    const form = formFrom(worker, "9876543210", "Pune", "Kothrud");
    expect(form.travel.localRadiusKm).toBe(37);
  });
});
