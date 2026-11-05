import { chromium } from "playwright";
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5174";
const API = process.env.API_URL ?? "http://127.0.0.1:8787";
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
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
await p.addLocatorHandler(p.getByRole("button", { name: /^Not now/ }), (b) => b.click());
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(`${BASE}/welcome`, { waitUntil: "networkidle" });
check(
  "terms line on sign-in",
  (await p.locator("body").innerText()).includes("You must be 18 or older"),
);
await p.getByLabel("Email").fill(`new${tag}@test.in`);
await p.getByLabel("Password").fill("secret123");
await p
  .locator("#main-content")
  .getByRole("button", { name: /^Sign in/ })
  .click();
await p.waitForTimeout(1500);
await p.goto(`${BASE}/legal/privacy`, { waitUntil: "networkidle" });
check(
  "privacy page from server",
  (await p.locator("body").innerText()).includes("Digital Personal Data Protection"),
);
await p.goto(`${BASE}/careers`, { waitUntil: "networkidle" });
check("careers page loads", (await p.locator("body").innerText()).includes("Careers at SaaraKaam"));
await p.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
await p.waitForTimeout(800);
const body = await p.locator("body").innerText();
check(
  "delete account + download shown",
  body.includes("Delete my account") && body.includes("Download my data"),
);
await p.getByRole("button", { name: /Delete my account/ }).click();
await p.waitForTimeout(300);
check("delete dialog asks", (await p.locator("body").innerText()).includes("Delete your account?"));
await p.keyboard.press("Escape");
await p.goto(`${BASE}/profile`, { waitUntil: "networkidle" });
check("resume form on profile", (await p.locator("body").innerText()).includes("My resume"));
await p.getByRole("group", { name: "Your resume" }).getByRole("textbox").first().fill("Ravi Kumar");
await p.getByRole("textbox", { name: "Age", exact: true }).fill("24");
await p.getByRole("combobox", { name: "Education" }).selectOption("12th pass");
await p.getByRole("button", { name: "Save resume" }).click();
await p.waitForTimeout(1200);
const rb = await p.locator("body").innerText();
check(
  "resume saved and shown",
  rb.includes("Edit resume"),
  rb.slice(rb.indexOf("Save resume"), rb.indexOf("Save resume") + 300),
);
// admin side
const admin = (await call("POST", "/auth/admin", null, { passcode: "admin-pass-12345" })).body
  .token;
await call("POST", "/admin/careers", admin, {
  title: "Support exec",
  department: "Support",
  city: "Nagpur",
  type: "Full-time",
  description: "Help customers on chat.",
  apply: "jobs@x.in",
});
await p.goto(`${BASE}/careers`, { waitUntil: "networkidle" });
check("career opening visible", (await p.locator("body").innerText()).includes("Support exec"));
check("no script errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(failures ? `${failures} failed` : "All live checks passed");
process.exit(failures ? 1 : 0);
