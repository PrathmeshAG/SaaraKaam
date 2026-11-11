import { describe, expect, it } from "vitest";
import { PICK_ANOTHER_SECONDS, recentlyTaken } from "@/components/workers/pick-another";
import type { WorkRequest } from "@/lib/workers";

const req = (over: Partial<WorkRequest>) =>
  ({
    id: "r",
    status: "Expired",
    closedReason: "taken",
    updatedAt: new Date(1_000_000).toISOString(),
    area: "Dharampeth",
    time: "10 AM",
    ...over,
  }) as WorkRequest;

describe("the 'another worker was faster' card", () => {
  it("shows for 25 seconds after losing a request, then goes away", () => {
    const now = 1_000_000;
    expect(recentlyTaken([req({})], now + 5_000)?.id).toBe("r");
    expect(recentlyTaken([req({})], now + (PICK_ANOTHER_SECONDS - 1) * 1000)?.id).toBe("r");
    expect(recentlyTaken([req({})], now + PICK_ANOTHER_SECONDS * 1000 + 1)).toBeUndefined();
  });
  it("is only for requests lost to another worker, not ordinary expiries", () => {
    const now = 1_000_000 + 2_000;
    expect(recentlyTaken([req({ closedReason: undefined })], now)).toBeUndefined();
    expect(recentlyTaken([req({ status: "Cancelled" })], now)).toBeUndefined();
  });
  it("picks the most recent one when several were lost", () => {
    const older = req({ id: "old", updatedAt: new Date(1_000_000).toISOString() });
    const newer = req({ id: "new", updatedAt: new Date(1_010_000).toISOString() });
    expect(recentlyTaken([older, newer], 1_012_000)?.id).toBe("new");
  });
});
