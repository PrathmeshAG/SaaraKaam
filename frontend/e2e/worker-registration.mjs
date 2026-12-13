import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(() => {
    sessionStorage.setItem("saarakaam:service-categories:v1", JSON.stringify({
      at: Date.now(),
      items: [{ id: "cat-plumber", slug: "plumber", name: "Plumber", group: "Home", keywords: ["plumbing"], popular: true, order: 1, active: true, pricingLike: "plumber", jobTypes: ["Leak repair", "Tap fitting"] }]
    }));
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base + "/welcome?next=%2Fworker%2Fsetup", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Continue in demo mode/i }).click();
  await page.waitForTimeout(250);
  await page.goto(base + "/worker/setup", { waitUntil: "networkidle" });
  const work = page.getByRole("combobox", { name: "Search and select your work type" });
  await work.click();
  await page.getByRole("option", { name: "Plumber" }).click();
  if (errors.length) throw new Error("Worker setup crashed after selecting work: " + errors.join(" | "));
  if (await page.getByText("This page didn't load").count()) throw new Error("Worker setup displayed the page-load error.");
  if (viewport.width < 1024 && await page.locator(".worker-setup-preview").isVisible()) throw new Error("Preview is visible on mobile.");
  if (viewport.width >= 1024 && !(await page.locator(".worker-setup-preview").isVisible())) throw new Error("Preview is hidden on desktop.");
  await context.close();
}
await browser.close();
console.log("Worker setup dropdown passed at mobile and desktop widths.");
