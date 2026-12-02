import { describe, expect, it } from "vitest";
import { ACCEPT_WINDOW_MINS, replyPlan } from "../src/shared/schedule.js";

const worker = { workingDays: "Every day", hours: "9 AM – 7 PM", busyDates: [], busyUntil: "", availableToday: true, accepting: true } as never;
const now = new Date("2026-10-27T10:00:00+05:30");
const mins = (o: Parameters<typeof replyPlan>[2]) => Math.round((replyPlan(worker, now, o).deadline.getTime() - now.getTime()) / 60000);

describe("every booking request gets the same accept window, ten minutes at most", () => {
  it("does not depend on the worker's usual speed, urgent or planned, or the appointment time", () => {
    expect(ACCEPT_WINDOW_MINS).toBe(10);
    const soon = new Date(now.getTime() + 40 * 60000);
    expect(mins({ urgent: false, urgentMins: 10, plannedMins: 10, typicalMins: 1 })).toBe(10);
    expect(mins({ urgent: false, urgentMins: 10, plannedMins: 10, typicalMins: 90 })).toBe(10);
    expect(mins({ urgent: true, urgentMins: 10, plannedMins: 10, typicalMins: 90 })).toBe(10);
    expect(mins({ urgent: false, urgentMins: 10, plannedMins: 10, appointment: soon })).toBe(10);
  });
  it("never goes above ten, even if an old saved setting says 30; staff can only shorten it", () => {
    expect(mins({ urgent: false, urgentMins: 30, plannedMins: 30 })).toBe(10);
    expect(mins({ urgent: true, urgentMins: 30, plannedMins: 30 })).toBe(10);
    expect(mins({ urgent: true, urgentMins: 5, plannedMins: 30 })).toBe(5);
  });
});
