import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { WorkingHoursPicker } from "@/components/workers/working-hours";
import { ANY_HOURS, HOURS_OPTIONS, formatHours, isValidHours, splitHours } from "@/lib/workers";
import { parseHours } from "@/lib/schedule";

function Harness({ start }: { start: string }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <WorkingHoursPicker value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  );
}
const value = () => screen.getByTestId("value").textContent;

describe("working hours text", () => {
  it("round-trips and is read by the schedule code", () => {
    expect(formatHours(9, 18)).toBe("9 AM – 6 PM");
    expect(formatHours(12, 21)).toBe("12 PM – 9 PM");
    expect(splitHours("7 AM – 9 PM")).toEqual({ from: 7, to: 21 });
    expect(parseHours(formatHours(7, 21))).toEqual({ start: 7, end: 21 });
    expect(splitHours(ANY_HOURS)).toBeNull();
  });

  it("accepts every old fixed choice and any same-day range, and refuses the rest", () => {
    for (const old of HOURS_OPTIONS) expect(isValidHours(old)).toBe(true);
    expect(isValidHours("6 AM – 11 PM")).toBe(true);
    expect(isValidHours("9 PM – 6 AM")).toBe(false);
    expect(isValidHours("9 AM – 9 AM")).toBe(false);
    expect(isValidHours("2 AM – 6 AM")).toBe(false);
    expect(isValidHours("whenever")).toBe(false);
  });
});

describe("working hours picker", () => {
  it("shows the saved hours and lets the worker pick any From and To", () => {
    render(<Harness start="9 AM – 6 PM" />);
    expect((screen.getByLabelText("Working hours from") as HTMLSelectElement).value).toBe("9");
    expect((screen.getByLabelText("Working hours to") as HTMLSelectElement).value).toBe("18");
    fireEvent.change(screen.getByLabelText("Working hours from"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Working hours to"), { target: { value: "21" } });
    expect(value()).toBe("7 AM – 9 PM");
  });

  it("only offers a To time after the From time, and moves To when From passes it", () => {
    render(<Harness start="9 AM – 6 PM" />);
    const toValues = () =>
      Array.from((screen.getByLabelText("Working hours to") as HTMLSelectElement).options).map((o) => Number(o.value));
    expect(Math.min(...toValues())).toBe(10);
    fireEvent.change(screen.getByLabelText("Working hours from"), { target: { value: "20" } });
    expect(value()).toBe("8 PM – 9 PM");
    expect(isValidHours(value() ?? "")).toBe(true);
  });

  it("switches to any time and back to a normal range", () => {
    render(<Harness start="10 AM – 9 PM" />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(value()).toBe(ANY_HOURS);
    expect((screen.getByLabelText("Working hours from") as HTMLSelectElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(isValidHours(value() ?? "")).toBe(true);
  });
});
