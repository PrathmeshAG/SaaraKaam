import { describe, expect, it } from "vitest";
import { idExample, idHint, idProblem, normalizeId } from "../lib/govid";
import { createAadhaarMaskDraft } from "../lib/id-photo";
describe("Aadhaar last-four-only rules", () => {
  it("accepts exactly four digits and rejects a full number or letters", () => {
    expect(idProblem("Aadhaar", "1234")).toBeNull();
    expect(idProblem("Aadhaar", "123456789012")).toMatch(/last 4 Aadhaar digits/);
    expect(idProblem("Aadhaar", "12A4")).toMatch(/last 4 Aadhaar digits/);
    expect(idProblem("Aadhaar", "")).toMatch(/Enter your Aadhaar/);
  });
  it("shows last-four-only copy and a four-digit example", () => {
    expect(idExample("Aadhaar")).toBe("1234");
    expect(idHint("Aadhaar")).toBe("last 4 digits only");
    expect(normalizeId("12-34")).toBe("1234");
  });
  it("exposes the automatic local Aadhaar masking pipeline", () => {
    expect(createAadhaarMaskDraft).toBeTypeOf("function");
  });
});
