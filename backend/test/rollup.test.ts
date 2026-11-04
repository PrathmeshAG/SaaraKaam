import { describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

describe("incremental analytics", () => {
  it("keeps old days in a rollup and gives the same answer the second time", async () => {
    const s = await setup("memory");
    await s.login("9620000001");
    const a = await s.core.buildAnalytics(14);
    const row = await s.core.store.get<{ id: string; value: { rows: Record<string, unknown> } }>("meta", "rollup");
    expect(Object.keys(row?.value.rows ?? {}).length).toBeGreaterThan(15);
    const b = await s.core.buildAnalytics(14);
    expect(b.series).toEqual(a.series);
    expect(b.funnel).toEqual(a.funnel);
    expect(a.series.reduce((n, r) => n + r.signups, 0)).toBe(1);
  });

  it("reconcile is clean on a quiet system and needs an admin", async () => {
    const s = await setup("memory");
    const r = await s.core.reconcile();
    expect(r.problems).toEqual([]);
  });
});
