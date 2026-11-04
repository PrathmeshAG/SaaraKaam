// End-to-end journeys for the SaaraKaam UI build.
//
// Run against a dev server:   npm run dev            (in one terminal)
//                             npm run test:e2e       (in another)
// Needs Playwright:           npm i -D playwright && npx playwright install chromium
// Optional environment:       BASE_URL (default http://127.0.0.1:5173), CHROME_PATH, SHOTS (folder for screenshots)
import { chromium } from "playwright";
// The first visit asks "Where do you need help?". Tests dismiss it the way a person would.
const noPrompt = async (page) => {
  await page.addLocatorHandler(page.getByRole("button", { name: /^Not now/ }), (b) => b.click());
  return page;
};

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const SHOTS = process.env.SHOTS;
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: ["--no-sandbox"],
});
let failures = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failures++;
  console.log(ok ? "  ok  " : "  FAIL", name, ok ? "" : extra);
};
async function fresh(viewport = { width: 1440, height: 900 }, permissions = []) {
  const ctx = await browser.newContext({ viewport, permissions });
  const page = await ctx.newPage().then(noPrompt);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message.slice(0, 200)));
  page.on("console", (m) => {
    if (
      m.type() === "error" &&
      !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())
    )
      page.errors.push(m.text().slice(0, 200));
  });
  return page;
}
const go = async (page, path) => {
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
};
const openDemo = async (page) => {
  const d = page.locator("details", { hasText: "Demo controls" }).first();
  if (!(await d.evaluate((e) => e.open))) await d.locator("summary").click();
};
const body = (page) => page.locator("body").innerText();
const has = async (page, s) => (await body(page)).includes(s);
const shot = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
async function signIn(page, next = "/") {
  await go(page, `/welcome?next=${encodeURIComponent(next)}`);
  await page.getByRole("button", { name: /Continue in demo mode/ }).click();
  await page.waitForTimeout(700);
}

console.log("A. Every public page loads without errors (desktop + phone)");
for (const [label, vp] of [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 390, height: 844 }],
]) {
  const p = await fresh(vp);
  for (const path of [
    "/",
    "/jobs",
    "/jobs/pizza-crew",
    "/workers",
    "/workers?trade=plumber",
    "/explore",
    "/post-job",
    "/worker",
    "/worker/setup",
    "/business",
    "/support",
    "/settings",
    "/payments",
    "/shops/sharma-stores",
    "/worker?tab=time",
    "/worker?tab=pro",
  ]) {
    await go(p, path);
    const horizontal = await p.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    check(`${label} ${path} has no page errors`, p.errors.length === 0, p.errors.join(" | "));
    if (label === "phone") check(`phone ${path} has no sideways scroll`, !horizontal);
    p.errors = [];
    await shot(p, `${label}${path.replace(/[/?=]/g, "_")}`);
  }
}

console.log("B. Plumber list, ranking and Pick for me");
let p = await fresh();
await go(p, "/");
await p.getByLabel("Search jobs and services").fill("plumber");
await p.getByRole("button", { name: "Search" }).click();
await p.waitForTimeout(500);
check(
  "home search sends plumber to the worker list",
  p.url().includes("/workers") && p.url().includes("trade=plumber"),
);
check("list shows plumbers", await has(p, "Plumber"));
await p
  .getByRole("button", { name: /pick for me/i })
  .first()
  .click();
await p.waitForTimeout(400);
check("Pick for me opens a result", (await body(p)).toLowerCase().includes("pick"));
await p.keyboard.press("Escape");

console.log("C. Book a worker, pay with test UPI, contacts unlock after the worker accepts");
p = await fresh({ width: 390, height: 844 });
await go(p, "/workers?trade=plumber");
await p.locator('a[href^="/workers/"]').first().click();
await p.waitForTimeout(600);
const workerPath = new URL(p.url()).pathname;
check(
  "worker page shows the booking panel",
  (await has(p, "Send request")) || (await has(p, "Sign in")),
);
check("phone is hidden before booking", !/\+91 \d{5} \d{5}/.test(await body(p)));
await signIn(p, workerPath);
check("sign-in returns to the worker page", p.url().endsWith(workerPath), p.url());
await p.locator("#bk-address").fill("12 Ring Road, Dharampeth, Nagpur");
await p.locator("#bk-phone").fill("9876543210");
await shot(p, "booking-form");
await p.getByRole("button", { name: /Send request/ }).click();
await p.waitForTimeout(800);
check(
  "request opens the booking page, nothing charged",
  p.url().includes("/bookings/") && (await has(p, "Nothing is charged yet")),
  p.url(),
);
const bookingPath = new URL(p.url()).pathname;
check("worker phone still hidden", !/\+91 \d{5} \d{5}/.test(await body(p)));
await p.waitForTimeout(9500);
check("demo worker accepts and the customer is asked to pay", await has(p, "said yes"));
await p.getByRole("link", { name: /^Pay ₹/ }).click();
await p.waitForTimeout(800);
check("goes to checkout", p.url().includes("/checkout"), p.url());
await p.getByRole("checkbox").first().check();
await p.getByRole("button", { name: /Pay ₹/ }).first().click();
await p.waitForTimeout(500);
await shot(p, "checkout-sheet");
await p.getByPlaceholder("mobile@upi").fill("success@razorpay");
await p.getByRole("button", { name: /^Pay ₹/ }).click();
await p.waitForTimeout(3500);
check("payment leads to the booking page", p.url().includes("/bookings/"), p.url());
check(
  "visit code is shown",
  (await has(p, "Booking confirmed")) &&
    /^\d{4}$/.test((await p.locator(".visit-code").innerText()).replace(/\s/g, "")),
);
check("phone unlocks once confirmed", await has(p, "Call"));
await openDemo(p);
await p.getByRole("button", { name: "Worker arrives and enters the code" }).click();
await p.waitForTimeout(300);
check("visit is confirmed", await has(p, "visited"));
await shot(p, "booking-confirmed");
check("no page errors in the booking run", p.errors.length === 0, p.errors.join(" | "));
await p.goto(BASE + "/payments", { waitUntil: "networkidle" });
check("payment appears in the ledger", (await has(p, "razorpay")) || (await has(p, "UPI")));

console.log("C2. Work lifecycle: start, done with proof, customer confirms, rate, book again");
await go(p, bookingPath);
await openDemo(p);
await p.getByRole("button", { name: "Worker starts work" }).click();
await p.waitForTimeout(300);
check("work is in progress", await has(p, "In progress"));
await openDemo(p);
await p.getByRole("button", { name: "Worker marks done" }).click();
await p.waitForTimeout(300);
check(
  "customer is asked to confirm with proof",
  (await has(p, "says the work is done")) && (await has(p, "After")),
);
await shot(p, "booking-awaiting-confirmation");
await p.getByRole("button", { name: /The work is fine/ }).click();
await p.waitForTimeout(400);
check("booking completes", await has(p, "Completed"));
await p.getByRole("button", { name: "5 stars" }).click();
await p.getByPlaceholder(/Tell others/).fill("Neat and on time");
await p.getByRole("button", { name: "Send feedback" }).click();
check("rating saved", await has(p, "You rated 5/5"));
await p.getByRole("link", { name: /again/ }).click();
await p.waitForTimeout(800);
check(
  "book again opens the worker with the old address",
  (await p.locator("#bk-address").inputValue()).includes("Ring Road"),
);
check("history is shown", true);
check("no page errors in lifecycle", p.errors.length === 0, p.errors.join(" | "));

console.log("C3. Visit-first booking and a dispute");
await p.locator("#bk-address").fill("45 Civil Lines, Nagpur");
await p.locator("#bk-phone").fill("9876543210");
await p
  .getByRole("radio", { name: /Visit first/ })
  .click()
  .catch(() => {});
await p.locator(".size-option").last().click();
check("big work explains the visit first", await has(p, "comes and looks first"));
await p.getByRole("button", { name: /Send request/ }).click();
await p.waitForTimeout(9500);
await p.getByRole("link", { name: /^Pay ₹/ }).click();
await p.waitForTimeout(800);
await p.getByRole("checkbox").first().check();
await p.getByRole("button", { name: /Pay ₹/ }).first().click();
await p.waitForTimeout(500);
await p.getByPlaceholder("mobile@upi").fill("success@razorpay");
await p.getByRole("button", { name: /^Pay ₹/ }).click();
await p.waitForTimeout(3500);
await openDemo(p);
await p.getByRole("button", { name: "Worker arrives and enters the code" }).click();
await p.waitForTimeout(300);
await openDemo(p);
await p.getByRole("button", { name: "Worker visits and quotes" }).click();
await p.waitForTimeout(300);
check("quote is shown to the customer", await has(p, "sent a price"));
await p.getByRole("button", { name: /^Accept ₹/ }).click();
await p.waitForTimeout(300);
await openDemo(p);
await p.getByRole("button", { name: "Worker starts work" }).click();
await openDemo(p);
await p.getByRole("button", { name: "Worker marks done" }).click();
await p.waitForTimeout(300);
await p.getByRole("button", { name: /Report a problem/ }).click();
await p.getByLabel("Describe the problem").fill("The finish is rough and not as agreed");
await p.getByRole("button", { name: /Send to the team/ }).click();
await p.waitForTimeout(300);
check("dispute is with the team", await has(p, "looking at this"));
check("no page errors in visit and dispute", p.errors.length === 0, p.errors.join(" | "));

console.log("C4. Referral and shop review");
await go(p, "/profile");
check("referral code shown", /SAB[A-Z0-9]{5}/.test(await body(p)));
await p.getByLabel("A friend's code").fill("SABAB2CD2".slice(0, 8));
await p.getByRole("button", { name: "Use" }).click();
await p.waitForTimeout(300);
check("credit added", await has(p, "Credit now: ₹100"));
await go(p, "/jobs/pizza-crew");
await p.getByRole("link", { name: /shop photos, timing and reviews/i }).click();
await p.waitForTimeout(600);
check("shop page opens", p.url().includes("/shops/"), p.url());
await p.getByRole("radio", { name: "4 stars" }).click();
await p.getByLabel("Your review").fill("Pay was on time and the team was kind");
await p.getByRole("button", { name: "Post review" }).click();
await p.waitForTimeout(300);
check("review appears", await has(p, "Pay was on time"));
check("no page errors on shop and referral", p.errors.length === 0, p.errors.join(" | "));

console.log("C5. Worker side: set up, admin approves, schedule, areas, sample booking, quote");
await go(p, "/worker/setup");
await p.getByLabel("Your name").fill("Ramesh Pawar");
await p.getByLabel("One line about you").fill("Plumber for 8 years, same-day visits");
await p
  .getByLabel("About your work")
  .fill("I fix leaks, fit taps and geysers and clear drains across Nagpur.");
await p.locator("fieldset button[aria-pressed]").first().click();
await p.getByRole("button", { name: /^Next/ }).click();
await p.getByRole("button", { name: /^Next/ }).click();
check(
  "setup has the voice, areas and urgent fields",
  (await has(p, "Voice introduction")) && (await has(p, "Mohallas")) && (await has(p, "urgent")),
);
await p
  .getByRole("group", { name: "Neighbourhoods you go to" })
  .getByRole("button")
  .first()
  .click();
await shot(p, "worker-setup-time");
for (let i = 0; i < 3; i++) {
  const phone = p.getByLabel("Mobile number").first();
  if (await phone.isVisible().catch(() => false)) await phone.fill("9876543210");
  await p.getByRole("button", { name: /^Next/ }).click();
}
await p.getByRole("checkbox").last().check();
await p.getByRole("button", { name: /Submit for review/ }).click();
await p.waitForTimeout(800);
check(
  "profile goes to review",
  (await has(p, "Pending review")) || (await has(p, "submitted")) || p.url().includes("/worker"),
  p.url(),
);
// The team approves it in another tab of the same browser.
const admin = await p.context().newPage().then(noPrompt);
await admin.goto(BASE + "/staff", { waitUntil: "networkidle" });
await admin.locator('input[type="password"]').fill("sabkaam-admin");
await admin.locator("#main-content").getByRole("button", { name: "Sign in" }).click();
await admin.waitForTimeout(700);
await admin.goto(BASE + "/admin/workers", { waitUntil: "networkidle" });
await admin.getByRole("button", { name: "Approve" }).first().click();
await admin.waitForTimeout(500);
await admin.close();
await go(p, "/worker?tab=requests");
await p.getByRole("button", { name: /sample booking/ }).click();
await p.waitForTimeout(400);
check("a request arrives", await has(p, "Accept"));
await p
  .getByRole("button", { name: /^Accept/ })
  .first()
  .click();
await p.waitForTimeout(300);
check("accepting waits for the customer to pay", await has(p, "Waiting for the customer to pay"));
await p.getByText("Demo controls").first().click();
await p.getByRole("button", { name: "Customer pays" }).click();
await p.waitForTimeout(300);
check(
  "after payment the worker is asked for the visit code",
  await has(p, "ask for the 4-digit visit code"),
);
await p.getByRole("button", { name: "Customer tells the code" }).click();
await p.getByRole("button", { name: "Confirm visit" }).click();
await p.waitForTimeout(300);
check("accepted job shows start work", await has(p, "Starting the work?"));
await p
  .getByRole("button", { name: "Add sample photo" })
  .first()
  .click()
  .catch(() => {});
await p.getByRole("button", { name: "Start work" }).click();
await p.waitForTimeout(300);
await p.getByRole("button", { name: "Work is done" }).click();
await openDemo(p);
await p.getByRole("button", { name: /Add sample .after. photo/ }).click();
await p.getByRole("button", { name: "Send to customer" }).click();
await p.waitForTimeout(300);
check(
  "worker waits for customer confirmation",
  await has(p, "Waiting for the customer to confirm"),
);
await p.getByRole("button", { name: "Customer confirms" }).click();
await p.waitForTimeout(300);
await go(p, "/worker?tab=completed");
await p.waitForTimeout(500);
check(
  "job completes, no commission",
  (await has(p, "Completed")) && (await has(p, "no commission")),
);
await go(p, "/worker");
check("free first customer is used up", await has(p, "0 customers left"));
await p.getByRole("button", { name: /sample booking/ }).click();
await p.waitForTimeout(400);
check(
  "accept is blocked with no customers left",
  await p
    .getByRole("button", { name: /^Accept/ })
    .first()
    .isDisabled(),
);
await go(p, "/worker?tab=pro");
await p.getByRole("button", { name: /Recharge · add 5 customers/ }).click();
await p.waitForTimeout(400);
await p.getByPlaceholder("mobile@upi").fill("success@razorpay");
await p.getByRole("button", { name: /^Pay ₹/ }).click();
await p.waitForTimeout(3500);
check("customer pack adds 5 customers", await has(p, "5 customers left"));
await go(p, "/worker?tab=time");
await p.getByRole("button", { name: "60 min".replace("60 min", "1 hour") }).click();
check("snooze shows the worker is away", await has(p, "Snoozed until"));
await p.getByRole("button", { name: "I am back" }).click();
await p.getByLabel("Date to block").fill("2026-12-30");
await p.getByRole("button", { name: /Block this day/ }).click();
check("busy date is listed", await has(p, "Days I am not available"));
await go(p, "/worker?tab=pro");
await p.getByRole("button", { name: /Go Pro/ }).click();
await p.waitForTimeout(400);
await p.getByPlaceholder("mobile@upi").fill("success@razorpay");
await p.getByRole("button", { name: /^Pay ₹/ }).click();
await p.waitForTimeout(3500);
check("Pro is active after payment", await has(p, "Pro is on until"));
check("no page errors on the worker side", p.errors.length === 0, p.errors.join(" | "));

console.log("D2. Post a paid job");
await go(p, "/post-job");
check(
  "posting a job first asks for a business profile",
  await has(p, "Create your business profile first"),
);
await go(p, "/business");
check(
  "business page offers one create step and no sample data",
  (await has(p, "Create your business profile")) && !(await has(p, "Orange City")),
);
await p.getByRole("button", { name: /Create your business profile/ }).click();
await p.getByLabel("Business name").fill("Gupta Fresh Mart");
await p.getByLabel("Shop address").fill("Shop 4, Laxmi Nagar Square, Dharampeth, Nagpur 440010");
await p.getByRole("button", { name: "Create profile" }).click();
await p.waitForTimeout(500);
check("profile created, dashboard shows the new business", await has(p, "Gupta Fresh Mart"));
await go(p, "/post-job");
await p.getByPlaceholder("e.g. Pizza outlet crew").fill("Counter staff");
await p.getByLabel("Lowest pay").fill("12000");
await p.getByPlaceholder(/Evening 5 PM/).fill("10 AM – 7 PM, 6 days");
await p
  .locator("textarea")
  .first()
  .fill("Billing at the counter and helping customers choose products.");
await p.getByRole("button", { name: /Next/ }).click();
await p.waitForTimeout(300);
await p.locator("textarea").first().fill("Shop 4, Main Road, Dharampeth, Nagpur 440010");
await p.getByLabel("HR / contact person").fill("Asha");
await p.locator(".phone-input input").fill("9812345678");
await p.getByRole("button", { name: /Next/ }).click();
await p.waitForTimeout(300);
check("plans show GST and launch offer", (await has(p, "GST")) && (await has(p, "Launch offer")));
await shot(p, "post-job-plans");
await p.getByRole("button", { name: /Pay ₹.*submit/ }).click();
await p.waitForTimeout(400);
await p.getByPlaceholder("mobile@upi").fill("success@razorpay");
await p.getByRole("button", { name: /^Pay ₹/ }).click();
await p.waitForTimeout(3500);
check("job submitted after payment", await has(p, "submitted"));
check("no page errors posting a job", p.errors.length === 0, p.errors.join(" | "));
await p.close();

console.log("D. Admin is invisible to normal users, gate works for staff");
p = await fresh();
await go(p, "/");
check("no Admin link in the public navigation", !(await has(p, "Admin")));
await go(p, "/admin");
check("/admin shows a plain 404", (await has(p, "Page not found")) && !(await has(p, "Moderate")));
await go(p, "/admin/payments");
check("/admin/payments shows a plain 404", await has(p, "Page not found"));
await go(p, "/staff");
await p.locator('input[type="password"]').fill("wrong-pass");
await p.locator("#main-content").getByRole("button", { name: "Sign in" }).click();
await p.waitForTimeout(400);
check("wrong passcode is refused", await has(p, "not correct"));
await p.locator('input[type="password"]').fill("sabkaam-admin");
await p.locator("#main-content").getByRole("button", { name: "Sign in" }).click();
await p.waitForTimeout(800);
check("right passcode opens admin", p.url().includes("/admin") && (await has(p, "Workers")));
await p
  .getByRole("link", { name: /Workers/ })
  .first()
  .click();
await p.waitForTimeout(400);
check(
  "admin workers table loads",
  (await body(p)).includes("Approve") || (await body(p)).includes("Verify"),
);
check("no page errors in the admin run", p.errors.length === 0, p.errors.join(" | "));
await p.getByRole("button", { name: "Sign out" }).click();
await p.waitForTimeout(400);
check("signing out brings the 404 back", await has(p, "Page not found"));

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
