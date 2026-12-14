import { describe, expect, it } from "vitest";
import { verhoeffValid } from "@/lib/govid";
describe("Aadhaar OCR checksum gate", () => {
  it("accepts a synthetic checksum-valid number (not a real person's Aadhaar)", () => { expect(verhoeffValid("236987654327")).toBe(true); });
  it("rejects a wrong checksum and non-12-digit input", () => { expect(verhoeffValid("236987654326")).toBe(false); expect(verhoeffValid("1234")).toBe(false); });
});
