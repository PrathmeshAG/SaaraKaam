import { describe, expect, it } from "vitest";
import { workerDobBounds, workerDobError } from "../components/pages/worker-setup";

describe("worker date of birth validation", () => {
  const today = new Date(2026, 9, 27);

  it("allows someone who turns exactly 18 today", () => {
    expect(workerDobError("2008-10-27", today)).toBe("");
    expect(workerDobBounds(today)).toEqual({ min: "1946-10-27", max: "2008-10-27" });
  });

  it("blocks someone one day short of 18", () => {
    expect(workerDobError("2008-10-28", today)).toBe("You must be 18 or older to register");
  });

  it("rejects future dates and dates older than 80 years", () => {
    expect(workerDobError("2026-10-28", today)).toBe("Enter a valid date of birth.");
    expect(workerDobError("1946-10-26", today)).toBe("Enter a valid date of birth.");
  });

  it("requires a date and rejects impossible calendar dates", () => {
    expect(workerDobError("", today)).toBe("Enter your date of birth.");
    expect(workerDobError("2001-02-29", today)).toBe("Enter a valid date of birth.");
  });
});
