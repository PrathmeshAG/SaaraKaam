import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p1sAAAAASUVORK5CYII=", "base64");

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const context = await browser.newContext({ viewport });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 21.1458, longitude: 79.0882 });
  await context.addInitScript(() => {
    sessionStorage.setItem("saarakaam:service-categories:v1", JSON.stringify({
      at: Date.now(),
      items: [{ id: "cat-plumber", slug: "plumber", name: "Plumber", group: "Home", keywords: ["plumbing"], popular: true, order: 1, active: true, pricingLike: "plumber", jobTypes: ["Leak repair", "Tap fitting"] }]
    }));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(15000);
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

  // First-time visitors see the genuine location prompt. Use its visible opt-out.
  const locationDialog = page.locator('[role="dialog"][data-state="open"]').filter({ hasText: "Where do you need help?" });
  if (await locationDialog.count()) {
    await locationDialog.locator("button", { hasText: "Not now, browse without location" }).click();
    await locationDialog.waitFor({ state: "hidden", timeout: 5000 });
  }

  const work = page.locator('[aria-label="Search and select your work type"]');
  if (!(await work.count())) throw new Error("Work field missing after demo sign-in. URL=" + page.url());
  await work.click();
  await page.getByRole("option", { name: "Plumber" }).click();
  if (await page.locator(".worker-setup-stepper li").count() !== 6) throw new Error("Registration must keep exactly six tabs.");

  // Step 1: personal details, including the empty-state validation.
  await page.getByRole("button", { name: /^Next/ }).click();
  for (const message of ["Enter your date of birth.", "Select at least one job type or add one with Other.", "Tell customers about you and your work."]) {
    if (!(await page.getByText(message).isVisible())) throw new Error("Step 1 required validation missing: " + message);
  }
  await page.locator('input[autocomplete="name"]').fill("Playwright Test Worker");
  await page.locator('input[type="date"]').fill("1990-01-01");
  await page.getByRole("button", { name: "Leak repair" }).click();
  await page.locator("textarea").fill("I repair taps, pipes and household leaks.");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("heading", { name: "Your location" }).waitFor({ state: "visible" });

  // Step 2: empty location is blocked; then pin the worker's home location.
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByText("Choose your location and place the pin.").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Use my current location" }).click();
  // GPS supplies only the pin; city and area are explicit user-entered profile text.
  await page.getByLabel("City / town").fill("Nagpur");
  await page.getByLabel("Area / locality").fill("Dharampeth");
  await page.getByLabel(/I confirm the area and city text above/).check();
  await page.getByRole("button", { name: "10 km" }).click();
  await page.getByRole("radio", { name: /Only in my city/ }).check();
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("heading", { name: "Pricing" }).waitFor({ state: "visible" });

  // Step 3: starting price, day rate, price tier and hours.
  await page.getByRole("button", { name: "+ Add full-day rate" }).click();
  await page.locator('[data-worker-field="dayRate"] input').fill("1500");
  await page.getByRole("button", { name: "+ Add another price" }).click(); // expand the required price-tier section
  await page.getByRole("button", { name: "+ Add another price" }).click(); // add the first tier
  await page.getByLabel("Price 1 name").fill("Tap repair");
  await page.getByLabel("Price 1 amount").fill("300");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("heading", { name: "Your numbers" }).waitFor({ state: "visible" });

  // Step 4: phone and WhatsApp.
  const phoneInputs = page.locator(".phone-input input");
  await phoneInputs.first().fill("9876543210");
  await phoneInputs.nth(1).fill("9876543210");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByText("Government ID (required)").waitFor({ state: "visible" });

  // Step 5: synthetic test ID and images, all confined to this local browser context.
  await page.getByLabel("ID type").selectOption({ label: "Passport" });
  await page.getByPlaceholder("K1234567").fill("K1234567");
  await page.locator("#id-photo").setInputFiles({ name: "test-id.png", mimeType: "image/png", buffer: image });
  await page.locator("#photo-input").setInputFiles({ name: "test-profile.png", mimeType: "image/png", buffer: image });
  await page.locator('input[type="file"]').nth(2).setInputFiles({ name: "test-work.png", mimeType: "image/png", buffer: image });
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("heading", { name: /You're almost ready to get discovered/ }).waitFor({ state: "visible" });

  // Step 6: review, verify responsive preview, and submit in demo mode.
  if (viewport.width < 1024 && await page.locator(".worker-setup-preview").isVisible()) throw new Error("Preview is visible on mobile.");
  if (viewport.width >= 1024 && !(await page.locator(".worker-setup-preview").isVisible())) throw new Error("Preview is hidden on laptop.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.waitForURL("**/worker", { timeout: 20000 });

  if (errors.length) throw new Error("Worker registration JS errors: " + errors.join(" | "));
  if (await page.getByText("This page didn't load").count()) throw new Error("Worker setup displayed the page-load error.");
  console.log(`Six-step registration and Submit passed at ${viewport.width}px width.`);
  await context.close();
}
} finally {
  await browser.close();
}
