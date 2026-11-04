// Jobs board against a live backend: a business posts (API), staff approve (API), a seeker applies on screen.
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
const admin = (await call("POST", "/auth/admin", null, { passcode: PASS })).body.token;
const biz = await login(`jbiz${tag}`);
const title = `Counter staff ${tag}`;
const plans = (await call("GET", "/settings", null)).body.settings.jobPlans;
const posted = await call("POST", "/listings/job", biz, {
  id: `job_${tag}`,
  title,
  category: "Food & restaurants",
  description: "Help at the counter.",
  skills: ["Billing"],
  city: "Nagpur",
  area: "Dharampeth",
  planId: plans[0].id,
  job: {
    address: "Shop 4, Laxmi Nagar, Nagpur",
    mapsUrl: "",
    hrName: "Meera",
    hrPhone: "9876501234",
    shift: "Evening",
    vacancies: 2,
    perks: [],
    experience: "Any",
    interviewDays: "Mon-Sat",
    interviewTime: "11 AM",
    bring: ["Aadhaar"],
    jobType: "Part-time",
    salary: "₹8,000 / month",
  },
});
check(
  "job posted and waiting for review",
  posted.body.listing?.status === "Pending review",
  JSON.stringify(posted.body),
);
await call("POST", `/admin/listings/job_${tag}/moderate`, admin, { status: "Live" });

const browser = await chromium.launch();
const p = await (
  await browser.newContext({ viewport: { width: 1280, height: 900 } })
)
  .newPage()
  .then(noPrompt);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(`${BASE}/welcome`, { waitUntil: "networkidle" });
await p.getByLabel("Email").fill(`jseek${tag}@test.in`);
await p.getByLabel("Password").fill("secret123");
await p
  .locator("#main-content")
  .getByRole("button", { name: /^Sign in/ })
  .click();
await p.waitForTimeout(1500);
await p.goto(`${BASE}/jobs`, { waitUntil: "networkidle" });
await p.waitForSelector(`text=${title}`, { timeout: 10000 }).catch(() => {});
check(
  "the approved job shows on the public board",
  (await p.locator("body").innerText()).includes(title),
);
check("the shop phone is not in the page", !(await p.content()).includes("9876501234"));
await p.goto(`${BASE}/jobs/job_${tag}`, { waitUntil: "networkidle" });
await p.waitForTimeout(800);
await p.locator("#apply-phone").fill("9123456780");
await p.getByRole("button", { name: /Apply for this work/ }).click();
await p.waitForTimeout(2500);
const seek = await login(`jseek${tag}`);
const ss = (await call("GET", "/sync?since=0", seek)).body;
check(
  "application reached the server",
  ss.x.jobs.applications.some((a) => a.jobId === `job_${tag}`),
  JSON.stringify(ss.x.jobs.applications),
);
const emp = (await call("GET", "/sync?since=0", biz)).body.x.jobs;
check(
  "employer sees the applicant, phone hidden",
  emp.applicants.length === 1 && emp.applicants[0].phone === "",
);
const appId = emp.applicants[0].id;
await call("PUT", "/me/business", biz, {
  name: "Meera Cafe",
  address: "Shop 4, Laxmi Nagar, Nagpur",
  hrName: "Meera",
  hrPhone: "9876501234",
});
const inv = await call("POST", `/applications/${appId}/invite`, biz, {
  date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
  time: "11:00",
  message: "Bring ID",
});
check(
  "employer invites to interview",
  inv.body.application?.status === "Interview scheduled",
  JSON.stringify(inv.body),
);
await p.waitForTimeout(9500);
await p.goto(`${BASE}/activity`, { waitUntil: "networkidle" });
await p.waitForTimeout(500);
const text = await p.locator("body").innerText();
check("seeker sees the interview on screen", /Interview scheduled/i.test(text), text.slice(0, 300));
check("no script errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(failures ? `${failures} FAILED` : "All live jobs checks passed");
process.exit(failures ? 1 : 0);
