import { describe, expect, it } from "vitest";
import { isGTranslateAllowed } from "./gtranslate";

describe("isGTranslateAllowed", () => {
  it("requires the exact string true", () => {
    expect(isGTranslateAllowed("true", "preview.saarakaam.workers.dev")).toBe(true);
    expect(isGTranslateAllowed("1", "preview.saarakaam.workers.dev")).toBe(false);
    expect(isGTranslateAllowed("TRUE", "preview.saarakaam.workers.dev")).toBe(false);
    expect(isGTranslateAllowed(undefined, "preview.saarakaam.workers.dev")).toBe(false);
  });

  it.each(["saarakaam.in", "www.saarakaam.in", "SAARAKAAM.IN", "WWW.SAARAKAAM.IN"])(
    "always disables GTranslate on production hostname %s",
    (hostname) => {
      expect(isGTranslateAllowed("true", hostname)).toBe(false);
    },
  );

  it("allows enabled GTranslate on non-production hostnames", () => {
    expect(isGTranslateAllowed("true", "gtranslate-prod-guard.saarakaam.workers.dev")).toBe(true);
  });
});
