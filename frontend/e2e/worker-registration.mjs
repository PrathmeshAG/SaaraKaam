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
  page.on("console", message => { if (message.type() === "error" && !message.text().includes("navigator.vibrate")) errors.push("console: " + message.text()); });
  await page.goto(base + "/welcome?next=%2Fworker%2Fsetup", { waitUntil: "networkidle" });
  const overlay = page.locator("vite-error-overlay");
  if (await overlay.isVisible()) {
    const detail = await overlay.evaluate(element => element.shadowRoot?.textContent ?? element.textContent ?? "No overlay text");
    throw new Error("Vite runtime error on welcome page: " + detail.slice(0, 4000));
  }
  if (errors.length) throw new Error("Welcome page JS error: " + errors.join(" | "));
  await page.getByRole("button", { name: /Continue in demo mode/i }).click();
  await page.waitForURL("**/worker/setup", { timeout: 15000 });
  await page.locator(".worker-setup-page").waitFor({ state: "visible", timeout: 15000 });
  const work = page.locator('[aria-label="Search and select your work type"]');
  if (!(await work.count())) throw new Error("Work field missing after demo sign-in. URL=" + page.url() + " BODY=" + (await page.locator("body").innerText()).slice(0, 5000));
  const locationDialog = page.getByRole("dialog").filter({ hasText: "Where do you need help?" });
  if (await locationDialog.isVisible().catch(() => false)) {
    await locationDialog.getByRole("button", { name: "Not now, browse without location" }).click();
    await locationDialog.waitFor({ state: "hidden", timeout: 5000 });
  }
  await work.click();
  await page.getByRole("option", { name: "Plumber" }).click();
  if (await page.locator(".worker-setup-stepper li").count() !== 6) throw new Error("Registration must keep exactly six tabs.");
  await page.getByRole("button", { name: /^Next/ }).click();
  if (!(await page.getByText("Enter your date of birth.").isVisible())) throw new Error("Empty Step 1 did not show the DOB error.");
  if (!(await page.getByText("Select at least one job type or add one with Other.").isVisible())) throw new Error("Empty job types were not validated.");
  if (!(await page.getByText("Tell customers about you and your work.").isVisible())) throw new Error("Empty About field was not validated.");
  await page.locator('input[autocomplete="name"]').fill("Test Worker");
  await page.locator('input[type="date"]').fill("1990-01-01");
  await page.getByRole("button", { name: "Leak repair" }).click();
  await page.locator("textarea").fill("I repair taps, pipes and household leaks.");
  if (await page.getByText("Enter your date of birth.").count()) throw new Error("DOB error did not clear after filling.");
  if (await page.getByText("Select at least one job type or add one with Other.").count()) throw new Error("Job type error did not clear after selecting a chip.");
  if (await page.getByText("Tell customers about you and your work.").count()) throw new Error("About error did not clear after filling.");
  await page.getByRole("button", { name: /^Next/ }).click();
  if (!(await page.getByRole("heading", { name: "Your service area" }).isVisible())) throw new Error("Next did not advance after Step 1 was complete.");
  if (errors.length) throw new Error("Worker setup crashed after selecting work: " + errors.join(" | "));
  if (await page.getByText("This page didn't load").count()) throw new Error("Worker setup displayed the page-load error.");
  if (viewport.width < 1024 && await page.locator(".worker-setup-preview").isVisible()) throw new Error("Preview is visible on mobile.");
  if (viewport.width >= 1024 && !(await page.locator(".worker-setup-preview").isVisible())) throw new Error("Preview is hidden on desktop.");
  await context.close();
}
await browser.close();
console.log("Worker setup dropdown passed at mobile and desktop widths.");
