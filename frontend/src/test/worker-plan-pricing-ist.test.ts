import { describe, expect, it } from "vitest";
import { formatWorkerPlanOfferEnd, isoToIstDateTimeInput, istDateTimeInputToIso } from "@/lib/worker-plan-pricing";

describe("worker plan offer IST dates", () => {
  it("converts an IST wall-clock value to the matching UTC instant", () => {
    expect(istDateTimeInputToIso("2026-12-04T12:00")).toBe("2026-12-04T06:30:00.000Z");
  });

  it("round-trips stored UTC timestamps into IST datetime-local values", () => {
    expect(isoToIstDateTimeInput("2026-12-04T06:30:00.000Z")).toBe("2026-12-04T12:00");
  });

  it("displays the offer expiry with an explicit IST timezone", () => {
    expect(formatWorkerPlanOfferEnd("2026-12-04T06:30:00.000Z")).toMatch(/4 Dec 2026.*12:00.*IST/i);
  });
});
