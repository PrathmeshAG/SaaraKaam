// Two-sided check against the real backend. Customer uses the screens; the worker side uses the API.
// Run: backend on :8787 (ADMIN_PASSCODE=admin-pass-12345, CORS for BASE), frontend built with VITE_API_URL.
import { chromium } from "playwright";
// The first visit asks "Where do you need help?". Tests dismiss it the way a person would.
const noPrompt = async (page) => {
  await page.addLocatorHandler(page.getByRole("button", { name: /^Not now/ }), (b) => b.click());
  return page;
};

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5174";
const API = process.env.API_URL ?? "http://127.0.0.1:8787";
const ADMIN = process.env.ADMIN_PASSCODE ?? "admin-pass-12345";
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
const apiLogin = async (tag) =>
  (await call("POST", "/auth/firebase", null, { idToken: `dev:${tag}@test.in:Person ${tag}` })).body
    .token;
const admin = (await call("POST", "/auth/admin", null, { passcode: ADMIN })).body.token;
await call("PUT", "/admin/settings", admin, { requireWorkerReview: false });
const wTok = await apiLogin("worker1");
const saved = await call("PUT", "/me/worker", wTok, {
  name: "Live Tester",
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
const wid = saved.body.worker.id;
check("worker created and live through the API", saved.body.worker.status === "Live");

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage().then(noPrompt);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(`${BASE}/welcome?next=${encodeURIComponent("/workers/" + wid)}`, {
  waitUntil: "networkidle",
});
await p.getByLabel("Email").fill("customer1@test.in");
await p.getByLabel("Password").fill("secret123");
await p
  .locator("#main-content")
  .getByRole("button", { name: /^Sign in/ })
  .click();
await p.waitForTimeout(1500);
check("signed in and back on the worker page", p.url().includes("/workers/" + wid), p.url());
check("server worker shows", (await p.locator("body").innerText()).includes("Person worker1"));
await p.locator("#bk-address").fill("12 Ring Road, Dharampeth, Nagpur");
await p.locator("#bk-phone").fill("9876543210");
await p.getByRole("button", { name: /Send request/ }).click();
await p.waitForTimeout(2500);
check("booking page opens", p.url().includes("/bookings/"), p.url());
const bid = new URL(p.url()).pathname.split("/").pop();
const wSync = await call("GET", "/sync?since=0", wTok);
const mine = wSync.body.bookings.find((b) => b.id === bid && b.role === "worker");
check(
  "worker sees the request on the server, address hidden",
  mine?.status === "Requested" && mine.address === "",
  JSON.stringify(mine?.status),
);
const acc = await call("POST", `/bookings/${bid}/accept`, wTok, {});
check(
  "worker accepts through the API",
  acc.body.booking?.status === "Awaiting payment",
  JSON.stringify(acc.body),
);
await p.waitForSelector("text=said yes", { timeout: 15000 }).catch(() => {});
check(
  "customer screen picks it up by itself",
  (await p.locator("body").innerText()).includes("said yes"),
);
await p.getByRole("link", { name: /^Pay ₹/ }).click();
await p.waitForTimeout(800);
await p.getByRole("checkbox").first().check();
await p.getByRole("button", { name: /Pay ₹/ }).first().click();
await p.waitForTimeout(400);
await p.getByPlaceholder("mobile@upi").fill("success@razorpay");
await p.getByRole("button", { name: /^Pay ₹/ }).click();
await p.waitForTimeout(4500);
check(
  "paid: booking page shows the visit code",
  /^\d{4}$/.test(
    (
      await p
        .locator(".visit-code")
        .innerText()
        .catch(() => "")
    ).replace(/\s/g, ""),
  ),
  p.url(),
);
const vc = (await p.locator(".visit-code").innerText()).replace(/\s/g, "");
// The worker types the code on their own screen. A wrong code is refused by the server, the right one is accepted.
const wp = await (
  await browser.newContext({ viewport: { width: 1280, height: 900 } })
)
  .newPage()
  .then(noPrompt);
await wp.goto(`${BASE}/welcome`, { waitUntil: "networkidle" });
await wp.getByLabel("Email").fill("worker1@test.in");
await wp.getByLabel("Password").fill("secret123");
await wp
  .locator("#main-content")
  .getByRole("button", { name: /^Sign in/ })
  .click();
await wp.waitForTimeout(2500);
await wp.goto(`${BASE}/worker`, { waitUntil: "networkidle" });
await wp.waitForSelector("[aria-label='Visit code']", { timeout: 15000 }).catch(() => {});
const wrong = vc === "1234" ? "4321" : "1234";
await wp.getByLabel("Visit code").fill(wrong);
await wp.getByRole("button", { name: "Confirm visit" }).click();
await wp.waitForTimeout(1800);
const afterWrong = (await call("GET", "/sync?since=0", wTok)).body.bookings.find(
  (b) => b.id === bid,
);
check("wrong code is refused by the server", !afterWrong.visitedAt);
await wp.getByLabel("Visit code").fill(vc);
await wp.getByRole("button", { name: "Confirm visit" }).click();
await wp.waitForTimeout(2500);
const afterRight = (await call("GET", "/sync?since=0", wTok)).body.bookings.find(
  (b) => b.id === bid,
);
check(
  "worker enters the right code on their screen",
  !!afterRight.visitedAt,
  JSON.stringify(afterRight?.status),
);
await p.waitForTimeout(10000);
check(
  "customer screen shows visited",
  (await p.locator("body").innerText()).toLowerCase().includes("visited"),
);
check("no script errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(failures ? `${failures} FAILED` : "All live checks passed");
process.exit(failures ? 1 : 0);
