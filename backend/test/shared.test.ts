import { describe, expect, it } from "vitest";
import { appointmentDate } from "../src/shared/schedule.js";
import { expire, noShowDeadline, reportNotHome } from "../src/domain/engine.js";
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


describe("late worker arrival and customer-not-home reports", () => {
  const fixture = (patch: Partial<BookingDoc> = {}) => ({
    id: "booking-test",
    status: "Confirmed",
    date: "2026-11-25",
    time: "4:00 PM",
    urgent: false,
    visitedAt: "",
    leftAt: "2026-11-25T11:00:00.000Z",
    events: [],
    customerId: "customer",
    workerOwnerId: "worker",
    provider: "Test Worker",
    service: "Plumber",
    total: 59,
    advance: 20,
    creditUsed: 0,
    txn: "pay_test",
    method: "UPI",
    orderId: "order_test",
    ...patch,
  } as unknown as BookingDoc);

  it("allows the worker to report no customer at 5:10 PM IST for a 4 PM slot", () => {
    const outcome = reportNotHome(fixture(), "2026-11-25T11:40:00.000Z");
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.booking.status).toBe("Disputed");
      expect(outcome.effects.notices).toHaveLength(2);
    }
  });

  it("cancels a no-show at 5 PM IST for a 4 PM booking and creates a refund", () => {
    const outcome = expire(fixture({ leftAt: "" }), "2026-11-25T11:30:00.000Z");
    expect(outcome?.ok).toBe(true);
    if (outcome?.ok) {
      expect(outcome.booking.status).toBe("Cancelled");
      expect(outcome.booking.closedReason).toBe("no-show");
      expect(outcome.effects.refunds[0]?.amount).toBe(59);
      expect(outcome.effects.notices).toHaveLength(2);
    }
  });
});
