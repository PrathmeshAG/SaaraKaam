import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock, apiEnabled: true, getToken: () => "test-token" };
});

import { sendToServer } from "@/lib/server-sync";
import { initialState } from "@/lib/store";
import { seedWorkers } from "@/lib/workers";
import type { Action } from "@/lib/store";

describe("worker profile save payload", () => {
  beforeEach(() => {
    apiMock.mockReset();
    apiMock.mockResolvedValue({});
  });

  it("forwards all editable worker fields, including price tiers, to the database API", async () => {
    const base = seedWorkers()[0]!;
    const worker = {
      ...base,
      dateOfBirth: "1992-04-18",
      lat: 18.5204,
      lng: 73.8567,
      trade: "plumber" as const,
      experienceYears: 7,
      skills: ["Pipe fitting", "Custom job: solar pump repair"],
      bio: "I repair taps, pipes and water pumps.",
      languages: ["Marathi", "English"],
      price: 850,
      dayRate: 1500,
      visitFee: 200,
      priceTiers: [{ label: "Small repair", from: 850 }, { label: "Full-day work", from: 1500 }],
      busyDates: ["2026-12-25"],
      serviceAreas: ["Dharampeth", "Sadar"],
      acceptsUrgent: true,
      travel: { ...base.travel, mode: "nearby" as const, maxTripKm: 80, minOutstationOrder: 2500 },
      contact: { ...base.contact, phone: "9000000101", whatsapp: "9000000101" },
      notify: { ...base.notify, push: true, whatsapp: true },
      portfolio: ["https://cdn.example.test/work-1.jpg"],
      photo: "https://cdn.example.test/profile.jpg",
      voiceIntro: "https://cdn.example.test/intro.mp3",
    };
    const action: Action = { type: "saveWorker", worker, at: "2026-12-13T10:00:00.000Z" };

    await sendToServer(action, worker.id, { state: initialState(), admin: false });

    const profileCall = apiMock.mock.calls.find(([path]) => path === "/me/worker");
    expect(profileCall).toBeDefined();
    expect(profileCall?.[1]).toMatchObject({
      method: "PUT",
      body: {
        dateOfBirth: worker.dateOfBirth,
        lat: worker.lat,
        lng: worker.lng,
        trade: worker.trade,
        experienceYears: worker.experienceYears,
        skills: worker.skills,
        bio: worker.bio,
        languages: worker.languages,
        price: worker.price,
        dayRate: worker.dayRate,
        visitFee: worker.visitFee,
        priceTiers: worker.priceTiers,
        busyDates: worker.busyDates,
        serviceAreas: worker.serviceAreas,
        acceptsUrgent: worker.acceptsUrgent,
        travel: worker.travel,
        contact: worker.contact,
        notify: worker.notify,
        photo: worker.photo,
        portfolio: worker.portfolio,
      },
    });
    expect(profileCall?.[1]?.body).not.toHaveProperty("voiceIntro");
  });
});
