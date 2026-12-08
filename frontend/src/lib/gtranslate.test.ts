import { describe, expect, it } from "vitest";
import { isGTranslateAllowed } from "./gtranslate";

describe("isGTranslateAllowed", () => {
  it("enables GTranslate on production and preview hosts only for the exact string true", () => {
    expect(isGTranslateAllowed("true")).toBe(true);
    expect(isGTranslateAllowed("1")).toBe(false);
    expect(isGTranslateAllowed("TRUE")).toBe(false);
    expect(isGTranslateAllowed(undefined)).toBe(false);
  });
});
