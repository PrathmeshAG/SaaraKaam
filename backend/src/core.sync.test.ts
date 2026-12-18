import { describe, expect, it } from "vitest";
import { config } from "./config.js";
import { Core } from "./core.js";
import type { UserDoc, WorkerDoc } from "./domain/docs.js";
import { MemoryStore } from "./store/memory.js";
import { seedWorkers } from "./shared/workers.js";

describe("worker starting prices in /sync", () => {
  it("returns saved jobPrices when /sync is served by an instance with an older user cache", async () => {
    const previousServerless = config.serverless;
    config.serverless = true;
    try {
        const raw = new MemoryStore();
      const userId = "user-starting-prices";
      const user = {
        id: userId,
        email: "worker@example.test",
        authUid: "auth-worker",
        phone: "",
        name: "Test Worker",
        city: "Nagpur",
        locality: "",
        status: "Active",
        workerId: "worker-starting-prices",
        referralCode: "SABTEST01",
        referralCredit: 0,
        referralApplied: "",
        referralRewarded: false,
        invited: [],
        verified: true,
        roleLabel: "",
        note: "",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        rev: 1,
      } satisfies UserDoc;
      const seed = seedWorkers()[0]!;
      const worker = {
        ...seed,
        id: user.workerId,
        ownerId: userId,
        jobPrices: { plumbing: 100 },
        updatedAt: "2026-01-01T00:00:00.000Z",
      } satisfies WorkerDoc;

      await raw.set("users", user);
      await raw.set("workers", worker);

      // Each serverless instance owns its own user and snapshot caches.
      const syncInstance = new Core(raw, undefined, []);
      const writeInstance = new Core(raw, undefined, []);

      const oldSnapshot = await syncInstance.syncFor(userId, 0);
      expect(oldSnapshot.changed).toBe(true);
      if (!oldSnapshot.changed) throw new Error("Expected initial snapshot");

      await writeInstance.saveWorker(userId, { jobPrices: { plumbing: 750 } });

      // This must bypass syncInstance's cached user revision and old snapshot key.
      const refreshed = await syncInstance.syncFor(userId, 0);
      expect(refreshed.changed).toBe(true);
      if (!refreshed.changed) throw new Error("Expected refreshed snapshot");
      expect(refreshed.worker?.jobPrices).toEqual({ plumbing: 750 });
    } finally {
      config.serverless = previousServerless;
    }
  });
});
