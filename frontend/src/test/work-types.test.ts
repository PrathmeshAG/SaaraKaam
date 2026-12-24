import { describe, expect, it } from "vitest";
import { sizesOf, TRADES, upgradeWorkTypes, WORK_TYPES, workerSizes, workScore } from "@/lib/workers";

describe("work types", () => {
  it("has one list per card for every trade, with no repeats", () => {
    for (const t of TRADES) {
      expect(WORK_TYPES[t.key]).toHaveLength(sizesOf(t.key).length);
      const names = WORK_TYPES[t.key]!.flat();
      expect(new Set(names).size).toBe(names.length);
      for (const name of names) expect(name.length).toBeLessThanOrEqual(40);
    }
  });
  it("turns every old choice into listed work", () => {
    for (const t of TRADES)
      for (const name of upgradeWorkTypes(t.key, t.problems)) expect(WORK_TYPES[t.key]!.flat()).toContain(name);
  });
  it("shows a customer only the ticked work", () => {
    const cards = workerSizes("plumber", { skills: ["Tap repair", "Flush tank repair"] });
    expect(cards.map((c) => [c.label, c.hint])).toEqual([["Small fix", "Tap repair"], ["Fitting", "Flush tank repair"]]);
  });
  it("places typed work on the chosen card and keeps all cards for an old unknown profile", () => {
    expect(workerSizes("plumber", { skills: ["Borewell"], workLevels: { Borewell: 2 } }).map((c) => c.label)).toEqual(["Pipe or drain work"]);
    expect(workerSizes("plumber", { skills: ["Leak expert"] })).toHaveLength(4);
  });
  it("scores a search against ticked work", () => {
    expect(workScore({ trade: "plumber", skills: ["Geyser fitting"] }, "geyser")).toBe(1);
    expect(workScore({ trade: "plumber", skills: ["Tap repair"] }, "geyser")).toBe(0);
  });
});