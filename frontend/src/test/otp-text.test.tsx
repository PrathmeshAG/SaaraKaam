import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AlertText, findCode } from "@/components/otp-text";

describe("a visit code inside an alert", () => {
  it("is found next to the word code and nowhere else", () => {
    expect(findCode("Show the visit code 4821 to Ravi when they arrive.")).toBe("4821");
    expect(findCode("Keep the visit code 0937 ready.")).toBe("0937");
    expect(findCode("Visit code: 1203")).toBe("1203");
    expect(findCode("Your 4-digit visit code is ready")).toBeNull();
    expect(findCode("Paid ₹1234 for Plumber")).toBeNull();
  });

  it("is shown in four boxes, one digit each", () => {
    const { container } = render(
      <AlertText text="Show the visit code 4821 to Ravi when they arrive." />,
    );
    const boxes = [...container.querySelectorAll(".otp-alert b")].map((b) => b.textContent);
    expect(boxes).toEqual(["4", "8", "2", "1"]);
    expect(container.textContent).toContain("Show the visit code");
  });

  it("leaves an ordinary alert as plain text", () => {
    const { container } = render(<AlertText text="Your booking was accepted." />);
    expect(container.querySelector(".otp-alert")).toBeNull();
    expect(container.textContent).toBe("Your booking was accepted.");
  });
});
