import { describe, expect, it } from "vitest";
import { isWorkerId, resolveWorkerProfileUrl, slugifySeoPart, workerIdCandidates, workerProfileParam, workerProfilePath, workerProfileRedirectHref } from "@/lib/worker-seo";
const worker = { id: "w_Bzi7sOsaUcNd-abc_xyz", name: "Gopal", trade: "plumber", city: "Nagpur" };

describe("worker SEO URL helpers", () => {
  it("normalizes spaces, punctuation and repeated hyphens", () => {
    expect(slugifySeoPart("  Gopal !!  Bobade  ")).toBe("gopal-bobade");
    expect(slugifySeoPart("AC & Appliance---Repair")).toBe("ac-appliance-repair");
  });
  it("transliterates Hindi and Marathi Devanagari names", () => {
    expect(slugifySeoPart("गोपाल")).toBe("gopal");
    expect(slugifySeoPart("प्राथमेश")).toBe("prathamesh");
  });
  it("uses fallbacks for missing values", () => {
    expect(slugifySeoPart("", "worker")).toBe("worker");
    expect(slugifySeoPart(undefined, "city")).toBe("city");
  });
  it("builds canonical URLs and preserves ID hyphens and underscores", () => {
    expect(workerProfileParam(worker)).toBe("gopal-plumber-nagpur-w_Bzi7sOsaUcNd-abc_xyz");
    expect(workerProfilePath(worker)).toBe("/workers/gopal-plumber-nagpur-w_Bzi7sOsaUcNd-abc_xyz");
  });
  it("permanently redirects the legacy ID URL to the canonical URL", () => {
    expect(resolveWorkerProfileUrl(worker.id, worker)).toMatchObject({ redirect: true, canonicalPath: workerProfilePath(worker) });
  });
  it("redirects an outdated or incorrect slug to the current canonical URL", () => {
    expect(resolveWorkerProfileUrl("old-name-electrician-pune-w_Bzi7sOsaUcNd-abc_xyz", worker)?.redirect).toBe(true);
  });
  it("keeps booking intent query parameters when a legacy profile URL redirects", () => {
    const canonical = workerProfilePath(worker);
    expect(workerProfileRedirectHref(canonical, { again: "booking-123", urgent: true }))
      .toBe(`${canonical}?again=booking-123&urgent=true`);
  });
  it("does not redirect the correct canonical URL", () => {
    expect(resolveWorkerProfileUrl(workerProfileParam(worker), worker)?.redirect).toBe(false);
  });
  it("extracts IDs containing marker-like substrings without truncating them", () => {
    expect(workerIdCandidates("gopal-plumber-nagpur-w_abc-w_def")).toEqual(["w_abc-w_def", "w_def"]);
  });
  it("returns not-found for invalid IDs and mismatched IDs", () => {
    expect(isWorkerId("not-a-worker-id")).toBe(false);
    expect(workerIdCandidates("gopal-plumber-nagpur-invalid")).toEqual([]);
    expect(isWorkerId("w_")).toBe(false);
    expect(resolveWorkerProfileUrl("gopal-plumber-nagpur-w_other", worker)).toBeNull();
  });
});
