import { describe, expect, it } from "vitest";
import { urgentBlock, urgentPhase } from "@/lib/schedule";

// India time written with its offset, so the test gives the same answer on any machine.
const at = (time: string) => new Date(`2026-12-22T${time}:00+05:30`);
const worker = {
  trade: "plumber", jobsDone: 10, rating: 4, noShows: 0, accepting: true, acceptsUrgent: true, availableToday: true, verified: false, acceptsNight: false,
  workingDays: "Every day", hours: "8 AM – 8 PM", busyDates: [] as string[], busyUntil: undefined,
} as unknown as Parameters<typeof urgentBlock>[0];

describe("urgent booking hours", () => {
  it("splits the day in India time", () => {
    expect(["04:59", "05:00", "21:59", "22:00", "00:59", "01:00"].map((t) => urgentPhase(at(t))))
      .toEqual(["closed", "day", "day", "night", "night", "closed"]);
  });
  it("ignores a forgotten Free today switch outside working hours", () => {
    expect(urgentBlock(worker, at("12:00"))).toBeNull();
    expect(urgentBlock(worker, at("21:00"))).toBe("off-duty");
  });
  it("needs every trust check after 10 PM", () => {
    const night = { ...worker, verified: true, acceptsNight: true };
    const late = { ...night, hours: "8 AM – 1 AM" };
    expect(urgentBlock(late, at("22:30"))).toBeNull();
    for (const bad of [{ verified: false }, { acceptsNight: false }, { jobsDone: 9 }, { rating: 3.9 }, { noShows: 1 }, { trade: "painter" }])
      expect(urgentBlock({ ...late, ...bad } as typeof night, at("22:30"))).toBe("night");
  });
  it("sends night jobs only inside the worker's own working time, also past midnight", () => {
    const night = { ...worker, verified: true, acceptsNight: true };
    expect(urgentBlock(night, at("22:30"))).toBe("night"); // works 8 AM – 8 PM
    expect(urgentBlock({ ...night, hours: "6 PM – 1 AM" }, at("00:30"))).toBeNull();
    expect(urgentBlock({ ...night, hours: "6 PM – 11 PM" }, at("23:30"))).toBe("night");
  });
});
