import { describe, expect, it } from "vitest";
import { BOOKING_DAYS, timeProblem, to12h, to24h } from "../src/shared/schedule.js";
import { setup } from "./helpers.js";

const profile = {
  name: "Test Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
  experienceYears: 5, languages: ["Hindi"], skills: ["Leak repair"], price: 300, dayRate: 0, responseMins: 10, accepting: true,
  availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
};
const hours = { hours: "9 AM – 7 PM" };
const noon = new Date("2026-10-27T12:00:00");

describe("a booking time is any minute inside the worker's hours", () => {
  it("converts between a time picker's 24-hour value and the 12-hour text we store", () => {
    expect(to12h("15:25")).toBe("3:25 PM");
    expect(to12h("00:05")).toBe("12:05 AM");
    expect(to12h("12:00")).toBe("12:00 PM");
    expect(to24h("3:25 PM")).toBe("15:25");
    expect(to24h("12:05 AM")).toBe("00:05");
    expect(to24h("ASAP")).toBe("");
  });
  it("accepts odd minutes inside the hours and refuses times outside them or too soon", () => {
    const tomorrow = "2026-10-28";
    expect(timeProblem(hours, tomorrow, "3:25 PM", noon)).toBeNull();
    expect(timeProblem(hours, tomorrow, "9:00 AM", noon)).toBeNull();
    expect(timeProblem(hours, tomorrow, "6:30 PM", noon)).toBeNull();
    expect(timeProblem(hours, tomorrow, "8:45 AM", noon)).toMatch(/between/);
    expect(timeProblem(hours, tomorrow, "7:00 PM", noon)).toMatch(/between/);
    expect(timeProblem(hours, tomorrow, "nonsense", noon)).toMatch(/Pick a time/);
    // today: at least an hour ahead
    expect(timeProblem(hours, "2026-10-27", "12:30 PM", noon)).toMatch(/1 hour/);
    expect(timeProblem(hours, "2026-10-27", "1:05 PM", noon)).toBeNull();
  });
});

describe("booking over the API", () => {
  it("takes any minute in the hours, and only the next 15 days", async () => {
    const s = await setup("memory");
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const worker = await s.login("9000000001");
    const customer = await s.login("9000000002");
    const wid = (await s.call("PUT", "/me/worker", worker.token, profile)).body["worker"].id as string;
    const day = (n: number) => new Date(s.clock.t + n * 86_400_000).toISOString().slice(0, 10);
    const book = (date: string, time: string) =>
      s.call("POST", "/bookings", customer.token, {
        workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882,
        date, time, estimate: 300, kind: "fixed", problem: "Tap leaking",
      });
    expect(BOOKING_DAYS).toBe(15);
    const odd = await book(day(1), "3:25 PM");
    expect(odd.status).toBe(200);
    expect(odd.body["bookings"][0].time).toBe("3:25 PM");
    const early = await book(day(2), "7:45 AM");
    expect(early.status).toBe(400);
    expect(JSON.stringify(early.body)).toMatch(/between/);
    expect((await book(day(14), "10:10 AM")).status).toBe(200); // the 15th day
    const far = await book(day(15), "10:10 AM");
    expect(far.status).toBe(400);
    expect(JSON.stringify(far.body)).toMatch(/15 days/);
  });
});
