import type { Coll, Query, Row, Store, Tx, Where } from "./types.js";

const clone = <T>(v: T): T => structuredClone(v);

function matches(doc: Record<string, unknown>, [field, op, value]: Where): boolean {
  const v = doc[field];
  switch (op) {
    case "==":
      return v === value;
    case "<":
      return (v as never) < (value as never);
    case "<=":
      return (v as never) <= (value as never);
    case ">":
      return (v as never) > (value as never);
    case ">=":
      return (v as never) >= (value as never);
    case "in":
      return Array.isArray(value) && value.includes(v);
    case "array-contains":
      return Array.isArray(v) && v.includes(value);
  }
}

export function runQuery<T extends Row>(docs: Iterable<T>, q: Query): T[] {
  let out = [...docs].filter((d) => (q.where ?? []).every((w) => matches(d as never, w)));
  if (q.orderBy) {
    const [field, dir] = q.orderBy;
    out.sort((a, b) => {
      const x = (a as Record<string, unknown>)[field] as never;
      const y = (b as Record<string, unknown>)[field] as never;
      return (x < y ? -1 : x > y ? 1 : 0) * (dir === "asc" ? 1 : -1);
    });
  }
  if (q.limit) out = out.slice(0, q.limit);
  return out;
}

export class MemoryStore implements Store {
  private data = new Map<Coll, Map<string, Row>>();
  private lock: Promise<unknown> = Promise.resolve();
  reads = 0;

  private col(c: Coll) {
    let m = this.data.get(c);
    if (!m) this.data.set(c, (m = new Map()));
    return m;
  }
  async get<T extends Row>(c: Coll, id: string) {
    const d = this.col(c).get(id);
    if (d) this.reads += 1;
    return d ? (clone(d) as T) : undefined;
  }
  async query<T extends Row>(c: Coll, q: Query) {
    const rows = runQuery([...this.col(c).values()] as T[], q);
    this.reads += Math.max(1, rows.length);
    return rows.map(clone);
  }
  set<T extends Row>(c: Coll, doc: T) {
    this.col(c).set(doc.id, clone(doc));
  }
  update(c: Coll, id: string, patch: Record<string, unknown>) {
    const cur = this.col(c).get(id);
    if (!cur) throw new Error(`No document ${c}/${id} to update`);
    this.col(c).set(id, { ...cur, ...clone(patch) });
  }
  delete(c: Coll, id: string) {
    this.col(c).delete(id);
  }
  /** One transaction at a time, so two people accepting the same booking cannot both win. */
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const run = async () => {
      const writes: (() => void)[] = [];
      // Firestore refuses a transaction that reads after it has written. Behave the same here, so the mistake shows up in
      // the tests instead of as a "something went wrong" after a customer has already paid.
      const noReadAfterWrite = () => {
        if (writes.length)
          throw new Error("Firestore transactions require all reads to be executed before all writes.");
      };
      const tx: Tx = {
        get: (c, id) => (noReadAfterWrite(), this.get(c, id)),
        query: (c, q) => (noReadAfterWrite(), this.query(c, q)),
        set: (c, doc) => void writes.push(() => this.set(c, doc)),
        update: (c, id, patch) => void writes.push(() => this.update(c, id, patch)),
        delete: (c, id) => void writes.push(() => this.delete(c, id)),
      };
      const result = await fn(tx);
      for (const w of writes) w();
      return result;
    };
    const next = this.lock.then(run, run);
    this.lock = next.catch(() => undefined);
    return next;
  }
}
