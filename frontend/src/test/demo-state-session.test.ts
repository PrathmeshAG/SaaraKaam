import { describe, expect, it } from "vitest";
import {
  isServerOwnedAction,
  sanitizeForMode,
  shouldRunDemoAutoAccept,
} from "@/lib/demo-state";
import type { Action } from "@/lib/store";

describe("live session and demo booking boundaries", () => {
  it("keeps simulated auto-accept enabled in demo mode", () => {
    expect(shouldRunDemoAutoAccept(false)).toBe(true);
  });

  it("never enables simulated auto-accept when the backend is configured", () => {
    expect(shouldRunDemoAutoAccept(true)).toBe(false);
  });

  it("removes only browser-cached bookings in live mode so the next server sync repopulates real ones", () => {
    const cached = {
      bookings: [{ id: "old-local-booking" }],
      workRequests: [{ id: "old-local-request" }],
      profile: { name: "Cached profile" },
    };
    const live = sanitizeForMode(cached, true);
    expect(live.bookings).toEqual([]);
    expect(live.workRequests).toEqual([]);
    expect(live.profile).toMatchObject({ name: "Cached profile" });
    expect(sanitizeForMode(cached, false).bookings).toHaveLength(1);
  });

  it("classifies booking writes as server-owned, not local demo actions", () => {
    const action = {
      type: "createBooking",
      id: "booking-1",
      at: "2026-12-17T00:00:00.000Z",
    } as Action;
    expect(isServerOwnedAction(action)).toBe(true);
  });


  it("keeps worker cancellation server-owned so it is never saved locally without a token", () => {
    const action = {
      type: "workerCancelBooking",
      id: "booking-1",
      reason: "sick",
      at: "2026-12-20T10:00:00.000Z",
    } as Action;
    expect(isServerOwnedAction(action)).toBe(true);
  });

  it("does not classify browse, city, sign-in/out, or admin actions as user-session writes", () => {
    const allowed = [
      { type: "signIn" },
      { type: "signOut" },
      { type: "setMode", mode: "user" },
      { type: "toggleSaved", id: "job-1" },
      { type: "serverWorkers", workers: [] },
      { type: "setUserStatus", id: "u1", status: "Active" },
    ] as unknown as Action[];
    for (const action of allowed) expect(isServerOwnedAction(action)).toBe(false);
  });
});
