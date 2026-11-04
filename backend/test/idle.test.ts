import { expect, it } from "vitest";
import { setup } from "./helpers.js";
it("an idle server stays well inside the free daily quota", async () => {
  const s = await setup("firestore");
  const before = s.store.reads;
  for (let i = 0; i < 60; i++) await s.core.sweep();
  const perHour = s.store.reads - before;
  console.log("idle sweep reads per hour:", perHour, "= per day", perHour * 24);
  expect(perHour * 24).toBeLessThan(4400);
});
