import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  apiEnabled: true,
}));

describe("with a backend there is no invented data", () => {
  it("starts with nothing a visitor could mistake for real", async () => {
    const { initialState } = await import("../lib/store");
    const s = initialState();
    expect(s.workers).toEqual([]);
    expect(s.listings).toEqual([]);
    expect(s.conversations).toEqual([]);
    expect(s.notifications).toEqual([]);
    expect(s.reports).toEqual([]);
    expect(s.users).toEqual([]);
    expect(s.platformBookings).toEqual([]);
    expect(s.audit).toEqual([]);
    expect(s.profile.name).toBe("");
  });
});
