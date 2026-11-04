import { describe, expect, it } from "vitest";
// @ts-expect-error plain script
import { inSync } from "../scripts/sync-shared.mjs";

describe("shared rules", () => {
  it("match the frontend copies exactly", () => {
    expect(inSync()).toBe(true);
  });
});
