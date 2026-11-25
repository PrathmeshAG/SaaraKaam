import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { LiveDemoBanner } from "@/components/live-demo-banner";

describe("homepage countdown hydration", () => {
  it("renders a stable placeholder before client effects run", () => {
    const html = renderToString(<LiveDemoBanner />);
    expect(html).toContain("<strong>--</strong>");
    expect(html).not.toContain("remaining");
  });
});
