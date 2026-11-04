// Error reporting and free-quota watching. Everything here is optional and never stops the server.
import { config } from "./config.js";
import type { Store } from "./store/types.js";

type SentryLike = {
  init(o: Record<string, unknown>): void;
  captureException(e: unknown, ctx?: Record<string, unknown>): void;
  captureMessage(m: string, level?: string): void;
  flush(ms: number): Promise<boolean>;
};
let sentry: SentryLike | null = null;

/** Starts Sentry when SENTRY_DSN is set. Without it, errors are only written to the log. */
export async function initMonitoring() {
  if (!config.sentryDsn) return;
  try {
    const mod = (await import("@sentry/node")) as unknown as SentryLike;
    mod.init({ dsn: config.sentryDsn, environment: config.production ? "production" : "development", tracesSampleRate: 0, sendDefaultPii: false });
    sentry = mod;
    console.log("Error tracking is on (Sentry).");
  } catch (e) {
    console.error("Sentry could not start. Errors go to the log only.", e);
  }
}
export function reportError(e: unknown, context: Record<string, unknown> = {}) {
  console.error(JSON.stringify({ level: "error", message: e instanceof Error ? e.message : String(e), ...context }));
  try {
    sentry?.captureException(e, { extra: context });
  } catch {
    /* reporting must never break a request */
  }
}
export function reportWarning(message: string) {
  console.warn(JSON.stringify({ level: "warning", message }));
  try {
    sentry?.captureMessage(message, "warning");
  } catch {
    /* ignore */
  }
}
export async function flushMonitoring() {
  try {
    await sentry?.flush(2000);
  } catch {
    /* ignore */
  }
}

/** Firebase free-plan daily limits. Firestore resets them at midnight Pacific time. */
export const FREE_LIMITS = { reads: 50_000, writes: 20_000 };
const dayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());

/** Counts what this server used today, so staff see the free quota running out before it does. */
export class UsageMeter {
  private day = dayKey();
  private startReads = 0;
  private startWrites = 0;
  private warned = 0;
  constructor(private readonly store: Store) {}
  snapshot() {
    const today = dayKey();
    const reads = this.store.reads;
    const writes = this.store.writes ?? 0;
    if (today !== this.day) {
      this.day = today;
      this.startReads = reads;
      this.startWrites = writes;
      this.warned = 0;
    }
    const r = reads - this.startReads;
    const w = writes - this.startWrites;
    const pct = Math.round(Math.max(r / FREE_LIMITS.reads, w / FREE_LIMITS.writes) * 100);
    return { day: this.day, reads: r, writes: w, limits: FREE_LIMITS, percent: pct, counted: config.store === "firestore" };
  }
  /** Called once a minute. Warns at 70% and 90% of the free daily quota. */
  check() {
    const s = this.snapshot();
    if (!s.counted) return;
    const level = s.percent >= 90 ? 90 : s.percent >= 70 ? 70 : 0;
    if (level > this.warned) {
      this.warned = level;
      reportWarning(`Firestore free quota ${s.percent}% used today (${s.reads} reads, ${s.writes} writes).`);
    }
  }
}
