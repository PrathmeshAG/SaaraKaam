import { describe, expect, it } from "vitest";
import { PRODUCTION_CORS_ORIGINS, resolveCorsOrigins } from "../src/config.js";

describe("production CORS origins", () => {
  it("always allows both SaaraKaam production hostnames alongside configured origins", () => {
    const origins = resolveCorsOrigins("https://preview.example.com,https://saarakaam.in");
    for (const origin of PRODUCTION_CORS_ORIGINS) expect(origins).toContain(origin);
    expect(origins).toContain("https://preview.example.com");
    expect(origins.filter((origin) => origin === "https://saarakaam.in")).toHaveLength(1);
  });
});
