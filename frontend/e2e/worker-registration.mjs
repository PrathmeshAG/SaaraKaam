import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";

const base = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
try {

const viewports = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];

for (const viewport of viewports) {
  const context = await browser.newContext({ viewport });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 21.1458, longitude: 79.0882 });
  await context.addInitScript(() => {
    const media = navigator.mediaDevices;
    if (media) {
      const getUserMedia = media.getUserMedia.bind(media);
      media.getUserMedia = async (constraints) => {
        if (constraints?.video?.facingMode?.exact !== "user") throw new Error("Front camera required");
        const canvas = document.createElement("canvas"); canvas.width = 160; canvas.height = 160;
        const ctx = canvas.getContext("2d"); if (ctx) { ctx.fillStyle = "#c98f70"; ctx.fillRect(0,0,160,160); }
        return canvas.captureStream(10);
      };
      void getUserMedia;
    }
    sessionStorage.setItem("saarakaam:service-categories:v1", JSON.stringify({
      at: Date.now(),
      items: [{ id: "cat-plumber", slug: "plumber", name: "Plumber", group: "Home", keywords: ["plumbing"], popular: true, order: 1, active: true, pricingLike: "plumber", jobTypes: ["Leak repair", "Tap fitting"] }]
    }));
  });
  const page = await context.newPage();
  // A test pattern has no face. Serve an empty detector so the app takes its "face check unavailable" path.
  await page.route("**/vendor/face-api-*", route => route.fulfill({ contentType: "text/javascript", body: "" }));
  // The default fake camera has no face and can fail the light/blur checks, so feed a steady test pattern.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas"); canvas.width = 640; canvas.height = 480;
      const ctx = canvas.getContext("2d");
      const draw = () => {
        for (let y = 0; y < 480; y += 16) for (let x = 0; x < 640; x += 16) {
          ctx.fillStyle = (x + y) % 32 ? "#505050" : "#c8c8c8"; ctx.fillRect(x, y, 16, 16);
        }
      };
      draw(); setInterval(draw, 100);
      return canvas.captureStream(10);
    };
  });
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error" && !message.text().includes("navigator.vibrate") && !message.text().startsWith("Estimating resolution as")) errors.push("console: " + message.text()); });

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
  if (await page.locator(".worker-setup-stepper li").count() !== 5) throw new Error("Registration must keep exactly five tabs.");

  // Step 1: personal details, including the empty-state validation.
  await page.getByRole("button", { name: /^Next/ }).click();
  for (const message of ["Enter your date of birth.", "Select at least one job type or add one with Other.", "Tell customers about you and your work."]) {
    if (!(await page.getByText(message).isVisible())) throw new Error("Step 1 required validation missing: " + message);
  }
  await page.locator('input[autocomplete="name"]').fill("Playwright Test Worker");
  await page.locator('input[type="date"]').fill("1990-01-01");
  // Work types live in a drop-down: tick one, check its chip, then close the list.
  const workTypes = page.locator("summary", { hasText: "Select work types" });
  await workTypes.click();
  await page.getByRole("checkbox", { name: /Leak repair/ }).check();
  await page.getByRole("button", { name: "Remove Leak repair" }).waitFor({ state: "visible" });
  await workTypes.click();
  await page.locator("textarea").fill("I repair taps, pipes and household leaks.");
  const phoneInputs = page.locator(".phone-input input");
  await phoneInputs.first().fill("9876543210");
  await phoneInputs.nth(1).fill("9876543210");
  await page.getByRole("button", { name: /^Next/ }).click();
  try {
    await page.getByRole("heading", { name: "Your location" }).waitFor({ state: "visible" });
  } catch (error) {
    if (viewport.width >= 1024) {
      const nextButtons = await page.getByRole("button", { name: /^Next/ }).evaluateAll(buttons =>
        buttons.map(button => ({ text: button.textContent?.trim() ?? "", disabled: button.disabled, ariaDisabled: button.getAttribute("aria-disabled") }))
      );
      const validationMessages = await page.locator('[role="alert"], [aria-live="assertive"], [data-sonner-toast]').allTextContents();
      const diagnostics = {
        viewport,
        url: page.url(),
        headingVisible: await page.getByRole("heading", { name: "Your location" }).isVisible().catch(() => false),
        validationMessages,
        nextButtons,
        consoleAndPageErrors: errors,
        bodyText: (await page.locator("body").innerText().catch(() => "")).slice(0, 12000),
        timeout: error.message
      };
      try {
        await page.screenshot({ path: "/tmp/worker-registration-desktop-location-timeout.png", fullPage: true });
      } catch (screenshotError) {
        diagnostics.screenshotError = screenshotError.message;
      }
      await writeFile("/tmp/worker-registration-desktop-location-diagnostics.json", JSON.stringify(diagnostics, null, 2));
      console.error("DESKTOP LOCATION FAILURE DIAGNOSTICS " + JSON.stringify(diagnostics));
    }
    throw error;
  }

  // Step 2: empty location is blocked; then pin the worker's home location.
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByText("Choose or confirm your location pin.").waitFor({ state: "visible" });
  // Select the city first; changing it resets pin confirmation.
  await page.getByLabel("Your city").selectOption("Nagpur");
  await page.getByRole("button", { name: "Use my current location" }).click();
  // GPS supplies the pin; city and area are explicit user-entered profile text.
  await page.getByRole("button", { name: "10 km" }).click();
  await page.getByRole("radio", { name: /Only in my city/ }).check();
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("heading", { name: "Pricing" }).waitFor({ state: "visible" });

  // Step 3: only the starting price is editable; legacy full-day/extra prices are hidden.
  await page.getByLabel(/Starting price/).fill("450");
  if (await page.getByRole("button", { name: /Add full-day rate|Add another price/ }).count())
    throw new Error("Legacy full-day or extra-price controls are still visible.");
  if (await page.getByText("Mohallas you go to in").count() || await page.getByLabel("Add your own mohalla or area").count())
    throw new Error("Legacy mohalla controls are still visible.");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByLabel("ID type").waitFor({ state: "visible", timeout: 20000 });

  // Step 4: local OCR and masking use a synthetic test image only.
  const synthetic = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 700;
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Canvas unavailable");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 1200, 700);
    ctx.fillStyle = "#111"; ctx.font = "bold 72px Arial"; ctx.fillText("2369 8765 4327", 90, 390);
    ctx.font = "30px Arial"; ctx.fillText("Synthetic test identity card — not a real Aadhaar", 90, 500);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const image = Buffer.from(synthetic, "base64");
  await page.locator("#id-photo").setInputFiles({ name: "synthetic-test-id.png", mimeType: "image/png", buffer: image });
  // The card is cropped first, then the auto mask is shown for review.
  await page.getByRole("button", { name: "Card use karein" }).click();
  await page.waitForFunction(() => {
    const value = document.querySelector('input[aria-label="Last 4 Aadhaar digits"]')?.value;
    const problem = [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent ?? "").join(" ");
    return value === "4327" || problem.includes("Auto mask nahi hua") || problem.includes("Card seedha") || problem.includes("Support se contact") || problem.includes("Could not process");
  }, null, { timeout: 60000 });
  const detectedLast4 = await page.locator('input[aria-label="Last 4 Aadhaar digits"]').inputValue();
  if (detectedLast4 !== "4327") {
    const problem = await page.locator('[role="alert"]').allTextContents();
    throw new Error("Synthetic Aadhaar OCR did not detect the test number. Last4=" + detectedLast4 + "; messages=" + problem.join(" | "));
  }
  await page.getByRole("button", { name: "Sab chhupa hai, aage badhein" }).click();
  await page.getByAltText("Masked ID photo preview").waitFor({ state: "visible", timeout: 15000 });
  await page.locator("#photo-input").setInputFiles({ name: "test-profile.png", mimeType: "image/png", buffer: image });
  // Work photos are optional; continue without adding one.
  await page.getByRole("button", { name: "Open front camera" }).click();
  await page.locator("video").waitFor({ state: "visible" });
  await page.waitForFunction(() => Boolean(document.querySelector("video")?.videoWidth));
  await page.getByRole("button", { name: "Capture selfie" }).click();
  await page.getByLabel(/I consent to SaaraKaam using this live selfie/).check();
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("heading", { name: /You're almost ready to get discovered/ }).waitFor({ state: "visible" });

  // Step 5: review, verify responsive preview, and submit in demo mode.
  if (viewport.width < 1024 && await page.locator(".worker-setup-preview").isVisible()) throw new Error("Preview is visible on mobile.");
  if (viewport.width >= 1024 && !(await page.locator(".worker-setup-preview").isVisible())) throw new Error("Preview is hidden on laptop.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.waitForURL("**/worker", { timeout: 20000 });

  // Re-open the saved worker to cover the existing-profile edit path as well.
  await page.goto(base + "/worker/setup", { waitUntil: "networkidle" });
  await page.locator(".worker-setup-page").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(() => (document.querySelector('input[autocomplete="name"]')?.value ?? "").includes("Playwright Test Worker"), null, { timeout: 15000 });
  if (!(await page.locator('input[autocomplete="name"]').inputValue()).includes("Playwright Test Worker"))
    throw new Error("Saved worker details did not load in edit mode. URL=" + page.url());
  if (await page.getByRole("button", { name: /Add full-day rate|Add another price/ }).count())
    throw new Error("Legacy pricing controls reappeared while editing an existing worker.");
  if (viewport.width >= 1024 && await page.getByText("Location not specified").count())
    throw new Error("The edit preview did not reuse the saved Step 2 location.");

  if (errors.length) throw new Error("Worker registration/edit JS errors: " + errors.join(" | "));
  if (await page.getByText("This page didn't load").count()) throw new Error("Worker setup displayed the page-load error.");
  console.log(`Five-step registration and existing-worker edit passed at ${viewport.width}px width.`);
  await context.close();
}
} finally {
  await browser.close();
}
