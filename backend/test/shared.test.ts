import { describe, expect, it } from "vitest";
import { appointmentDate } from "../src/shared/schedule.js";
import { expire, noShowDeadline, reportNotHome } from "../src/domain/engine.js";
import { noShowDeadline } from "../src/domain/engine.js";
import type { BookingDoc } from "../src/domain/docs.js";
// @ts-expect-error plain script
import { inSync } from "../scripts/sync-shared.mjs";

describe("shared rules", () => {
  it("match the frontend copies exactly", () => {
    expect(inSync()).toBe(true);
  });
});

describe("India-local booking times", () => {
  it("converts 4 PM IST to the same instant regardless of server timezone", () => {
    expect(appointmentDate("2026-11-25", "4:00 PM")?.toISOString()).toBe("2026-11-25T10:30:00.000Z");
  });
  it("converts 5 PM IST to 11:30 UTC", () => {
    expect(appointmentDate("2026-11-25", "5:00 PM")?.toISOString()).toBe("2026-11-25T11:30:00.000Z");
  });
});

describe("no-show timing for India bookings", () => {
  it("sets the no-show deadline one hour after the booked 4 PM IST slot", () => {
    const booking = {
      status: "Confirmed",
      date: "2026-11-25",
      time: "4:00 PM",
      urgent: false,
      visitedAt: "",
    } as unknown as BookingDoc;
    expect(noShowDeadline(booking)).toBe("2026-11-25T11:30:00.000Z"); // 5 PM IST
  });
});
