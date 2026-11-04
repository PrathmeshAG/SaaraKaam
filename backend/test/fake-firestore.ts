import { appendFileSync } from "node:fs";
import type { FsCollection, FsLike, FsQuery, FsQuerySnap, FsRef, FsSnap, FsTransaction } from "../src/store/firestore.js";
import { runQuery } from "../src/store/memory.js";

/** An in-memory stand-in for Firestore that behaves like it for the calls SaaraKaam makes. */
export class FakeFirestore implements FsLike {
  docs = new Map<string, Map<string, Record<string, unknown>>>();
  rawReads = 0;
  private lock: Promise<unknown> = Promise.resolve();

  private table(name: string) {
    let t = this.docs.get(name);
    if (!t) this.docs.set(name, (t = new Map()));
    return t;
  }
  private ref(name: string, id: string): FsRef {
    const t = () => this.table(name);
    return {
      get: async (): Promise<FsSnap> => {
        const d = t().get(id);
        if (d) this.rawReads += 1;
        return { exists: Boolean(d), data: () => (d ? structuredClone(d) : undefined) };
      },
      set: async (data) => void t().set(id, structuredClone(data)),
      update: async (data) => {
        const cur = t().get(id);
        if (!cur) throw new Error("NOT_FOUND: no document to update");
        t().set(id, { ...cur, ...structuredClone(data) });
      },
      delete: async () => void t().delete(id),
    };
  }
  private query(name: string, where: unknown[][], order?: [string, "asc" | "desc"], max?: number): FsQuery {
    const self = this;
    const q: FsQuery & { __q: unknown } = {
      __q: { name, where, order, max },
      where: (f, op, v) => self.query(name, [...where, [f, op, v]], order, max),
      orderBy: (f, d = "asc") => self.query(name, where, [f, d], max),
      limit: (n) => self.query(name, where, order, n),
      get: async (): Promise<FsQuerySnap> => {
        if (process.env["INDEX_LOG"]) appendFileSync(process.env["INDEX_LOG"], `${JSON.stringify({ name, where: (where as unknown[][]).map((w) => [w[0], w[1]]), order })}\n`);
        const rows = runQuery([...self.table(name).values()] as { id: string }[], {
          where: where as never,
          ...(order ? { orderBy: order } : {}),
          ...(max ? { limit: max } : {}),
        });
        self.rawReads += Math.max(1, rows.length);
        return { docs: rows.map((r) => ({ data: () => structuredClone(r) as Record<string, unknown> })) };
      },
    };
    return q;
  }
  collection(name: string): FsCollection {
    const base = this.query(name, []);
    return Object.assign(base, { doc: (id: string) => this.ref(name, id) });
  }
  runTransaction<T>(fn: (t: FsTransaction) => Promise<T>): Promise<T> {
    const run = async () => {
      const writes: (() => Promise<unknown>)[] = [];
      const t = {
        get: (target: FsRef | FsQuery) => (target as { get(): Promise<unknown> }).get(),
        set: (ref: FsRef, data: Record<string, unknown>) => void writes.push(() => ref.set(data)),
        update: (ref: FsRef, data: Record<string, unknown>) => void writes.push(() => ref.update(data)),
        delete: (ref: FsRef) => void writes.push(() => ref.delete()),
      } as unknown as FsTransaction;
      const out = await fn(t);
      for (const w of writes) await w();
      return out;
    };
    const next = this.lock.then(run, run);
    this.lock = next.catch(() => undefined);
    return next;
  }
}
