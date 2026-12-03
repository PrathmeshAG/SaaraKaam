import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BOOKING_STEPS, BookingStepper, compactStage } from "@/components/booking-stepper";

describe("booking progress", () => {
  it("is five short steps, not a long list", () => {
    expect(BOOKING_STEPS).toHaveLength(5);
  });

  it("maps the detailed stage onto the five steps (plain job: work is stage 4)", () => {
    // 0 sent, 1 waiting for the worker, 2 waiting for payment, 3 visit, 4 work, 5 confirm, 6 rate, 7 rated
    const at = (stage: number, completed = false, rated = false) => compactStage(stage, 4, completed, rated);
    expect([0, 1, 2].map((s) => at(s))).toEqual([0, 1, 2]);
    expect([3, 4].map((s) => at(s))).toEqual([3, 3]); // visit and work are one step
    expect(at(5)).toBe(4); // work done, waiting for the customer
    expect(at(6, true, false)).toBe(4); // confirmed, not rated yet
    expect(at(7, true, true)).toBe(5); // all done
  });

  it("visit-first jobs (the extra Price stage) still land in the same step", () => {
    expect([3, 4, 5].map((s) => compactStage(s, 5, false, false))).toEqual([3, 3, 3]);
    expect(compactStage(6, 5, false, false)).toBe(4);
  });

  it("marks finished steps and the current one for screen readers", () => {
    render(<BookingStepper stage={2} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items.filter((li) => li.classList.contains("is-done"))).toHaveLength(2);
    expect(items[2]?.getAttribute("aria-current")).toBe("step");
    expect(items[3]?.classList.contains("is-done")).toBe(false);
  });

  it("shows every step done when the booking is rated", () => {
    render(<BookingStepper stage={5} />);
    expect(screen.getAllByRole("listitem").every((li) => li.classList.contains("is-done"))).toBe(true);
  });
});
