import { describe, expect, it } from "vitest";
import { normalizeWorkerTab, WORKER_TABS } from "@/components/pages/worker-dashboard";

describe("worker dashboard tab compatibility", () => {
  it("exposes the eight canonical dashboard tabs", () => {
    expect(WORKER_TABS).toEqual(["home", "jobs", "time", "pro", "settings", "rules", "profile", "earnings"]);
  });

  it.each([
    ["requests", "home"],
    ["completed", "jobs"],
    ["alerts", "settings"],
    ["rules", "rules"],
  ])("maps legacy tab %s to %s", (legacy, current) => {
    expect(normalizeWorkerTab(legacy)).toBe(current);
  });

  it.each(WORKER_TABS)("keeps canonical tab %s unchanged", (tab) => {
    expect(normalizeWorkerTab(tab)).toBe(tab);
  });

  it("rejects unknown or non-string tabs", () => {
    expect(normalizeWorkerTab("unknown")).toBeUndefined();
    expect(normalizeWorkerTab(undefined)).toBeUndefined();
    expect(normalizeWorkerTab(42)).toBeUndefined();
  });
});
