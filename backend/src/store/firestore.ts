import { COLLS, type Coll, type Query, type Row, type Store, type Tx, type Where } from "./types.js";

// The small part of the Firestore Admin SDK that SaaraKaam uses. The real SDK fits this shape,
// and so does the fake one in test/fake-firestore.ts.
export interface FsSnap {
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}
export interface FsQuerySnap {
  docs: { data(): Record<string, unknown> }[];
}
export interface FsQuery {
  where(field: string, op: string, value: unknown): FsQuery;
  orderBy(field: string, dir?: "asc" | "desc"): FsQuery;
  limit(n: number): FsQuery;
  get(): Promise<FsQuerySnap>;
}
export interface FsRef {
  get(): Promise<FsSnap>;
  set(data: Record<string, unknown>): Promise<unknown>;
  update(data: Record<string, unknown>): Promise<unknown>;
  delete(): Promise<unknown>;
}
export interface FsCollection extends FsQuery {
  doc(id: string): FsRef;
}
export interface FsTransaction {
  get(ref: FsRef): Promise<FsSnap>;
  get(query: FsQuery): Promise<FsQuerySnap>;
  set(ref: FsRef, data: Record<string, unknown>): unknown;
  update(ref: FsRef, data: Record<string, unknown>): unknown;
  delete(ref: FsRef): unknown;
}
export interface FsLike {
  collection(name: string): FsCollection;
  runTransaction<T>(fn: (t: FsTransaction) => Promise<T>): Promise<T>;
}

const NAMES: Record<Coll, string> = Object.fromEntries(COLLS.map((c) => [c, c])) as Record<Coll, string>;

function build(fs: FsLike, coll: Coll, q: Query): FsQuery {
  let query: FsQuery = fs.collection(NAMES[coll]);
  for (const [field, op, value] of q.where ?? [] satisfies Where[])
    query = query.where(field, op, value);
  if (q.orderBy) query = query.orderBy(q.orderBy[0], q.orderBy[1]);
  if (q.limit) query = query.limit(q.limit);
  return query;
}

export class FirestoreStore implements Store {
  reads = 0;
  writes = 0;
  constructor(private readonly fs: FsLike) {}

  private ref(c: Coll, id: string) {
    return this.fs.collection(NAMES[c]).doc(id);
  }
  async get<T extends Row>(c: Coll, id: string) {
    const snap = await this.ref(c, id).get();
    this.reads += 1;
    if (!snap.exists) return undefined;
    return snap.data() as T;
  }
  async query<T extends Row>(c: Coll, q: Query) {
    const snap = await build(this.fs, c, q).get();
    this.reads += Math.max(1, snap.docs.length);
    return snap.docs.map((d) => d.data() as T);
  }
  async set<T extends Row>(c: Coll, doc: T) {
    this.writes += 1;
    await this.ref(c, doc.id).set(doc as unknown as Record<string, unknown>);
  }
  async update(c: Coll, id: string, patch: Record<string, unknown>) {
    this.writes += 1;
    await this.ref(c, id).update(patch);
  }
  async delete(c: Coll, id: string) {
    this.writes += 1;
    await this.ref(c, id).delete();
  }
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.fs.runTransaction(async (t) => {
      const tx: Tx = {
        get: async <R extends Row>(c: Coll, id: string) => {
          const snap = await t.get(this.ref(c, id));
          if (!snap.exists) return undefined;
          this.reads += 1;
          return snap.data() as R;
        },
        query: async <R extends Row>(c: Coll, q: Query) => {
          const snap = await t.get(build(this.fs, c, q));
          this.reads += Math.max(1, snap.docs.length);
          return snap.docs.map((d) => d.data() as R);
        },
        set: (c, doc) => (this.writes++, void t.set(this.ref(c, doc.id), doc as unknown as Record<string, unknown>)),
        update: (c, id, patch) => (this.writes++, void t.update(this.ref(c, id), patch)),
        delete: (c, id) => (this.writes++, void t.delete(this.ref(c, id))),
      };
      return fn(tx);
    });
  }
}

/** Connects to the real Firestore with the service account from the environment. */
export async function connectFirestore(): Promise<FirestoreStore> {
  const { ensureFirebaseApp } = await import("../firebase.js");
  await ensureFirebaseApp();
  const { getFirestore } = await import("firebase-admin/firestore");
  const db = getFirestore();
  db.settings({ ignoreUndefinedProperties: true });
  return new FirestoreStore(db as unknown as FsLike);
}
