import { describe, expect, it } from "vitest";
import { getWorkerVerificationCardState } from "./verification-status";

describe("getWorkerVerificationCardState", () => {
  it("shows a checking state until the first server sync", () => {
    expect(getWorkerVerificationCardState({ verified: false, verification: null, serverLive: false })).toBe("checking");
  });

  it("shows Verify now when there is no record, regardless of a stale worker flag", () => {
    expect(getWorkerVerificationCardState({ verified: false, verification: null, serverLive: true })).toBe("verify");
    expect(getWorkerVerificationCardState({ verified: true, verification: null, serverLive: true })).toBe("verify");
  });

  it("shows the rejected state so the reason and retry action can render", () => {
    expect(getWorkerVerificationCardState({ verified: false, verification: { status: "Rejected", note: "Name mismatch" }, serverLive: true })).toBe("rejected");
  });

  it("shows Under review for Submitted", () => {
    expect(getWorkerVerificationCardState({ verified: false, verification: { status: "Submitted" }, serverLive: true })).toBe("submitted");
  });

  it("shows Verified only when the worker flag is true", () => {
    expect(getWorkerVerificationCardState({ verified: true, verification: { status: "Approved" }, serverLive: true })).toBe("verified");
  });

  it("shows the support message for Approved when the worker flag is false", () => {
    expect(getWorkerVerificationCardState({ verified: false, verification: { status: "Approved" }, serverLive: true })).toBe("approved-unverified");
  });
});
