import { describe, expect, it } from "vitest";
import { expectedPayProblem } from "../src/shared/contact.js";

describe("expected pay limit", () => {
  it("accepts ordinary pay written the way people write it", () => {
    for (const ok of ["", "₹12,000 / month", "10000-15000", "12k", "As per company norms", "₹ 99,99,999", "800 per day"])
      expect(expectedPayProblem(ok), ok).toBeNull();
  });
  it("refuses absurd numbers and a mobile number typed into the box", () => {
    for (const bad of ["3000000000000000000000000000000", "₹1,00,00,000", "98765 43210", "99999999"])
      expect(expectedPayProblem(bad), bad).not.toBeNull();
  });
});
