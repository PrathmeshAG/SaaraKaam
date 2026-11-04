// Staff accounts, activity log, real analytics, worker ID check. Backend needs ADMIN_EMAILS=boss@sab.in and ADMIN_PASSCODE.
import { chromium } from "playwright";
// The first visit asks "Where do you need help?". Tests dismiss it the way a person would.
const noPrompt = async (page) => {
  await page.addLocatorHandler(page.getByRole("button", { name: /^Not now/ }), (b) => b.click());
  return page;
};

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5174";
const API = process.env.API_URL ?? "http://127.0.0.1:8787";
const PASS = process.env.ADMIN_PASSCODE ?? "admin-pass-12345";
let failures = 0;
const check = (n, ok, x = "") => (
  ok || failures++,
  console.log(ok ? "  ok  " : "  FAIL", n, ok ? "" : x)
);
const call = async (method, path, token, body) => {
  const r = await fetch(API + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const tag = Date.now().toString(36);
const wEmail = `idw${tag}@test.in`;
const w = (await call("POST", "/auth/firebase", null, { idToken: `dev:${wEmail}:Ravi ${tag}` }))
  .body;
const boss = (
  await call("POST", "/auth/admin-google", null, { idToken: "dev:boss@sab.in:Boss Person" })
).body;
check("owner signs in with Google", boss.admin?.role === "owner", JSON.stringify(boss));
const name = `ID Worker ${tag}`;
const saved = await call("PUT", "/me/worker", w.token, {
  name,
  trade: "plumber",
  headline: "Test plumber",
  bio: "Works in Nagpur.",
  city: "Nagpur",
  area: "Dharampeth",
  experienceYears: 4,
  languages: ["Hindi"],
  skills: ["Leaks"],
  price: 300,
  dayRate: 0,
  responseMins: 10,
  accepting: true,
  availableToday: true,
  workingDays: "Every day",
  hours: "9 AM – 7 PM",
  acceptsUrgent: false,
  contact: { phone: "9876543210" },
});
check("worker saved", saved.status === 200, JSON.stringify(saved.body));
await call("POST", `/admin/workers/${saved.body.worker.id}/status`, boss.token, { status: "Live" });

const browser = await chromium.launch();
const errors = [];
// worker side
const wp = await (
  await browser.newContext({ viewport: { width: 1280, height: 900 } })
)
  .newPage()
  .then(noPrompt);
wp.on("pageerror", (e) => errors.push(e.message));
await wp.goto(`${BASE}/welcome`, { waitUntil: "networkidle" });
await wp.getByLabel("Email").fill(wEmail);
await wp.getByLabel("Password").fill("secret123");
await wp
  .locator("#main-content")
  .getByRole("button", { name: /^Sign in/ })
  .click();
await wp.waitForTimeout(1800);
await wp.goto(`${BASE}/worker`, { waitUntil: "networkidle" });
await wp.waitForTimeout(1200);
const hasCard = await wp.getByText("Get the green “ID verified” tick").count();
check(
  "worker sees the ID check card",
  hasCard > 0,
  (await wp.locator("body").innerText()).slice(0, 300),
);
await wp.getByLabel("Last 4 characters of the ID").fill("4321");
await wp.getByLabel("Name as written on the ID").fill("Ravi Kumar");
await wp.getByRole("button", { name: "Ask for ID check" }).click();
await wp.waitForTimeout(2500);
const rows = (await call("GET", "/admin/data", boss.token)).body.modules.verification.verifications;
const mine = rows.find((r) => r.workerName === name);
check(
  "staff see the ID check with the worker's phone",
  mine?.status === "Submitted" && mine.phone === "9876543210",
  JSON.stringify(rows),
);

// staff side: passcode (test mode) on screen
const ap = await (
  await browser.newContext({ viewport: { width: 1280, height: 900 } })
)
  .newPage()
  .then(noPrompt);
ap.on("pageerror", (e) => errors.push(e.message));
await ap.goto(`${BASE}/staff`, { waitUntil: "networkidle" });
await ap.getByLabel("Passcode").fill(PASS);
await ap.getByRole("button", { name: "Sign in" }).last().click();
await ap.waitForURL(/\/admin/, { timeout: 8000 }).catch(() => {});
await ap.goto(`${BASE}/admin/workers`, { waitUntil: "networkidle" });
await ap.waitForSelector("text=ID checks waiting", { timeout: 12000 }).catch(() => {});
check(
  "admin screen shows the ID check queue",
  (await ap.locator("body").innerText()).includes(name),
);
await ap.getByRole("button", { name: "Approve" }).first().click();
await ap.waitForTimeout(2500);
const after = (await call("GET", "/sync?since=0", w.token)).body;
check(
  "worker is ID verified after approval",
  after.worker?.verified === true,
  JSON.stringify(after.worker),
);
await wp.waitForTimeout(9000);
await wp.goto(`${BASE}/worker?tab=profile`, { waitUntil: "networkidle" });
await wp.waitForTimeout(1500);
check(
  "worker sees the verified message",
  (await wp.locator("body").innerText()).includes("Your ID is verified"),
);

// activity log names the passcode admin and the owner; analytics and team pages show real data
await ap.goto(`${BASE}/admin/audit`, { waitUntil: "networkidle" });
await ap.waitForTimeout(1000);
const audit = await ap.locator("body").innerText();
check(
  "activity log names who approved",
  /Test admin \(passcode\)/.test(audit) && /Boss Person <boss@sab.in>/.test(audit),
  audit.slice(0, 400),
);
await ap.goto(`${BASE}/admin/team`, { waitUntil: "networkidle" });
await ap.waitForTimeout(800);
check("team page lists the owner", (await ap.locator("body").innerText()).includes("boss@sab.in"));
await ap.goto(`${BASE}/admin/analytics`, { waitUntil: "networkidle" });
await ap.waitForSelector("text=Real numbers", { timeout: 12000 }).catch(() => {});
check(
  "analytics says the numbers are real",
  (await ap.locator("body").innerText()).includes("Real numbers from the database"),
);
check("no script errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(failures ? `${failures} FAILED` : "All live staff checks passed");
process.exit(failures ? 1 : 0);
