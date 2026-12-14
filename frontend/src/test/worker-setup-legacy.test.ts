import { describe, expect, it } from "vitest";
import { formFrom, migrateLegacyWorkerSetupStep } from "../components/pages/worker-setup";
import { serveability, startFrom } from "../lib/workers";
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
    expect(form.minOrderText).toBe("");
    expect(form.contact.phone).toBe("9876543210");
    expect(form.contact.whatsapp).toBe("9876543210");
    expect(form.contact.allowCall).toBe(true);
    expect(form.contact.allowWhatsapp).toBe(true);
    expect(form.languages).toEqual(["Marathi"]);
  });

  it("keeps existing saved contact preferences when a profile is edited", () => {
    const worker = {
      id: "saved-contact-worker", name: "Saved Contact Worker", trade: "plumber",
      city: "Nagpur", area: "", experienceYears: 4, skills: ["Leak repair"],
      languages: [], price: 300, photo: "", portfolio: [], priceTiers: [],
      contact: { phone: "9876543210", whatsapp: "9876543211", instagram: "@saved", facebook: "", allowCall: false, allowSms: true, allowWhatsapp: false },
    } as unknown as Worker;
    const form = formFrom(worker, "9000000000", "Nagpur", "", "Saved Contact Worker");
    expect(form.contact).toMatchObject({ phone: "9876543210", whatsapp: "9876543211", instagram: "@saved", allowCall: false, allowWhatsapp: false });
  });

  it.each([[1, 0], [2, 1], [3, 2], [4, 3], [5, 3], [6, 4]])(
    "maps legacy saved step %i to new step index %i",
    (oldStep, expected) => expect(migrateLegacyWorkerSetupStep(String(oldStep))).toBe(expected),
  );

  it("defaults new workers to phone call and WhatsApp enabled", () => {
    const form = formFrom(undefined, "9876543210", "", "", "New Worker");
    expect(form.contact.allowCall).toBe(true);
    expect(form.contact.allowWhatsapp).toBe(true);
  });

  it("preserves an exact custom home radius when an existing worker profile is edited", () => {
    const worker = {
      id: "custom-radius-worker", name: "Custom Radius Worker", trade: "plumber",
      city: "Nagpur", area: "", experienceYears: 4, skills: ["Leak repair"],
      languages: ["Marathi"], price: 300, photo: "", portfolio: [], priceTiers: [],
      travel: { mode: "local", localRadiusKm: 37, maxTripKm: 0, minOutstationOrder: 0, outstationNote: "" },
    } as unknown as Worker;
    const form = formFrom(worker, "9876543210", "Nagpur", "", "Custom Radius Worker");
    expect(form.travel.localRadiusKm).toBe(37);
  });

  it("does not let saved legacy mohallas limit same-city matching", () => {
    const worker = {
      id: "legacy-area-worker", name: "Legacy Area Worker", trade: "plumber",
      city: "Nagpur", area: "Dharampeth", serviceAreas: ["Other Mohalla"],
      travel: { mode: "local", localRadiusKm: 25, maxTripKm: 0, minOutstationOrder: 0, outstationNote: "" },
      price: 500,
    } as unknown as Worker;
    expect(serveability(worker, "Nagpur", 500, "Dharampeth").ok).toBe(true);
  });

  it("shows only the starting price while retaining legacy tier data", () => {
    expect(startFrom({ price: 850, priceTiers: [{ label: "Old extra price", from: 100 }] })).toEqual({
      amount: 850, tier: "",
    });
  });
});

