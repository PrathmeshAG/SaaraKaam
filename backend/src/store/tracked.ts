import type { Coll, Row, Store, Tx } from "./types.js";

/** Counts changes per collection, so cached admin lists are rebuilt only when something really changed. */
export class Versions {
  private v = new Map<string, number>();
  bump(c: Coll) {
    this.v.set(c, (this.v.get(c) ?? 0) + 1);
  }
  sum(cs: readonly Coll[]) {
    return cs.reduce((t, c) => t + (this.v.get(c) ?? 0), 0);
  }
}

// A change that only moves a person's "something new for you" counter does not change what staff see.
const quiet = (c: Coll, patch: Record<string, unknown>) => c === "users" && Object.keys(patch).every((k) => k === "rev");

/** Wraps a store and records every write. Reads and everything else pass straight through. */
export class TrackedStore implements Store {
  constructor(
    private readonly inner: Store,
    readonly versions: Versions,
  ) {}
  get reads() {
    return this.inner.reads;
  }
  get writes() {
    return this.inner.writes ?? 0;
  }
  get<T extends Row>(c: Coll, id: string) {
    return this.inner.get<T>(c, id);
  }
  query<T extends Row>(c: Coll, q: Parameters<Store["query"]>[1]) {
    return this.inner.query<T>(c, q);
  }
  async set<T extends Row>(c: Coll, doc: T) {
    await this.inner.set(c, doc);
    this.versions.bump(c);
  }
  async update(c: Coll, id: string, patch: Record<string, unknown>) {
    await this.inner.update(c, id, patch);
    if (!quiet(c, patch)) this.versions.bump(c);
  }
  async delete(c: Coll, id: string) {
    await this.inner.delete(c, id);
    this.versions.bump(c);
  }
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.inner.tx(async (tx) => {
      const wrapped: Tx = {
        get: (c, id) => tx.get(c, id),
        query: (c, q) => tx.query(c, q),
        set: (c, doc) => (this.versions.bump(c), tx.set(c, doc)),
        update: (c, id, patch) => (quiet(c, patch) || this.versions.bump(c), tx.update(c, id, patch)),
        delete: (c, id) => (this.versions.bump(c), tx.delete(c, id)),
      };
      return fn(wrapped);
    });
  }
}
