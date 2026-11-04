import { describe, expect, it } from "vitest";
import { recommendWorkers } from "@/lib/recommend";
import { seedWorkers } from "@/lib/workers";

describe("recommendations", () => {
  const ws = seedWorkers();
  const city = ws[0]!.city;
  it("puts a worker the person booked before first", () => {
    const target = ws.filter((w) => w.city === city && w.accepting).at(-1)!;
    const out = recommendWorkers(
      ws,
      { city, area: "", bookedWorkerIds: [target.id], bookedTrades: [target.trade] },
      20,
    );
    expect(out[0]!.trade).toBe(target.trade);
    expect(out.length).toBeGreaterThan(0);
  });
});
