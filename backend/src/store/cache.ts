/** A small time-limited cache. Two requests for the same missing key share one load. */
export class TtlCache<T> {
  private items = new Map<string, { value: T; until: number }>();
  private loading = new Map<string, Promise<T | undefined>>();
  private generations = new Map<string, number>();
  hits = 0;
  loads = 0;
  constructor(
    private readonly ttlMs: number,
    private readonly max = 5000,
    private readonly now: () => number = Date.now,
  ) {}

  peek(key: string): T | undefined {
    const hit = this.items.get(key);
    if (hit && hit.until > this.now()) return hit.value;
    if (hit) this.items.delete(key);
    return undefined;
  }
  async get(key: string, load: () => Promise<T | undefined>): Promise<T | undefined> {
    const hit = this.peek(key);
    if (hit !== undefined) {
      this.hits += 1;
      return hit;
    }
    const running = this.loading.get(key);
    if (running) return running;
    const generation = this.generations.get(key) ?? 0;
    const p = (async () => {
      this.loads += 1;
      const value = await load();
      // A drop may happen while the load is in flight. Never repopulate with that stale result.
      if (value !== undefined && (this.generations.get(key) ?? 0) === generation) this.put(key, value);
      return value;
    })();
    this.loading.set(key, p);
    void p.finally(() => {
      if (this.loading.get(key) === p) this.loading.delete(key);
    });
    return p;
  }
  put(key: string, value: T) {
    if (this.items.size >= this.max) {
      const oldest = this.items.keys().next().value;
      if (oldest !== undefined) this.items.delete(oldest);
    }
    this.items.set(key, { value, until: this.now() + this.ttlMs });
  }
  drop(key: string) {
    this.generations.set(key, (this.generations.get(key) ?? 0) + 1);
    this.items.delete(key);
    this.loading.delete(key);
  }
  clear() {
    for (const key of this.loading.keys()) this.generations.set(key, (this.generations.get(key) ?? 0) + 1);
    this.items.clear();
    this.loading.clear();
  }
}
