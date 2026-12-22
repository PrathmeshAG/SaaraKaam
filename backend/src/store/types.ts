// A tiny database interface. Firestore is the real one; memory is for tests and offline development.

export const COLLS = [
  "users", "workers", "bookings", "notifications", "payments", "meta", "audit",
  "listings", "applications", "interviews", "saved", "businesses",
  "conversations", "messages", "shopReviews", "reports", "tickets", "suggestions", "categories", "config", "admins", "verifications", "businessVerifications",
  "payouts", "deletions", "pages", "careers", "resumeFiles", "fraudFlags", "verificationImages", "verificationSelfies", "sos",
] as const;
export type Coll = (typeof COLLS)[number];

export type Where = [
  field: string,
  op: "==" | "<" | "<=" | ">" | ">=" | "in" | "array-contains",
  value: unknown,
];
export type Query = {
  where?: Where[];
  orderBy?: [field: string, dir: "asc" | "desc"];
  limit?: number;
};
export type Row = { id: string };

export interface Reader {
  get<T extends Row>(coll: Coll, id: string): Promise<T | undefined>;
  query<T extends Row>(coll: Coll, q: Query): Promise<T[]>;
}
export interface Writer {
  /** Creates or replaces a document. */
  set<T extends Row>(coll: Coll, doc: T): void | Promise<void>;
  /** Changes some fields of an existing document. */
  update(coll: Coll, id: string, patch: Record<string, unknown>): void | Promise<void>;
  delete(coll: Coll, id: string): void | Promise<void>;
}
/** Inside a transaction: read everything first, then write. */
export interface Tx extends Reader, Writer {}
export interface Store extends Reader, Writer {
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Number of document reads so far, for tests that check how much a feature costs. */
  readonly reads: number;
  /** Number of document writes so far (only counted by the Firestore store). */
  readonly writes?: number;
}
