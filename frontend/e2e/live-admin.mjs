// Staff sign in with the passcode and manage real data. Run against a live backend + frontend (see live.mjs).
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
const login = async (tag) =>
  (await call("POST", "/auth/firebase", null, { idToken: `dev:${tag}@test.in:Person ${tag}` })).body
    .token;
const tag = Date.now().toString(36);
const wTok = await login(`adminw${tag}`);
const cTok = await login(`adminc${tag}`);
const name = `Admin Test ${tag}`;
const saved = await call("PUT", "/me/worker", wTok, {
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
});
check(
  "worker waits for review",
  saved.body.worker?.status === "Pending review",
  JSON.stringify(saved.body),
);
const wid = saved.body.worker.id;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p = await ctx.newPage().then(noPrompt);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(`${BASE}/staff`, { waitUntil: "networkidle" });
await p.getByLabel("Passcode").fill("wrong-pass");
await p.getByRole("button", { name: "Sign in" }).last().click();
await p.waitForTimeout(800);
check(
  "wrong passcode is refused by the server",
  (await p.locator("body").innerText()).includes("not right"),
);
await p.getByLabel("Passcode").fill(PASS);
await p.getByRole("button", { name: "Sign in" }).last().click();
await p.waitForURL(/\/admin/, { timeout: 8000 }).catch(() => {});
check("staff reach the admin area", p.url().includes("/admin"), p.url());

await p.goto(`${BASE}/admin/workers`, { waitUntil: "networkidle" });
await p.waitForSelector(`text=${name}`, { timeout: 8000 }).catch(() => {});
check("real pending worker is listed", (await p.locator("body").innerText()).includes(name));
await p.locator("tr", { hasText: name }).getByRole("button", { name: "Approve" }).click();
await p.waitForTimeout(1500);
const w1 = (await call("GET", "/sync?since=0", wTok)).body.worker;
check(
  "approval reached the server and the worker",
  w1?.status === "Live",
  JSON.stringify(w1?.status),
);

// a dispute made through the API, decided on screen
const date = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const wk = (await call("GET", `/workers/${wid}`, null)).body.worker;
const slots = ["10:00 AM", "11:00 AM", "9:00 AM", "12:00 PM", "2:00 PM"];
let bid = "";
for (const time of slots) {
  const r = await call("POST", "/bookings", cTok, {
    workerIds: [wid],
    city: "Nagpur",
    area: "Dharampeth",
    address: "12 Ring Road, Nagpur",
    date,
    time,
    estimate: 300,
    kind: "fixed",
    problem: "Leak",
  });
  if (r.body.bookings?.[0]) {
    bid = r.body.bookings[0].id;
    break;
  }
}
check("customer booked the approved worker", bid !== "");
await call("POST", `/bookings/${bid}/accept`, wTok, {});
const paid = await call("POST", `/bookings/${bid}/pay`, cTok, { method: "UPI" });
await call("POST", `/bookings/${bid}/verify`, wTok, { code: paid.body.booking.visitCode });
await call("POST", `/bookings/${bid}/start`, wTok, { photoCount: 1 });
await call("POST", `/bookings/${bid}/done`, wTok, {
  finalAmount: 300,
  receivedAmount: 0,
  photoCount: 1,
  note: "done",
});
const issue = await call("POST", `/bookings/${bid}/issue`, cTok, {
  reason: "The leak is still there after the visit.",
});
check("dispute opened", issue.body.booking?.status === "Disputed", JSON.stringify(issue.body));
await p.goto(`${BASE}/admin/bookings`, { waitUntil: "networkidle" });
await p.waitForSelector("text=still there", { timeout: 20000 }).catch(() => {});
check(
  "dispute is on the admin screen",
  (await p.locator("body").innerText()).includes("still there"),
);
await p.getByRole("button", { name: "Refund customer" }).first().click();
await p.waitForTimeout(1500);
const cs = (await call("GET", "/sync?since=0", cTok)).body;
check(
  "refund decided and the customer is refunded",
  cs.bookings.find((b) => b.id === bid)?.status === "Cancelled" &&
    cs.payments.some((x) => x.kind === "refund"),
);

// settings
const set = await call(
  "PUT",
  "/admin/settings",
  (await call("POST", "/auth/admin", null, { passcode: PASS })).body.token,
  { platformCharge: 69 },
);
check("setting saved", set.status === 200);
await p.goto(`${BASE}/admin/settings`, { waitUntil: "networkidle" });
await p.waitForTimeout(500);
check(
  "settings screen shows the server value",
  await p.locator("input").evaluateAll((els) => els.some((e) => e.value === "69")),
);
await call(
  "PUT",
  "/admin/settings",
  (await call("POST", "/auth/admin", null, { passcode: PASS })).body.token,
  { platformCharge: 59 },
);
// service areas: staff pause a service in an area from the screen, the server refuses bookings there
await p.goto(`${BASE}/admin/areas`, { waitUntil: "networkidle" });
await p.getByLabel("City (type any city)").fill("Nagpur");
await p.getByLabel("Area or pincode (optional)").fill("Dharampeth");
await p.getByLabel("Reason shown to customers").fill("Paused by the local authority");
await p.getByRole("button", { name: "Pause this place" }).click();
await p.waitForTimeout(1500);
const adm = (await call("POST", "/auth/admin", null, { passcode: PASS })).body.token;
const zs = (await call("GET", "/admin/data", adm)).body;
check(
  "pause rule is saved on the server",
  JSON.stringify(zs).includes("Paused by the local authority"),
  JSON.stringify(zs).slice(0, 200),
);
const au = (await call("GET", "/admin/audit", adm)).body;
check(
  "pause shows in the activity log",
  JSON.stringify(au).includes("Paused All services · Dharampeth, Nagpur"),
  JSON.stringify(au).slice(0, 300),
);
check("no script errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(failures ? `${failures} FAILED` : "All live admin checks passed");
process.exit(failures ? 1 : 0);
