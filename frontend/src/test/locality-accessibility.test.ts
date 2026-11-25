import { describe, expect, it } from "vitest";
import { localityAccessibleName } from "@/components/sabkaam-shell";

describe("locality accessible name", () => {
  it("uses a meaningful fallback when no location is selected", () => {
    expect(localityAccessibleName("", "")).toBe("Choose your locality");
    expect(localityAccessibleName(undefined, undefined)).toBe("Choose your locality");
  });

  it("joins only non-empty locality and city values", () => {
    expect(localityAccessibleName("Pipri", "Wardha")).toBe("Change locality. Currently Pipri, Wardha");
    expect(localityAccessibleName("", "Wardha")).toBe("Change locality. Currently Wardha");
    expect(localityAccessibleName("Pipri", "")).toBe("Change locality. Currently Pipri");
  });
});
