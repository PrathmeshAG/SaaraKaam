import { describe, expect, it } from "vitest";
import { TtlCache } from "../src/store/cache.js";
import { FirestoreStore } from "../src/store/firestore.js";
import { MemoryStore } from "../src/store/memory.js";
import type { Store } from "../src/store/types.js";
import { FakeFirestore } from "./fake-firestore.js";

type Item = { id: string; owner: string; n: number; tags: string[] };
const makers: [string, () => Store][] = [
  ["memory store", () => new MemoryStore()],
  ["firestore store (fake)", () => new FirestoreStore(new FakeFirestore())],
];

describe.each(makers)("%s", (_name, make) => {
  it("sets, gets, updates and deletes", async () => {
    const s = make();
    await s.set<Item>("workers", { id: "a", owner: "o1", n: 1, tags: ["x"] });
    expect((await s.get<Item>("workers", "a"))?.n).toBe(1);
    await s.update("workers", "a", { n: 2 });
    expect((await s.get<Item>("workers", "a"))?.n).toBe(2);
    await s.delete("workers", "a");
    expect(await s.get("workers", "a")).toBeUndefined();
  });
  it("queries with where, order and limit", async () => {
    const s = make();
    for (const [id, owner, n] of [["a", "o1", 3], ["b", "o1", 1], ["c", "o2", 2], ["d", "o1", 5]] as const)
      await s.set<Item>("bookings", { id, owner, n, tags: n > 2 ? ["big"] : [] });
    const mine = await s.query<Item>("bookings", { where: [["owner", "==", "o1"], ["n", ">", 1]], orderBy: ["n", "desc"], limit: 1 });
    expect(mine.map((r) => r.id)).toEqual(["d"]);
    expect((await s.query<Item>("bookings", { where: [["id", "in", ["a", "c"]]] })).length).toBe(2);
    expect((await s.query<Item>("bookings", { where: [["tags", "array-contains", "big"]] })).length).toBe(2);
  });
  it("transactions apply all writes together and serialise racers", async () => {
    const s = make();
    await s.set<Item>("bookings", { id: "b", owner: "", n: 0, tags: [] });
    const claim = (who: string) =>
      s.tx(async (tx) => {
        const cur = await tx.get<Item>("bookings", "b");
        if (cur?.owner) return false;
        tx.update("bookings", "b", { owner: who, n: 1 });
        return true;
      });
    const results = await Promise.all([claim("x"), claim("y"), claim("z")]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await s.get<Item>("bookings", "b"))?.n).toBe(1);
  });
  it("a failed transaction writes nothing", async () => {
    const s = make();
    await s.set<Item>("users", { id: "u", owner: "", n: 0, tags: [] });
    await expect(
      s.tx(async (tx) => {
        tx.update("users", "u", { n: 9 });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect((await s.get<Item>("users", "u"))?.n).toBe(0);
  });
});

describe("cache", () => {
  it("loads once for many callers and expires", async () => {
    let t = 0;
    const c = new TtlCache<number>(1000, 10, () => t);
    let loads = 0;
    const load = async () => (loads += 1);
    const [a, b] = await Promise.all([c.get("k", load), c.get("k", load)]);
    expect([a, b, loads]).toEqual([1, 1, 1]);
    expect(await c.get("k", load)).toBe(1);
    t = 1500;
    expect(await c.get("k", load)).toBe(2);
  });
  it("does not keep more than its limit", async () => {
    const c = new TtlCache<number>(1000, 2);
    c.put("a", 1);
    c.put("b", 2);
    c.put("c", 3);
    expect(c.peek("a")).toBeUndefined();
    expect(c.peek("c")).toBe(3);
  });
});

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as pathJoin } from "node:path";
import { exportAll, importAll } from "../src/backup.js";

describe("backup and restore", () => {
  it("saves every collection to files and puts it back into an empty database", async () => {
    const a = new FakeFirestore();
    await a.collection("users").doc("u1").set({ id: "u1", name: "Asha" });
    await a.collection("users").doc("u2").set({ id: "u2", name: "Ravi" });
    await a.collection("audit").doc("a1").set({ id: "a1", action: "x" });
    const dir = mkdtempSync(pathJoin(tmpdir(), "sab-backup-"));
    const saved = await exportAll(a as never, dir);
    expect(saved["users"]).toBe(2);
    const b = new FakeFirestore();
    const back = await importAll(b as never, dir);
    expect(back["users"]).toBe(2);
    expect((await b.collection("users").doc("u2").get()).data()).toEqual({ id: "u2", name: "Ravi" });
    expect((await b.collection("audit").doc("a1").get()).exists).toBe(true);
  });
});
