import { describe, expect, it } from "vitest";
import { getLanguageLabel, GTRANSLATE_LANGUAGES, isGTranslateAllowed, LANGUAGE_NAMES } from "./gtranslate";

describe("isGTranslateAllowed", () => {
  it("enables GTranslate on production and preview hosts only for the exact string true", () => {
    expect(isGTranslateAllowed("true")).toBe(true);
    expect(isGTranslateAllowed("1")).toBe(false);
    expect(isGTranslateAllowed("TRUE")).toBe(false);
    expect(isGTranslateAllowed(undefined)).toBe(false);
  });
});

describe("getLanguageLabel", () => {
  it("returns a native label for every configured language", () => {
    expect(getLanguageLabel("en")).toBe("English");
    expect(GTRANSLATE_LANGUAGES.every(({ code }) => Boolean(LANGUAGE_NAMES[code]))).toBe(true);
  });

  it("uses the uppercase code as a safe fallback for unknown languages", () => {
    expect(getLanguageLabel("zz")).toBe("ZZ");
    expect(getLanguageLabel("zh-CN")).toBe("ZH-CN");
  });
});
