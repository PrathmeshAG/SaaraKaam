import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { BookingProcessing } from "@/components/processing";

describe("BookingProcessing", () => {
  it("shows the processing message and all three steps without exposing the worker name", () => {
    const html = renderToString(<BookingProcessing worker="Anil" />);
    expect(html).toContain("Booking is processing");
    expect(html).not.toContain("Anil");
    expect(html).toContain("Sending your request");
    expect(html).toContain("Getting your booking ready");
  });
});
