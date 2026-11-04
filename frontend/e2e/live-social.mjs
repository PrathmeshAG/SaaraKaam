// Chat, support requests, reviews and reports against a live backend. One person uses the screen, the other the API.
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
const login = async (email) =>
  (
    await call("POST", "/auth/firebase", null, {
      idToken: `dev:${email}:Person ${email.split("@")[0]}`,
    })
  ).body;
const tag = Date.now().toString(36);
const admin = (await call("POST", "/auth/admin", null, { passcode: PASS })).body.token;
const bob = await login(`sbob${tag}@test.in`);
const aliceEmail = `salice${tag}@test.in`;
const alice = await login(aliceEmail);

const browser = await chromium.launch();
const p = await (
  await browser.newContext({ viewport: { width: 1280, height: 900 } })
)
  .newPage()
  .then(noPrompt);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(`${BASE}/welcome`, { waitUntil: "networkidle" });
await p.getByLabel("Email").fill(aliceEmail);
await p.getByLabel("Password").fill("secret123");
await p
  .locator("#main-content")
  .getByRole("button", { name: /^Sign in/ })
  .click();
await p.waitForTimeout(1500);

// Bob messages Alice; she sees it on screen and answers
const conv = await call("POST", "/conversations", bob.token, {
  withUserId: alice.user.id,
  role: "Customer",
  topic: "Tap repair",
});
check("conversation opened by the other side", conv.status === 200, JSON.stringify(conv.body));
await call("POST", `/conversations/${conv.body.id}/messages`, bob.token, {
  id: `m_b${tag}`,
  text: "Hello Alice, can I come at 5?",
});
await p.goto(`${BASE}/messages?c=${encodeURIComponent(conv.body.id)}`, {
  waitUntil: "networkidle",
});
await p.waitForSelector("text=can I come at 5", { timeout: 15000 }).catch(() => {});
check(
  "Alice sees Bob's message on screen",
  (await p.locator("body").innerText()).includes("can I come at 5"),
);
await p.getByRole("textbox").last().fill("Yes, 5 is fine");
await p.keyboard.press("Enter");
await p.waitForTimeout(2500);
const bobSnap = (await call("GET", "/sync?since=0", bob.token)).body.x.social.conversations;
check(
  "Bob receives Alice's reply",
  bobSnap[0]?.messages.some((m) => m.text === "Yes, 5 is fine" && !m.own),
  JSON.stringify(bobSnap),
);
const aliceSnap = (await call("GET", "/sync?since=0", alice.token)).body.x.social.conversations;
check(
  "the thread is the same single conversation",
  aliceSnap.length === 1 && aliceSnap[0].messages.length === 2,
  JSON.stringify(aliceSnap),
);

// Support request from the screen, answered by staff
await p.goto(`${BASE}/support`, { waitUntil: "networkidle" });
await p.locator("#ticket-subject").fill("Refund question");
await p.locator("textarea").first().fill("My booking was cancelled, where is the refund?");
await p.getByRole("button", { name: /Send request/ }).click();
await p.waitForTimeout(2000);
const tk = (await call("GET", "/sync?since=0", alice.token)).body.x.social.tickets;
check(
  "ticket reached the server",
  tk.length === 1 && tk[0].subject === "Refund question",
  JSON.stringify(tk),
);
const dash = (await call("GET", "/admin/data", admin)).body;
check("staff see the ticket", JSON.stringify(dash).includes("Refund question"));
await call("POST", `/admin/tickets/${tk[0].id}/answer`, admin, {
  answer: "Refund sent to your wallet",
});
await p.waitForTimeout(9500);
await p.goto(`${BASE}/support`, { waitUntil: "networkidle" });
await p.waitForTimeout(800);
check(
  "Alice sees the reply on screen",
  (await p.locator("body").innerText()).includes("Refund sent to your wallet"),
);

// Review and report through the API, visible publicly
await call("POST", "/shops/orange-city-cafe/review", alice.token, {
  rating: 5,
  text: "Lovely coffee and quick service",
});
const pub = (await call("GET", "/social/public", null)).body;
check(
  "review is public without the author id",
  pub.reviews.some((r) => r.text.includes("Lovely coffee")) &&
    pub.reviews.every((r) => r.userId === undefined),
);
const rep = await call("POST", "/reports", alice.token, {
  id: `rep_${tag}`,
  targetType: "Listing",
  targetId: "x1",
  targetName: "Dodgy post",
  reason: "Scam",
});
check("report filed", rep.status === 200, JSON.stringify(rep.body));
// Staff screens refresh a part of their data at most every 20 seconds, so wait for it.
let seen = false;
for (let i = 0; i < 14 && !seen; i++) {
  seen = JSON.stringify((await call("GET", "/admin/data", admin)).body).includes("Dodgy post");
  if (!seen) await new Promise((r) => setTimeout(r, 2000));
}
check("staff see the report", seen);
check("no script errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(failures ? `${failures} FAILED` : "All live social checks passed");
process.exit(failures ? 1 : 0);
