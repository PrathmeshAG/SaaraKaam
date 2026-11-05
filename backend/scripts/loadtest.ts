// Fake traffic: many people use the app at once. Run: npm run loadtest -- 1000
// It uses an in-memory copy of Firestore that counts reads, so you see how much of the free quota a crowd would use.
// (Network and Firestore latency are not included: this finds slow code, not slow networks.)
import { buildApp } from "../src/app-builder.js";
import { devVerifier } from "../src/auth.js";
import { Core } from "../src/core.js";
import { FirestoreStore } from "../src/store/firestore.js";
import { FakeFirestore } from "../test/fake-firestore.js";

const USERS = Number(process.argv[2] ?? 500);
const fs = new FakeFirestore();
const core = new Core(new FirestoreStore(fs as never), () => new Date().toISOString());
await core.init();
await core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 0, freeLeads: 50 } as never, "loadtest");
const app = buildApp(core, devVerifier);

const lat = new Map<string, number[]>();
let errors = 0;
let n = 0;
const hit = async (name: string, ip: string, method: string, url: string, token: string | null, payload?: unknown) => {
  const t = performance.now();
  const r = await app.inject({ method: method as "GET", url, headers: { "x-forwarded-for": ip, ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(payload ? { payload: payload as object } : {}) });
  (lat.get(name) ?? lat.set(name, []).get(name)!).push(performance.now() - t);
  n += 1;
  if (r.statusCode >= 500 || r.statusCode === 429) errors += 1;
  return r.json() as Record<string, any>;
};

const CITIES = ["Nagpur", "Pune", "Mumbai", "Delhi", "Bengaluru"];
const AREAS = ["Dharampeth", "Sitabuldi", "Wardha Road", "Manish Nagar", "Sadar"];
// 60 workers
const workers: string[] = [];
for (let i = 0; i < 60; i += 1) {
  const ip = `10.1.0.${i}`;
  const l = await hit("login", ip, "POST", "/auth/firebase", null, { idToken: `dev:w${i}@load.in:Worker ${i}` });
  const w = await hit("save-worker", ip, "PUT", "/me/worker", l["token"], {
    name: `Worker ${i}`, trade: ["plumber", "electrician", "carpenter"][i % 3], headline: "Fast and tidy work", bio: "Years of experience in the city.",
    city: CITIES[i % 5], area: AREAS[i % 5], experienceYears: 3, languages: ["Hindi"], skills: ["Repair"], price: 300, dayRate: 0, visitFee: 100,
    responseMins: 10, accepting: true, availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
  });
  workers.push(w["worker"]?.id);
}
fs.rawReads = 0;
const started = performance.now();
const session = async (i: number) => {
  const ip = `10.2.${(i >> 8) & 255}.${i & 255}`;
  const l = await hit("login", ip, "POST", "/auth/firebase", null, { idToken: `dev:c${i}@load.in:Customer ${i}` });
  const tok = l["token"] as string;
  await hit("sync", ip, "GET", "/sync?since=0", tok);
  await hit("workers-list", ip, "GET", `/workers?city=${CITIES[i % 5]}`, tok);
  const wid = workers[i % workers.length]!;
  await hit("worker-page", ip, "GET", `/workers/${wid}`, tok);
  for (let k = 0; k < 3; k += 1) await hit("sync-again", ip, "GET", "/sync?since=1", tok);
  await hit("notifications", ip, "GET", "/sync?since=0", tok);
};
// all people arrive in waves of 100 at a time
for (let i = 0; i < USERS; i += 100) await Promise.all(Array.from({ length: Math.min(100, USERS - i) }, (_, j) => session(i + j)));
const secs = (performance.now() - started) / 1000;
const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]!;
console.log(`\n${USERS} people, ${n} requests in ${secs.toFixed(1)}s = ${(n / secs).toFixed(0)} requests/s, ${errors} errors (5xx or 429)`);
console.log("route".padEnd(16), "count".padStart(6), "p50".padStart(8), "p95".padStart(8), "p99".padStart(8), "max".padStart(8));
for (const [k, v] of lat) console.log(k.padEnd(16), String(v.length).padStart(6), ...[0.5, 0.95, 0.99, 1].map((p) => `${pct(v, p).toFixed(1)}ms`.padStart(8)));
console.log(`\nFirestore reads: ${fs.rawReads} (${(fs.rawReads / USERS).toFixed(1)} per person). Free quota is 50,000 reads a day.`);
console.log(`Memory: ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`);
process.exit(errors ? 1 : 0);
