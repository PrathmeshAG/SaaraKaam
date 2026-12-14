import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
try {
const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p1sAAAAASUVORK5CYII=", "base64");

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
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
  if (await page.locator(".worker-setup-stepper li").count() !== 5) throw new Error("Registration must show exactly five tabs.");

  // Step 1: personal details, including the empty-state validation.
  await page.getByRole("button", { name: /^Next/ }).click();
  for (const message of ["Enter your date of birth.", "Enter a 10-digit mobile number starting with 6–9.", "Enter a valid WhatsApp number.", "Select at least one job type or add one with Other.", "Tell customers about you and your work."]) {
    if (!(await page.getByText(message).isVisible())) throw new Error("Step 1 required validation missing: " + message);
  }
  await page.locator('input[autocomplete="name"]').fill("Playwright Test Worker");
  await page.locator('input[type="date"]').fill("1990-01-01");
  const stepOnePhones = page.locator(".phone-input input");
  await stepOnePhones.nth(0).fill("9876543210");
  await stepOnePhones.nth(1).fill("9876543210");
  await page.getByRole("button", { name: "Leak repair" }).click();
  await page.locator("textarea").fill("I repair taps, pipes and household leaks.");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("heading", { name: "Your location" }).waitFor({ state: "visible" });

  // Step 2: empty location is blocked; then pin the worker's home location.
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByText("Choose or confirm your location pin.").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Use my current location" }).click();
  // GPS supplies only the pin; city and area are explicit user-entered profile text.
  await page.getByLabel("City / town").fill("Nagpur");
  await page.getByLabel("Area / locality").fill("Dharampeth");
  await page.getByLabel(/I confirm the area and city text above/).check();
  await page.getByRole("button", { name: "10 km" }).click();
  await page.getByRole("radio", { name: /Only in my city/ }).check();
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("heading", { name: "Pricing" }).waitFor({ state: "visible" });

  // Step 3: only the starting price is editable; legacy full-day/extra prices are hidden.
  if (await page.getByRole("button", { name: /Add full-day rate|Add another price/ }).count())
    throw new Error("Legacy full-day or extra-price controls are still visible.");
  if (await page.getByText("Mohallas you go to in").count() || await page.getByLabel("Add your own mohalla or area").count())
    throw new Error("Legacy mohalla controls are still visible.");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByLabel("Choose ID type").waitFor({ state: "visible", timeout: 20000 });

  // Step 4: synthetic test ID and images, all confined to this local browser context.
  await page.getByLabel("Choose ID type").click();
  await page.getByRole("option", { name: "Aadhaar" }).click();
  await page.getByPlaceholder("1234").fill("1234");
  await page.locator("#id-photo").setInputFiles({ name: "dummy-aadhaar-front.png", mimeType: "image/png", buffer: image });
  await page.getByRole("button", { name: "Confirm masked photo" }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Confirm masked photo" }).click();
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

  // Contact preferences are editable on dashboard Settings and retain saved choices.
  await page.locator(".worker-dash-tabs").getByRole("button", { name: "Settings" }).click();
  const callSwitch = page.getByRole("switch", { name: "Phone call" });
  const whatsappSwitch = page.getByRole("switch", { name: "WhatsApp" });
  if (!(await callSwitch.isChecked()) || !(await whatsappSwitch.isChecked())) throw new Error("New workers must start with both contact methods enabled.");
  await callSwitch.click();
  await page.getByRole("button", { name: "Save contact settings" }).click();
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".worker-dash-tabs").getByRole("button", { name: "Settings" }).click();
  if (await page.getByRole("switch", { name: "Phone call" }).isChecked()) throw new Error("Saved phone-call preference did not persist.");

  // Re-open the saved worker to cover the existing-profile edit path as well.
  await page.goto(base + "/worker/setup", { waitUntil: "networkidle" });
  await page.locator(".worker-setup-page").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(() => (document.querySelector('input[autocomplete="name"]')?.value ?? "").includes("Playwright Test Worker"), null, { timeout: 15000 });
  if (!(await page.locator('input[autocomplete="name"]').inputValue()).includes("Playwright Test Worker"))
    throw new Error("Saved worker details did not load in edit mode. URL=" + page.url());
  if (await page.locator(".worker-setup-stepper li").count() !== 5) throw new Error("Edit mode must show five steps.");
  const editPhones = page.locator(".phone-input input");
  if (await editPhones.nth(0).inputValue() !== "9876543210" || await editPhones.nth(1).inputValue() !== "9876543210")
    throw new Error("Saved phone and WhatsApp numbers did not load in Step 1.");
  if (await page.getByRole("button", { name: /Add full-day rate|Add another price/ }).count())
    throw new Error("Legacy pricing controls reappeared while editing an existing worker.");
  if (viewport.width >= 1024 && await page.getByText("Location not specified").count())
    throw new Error("The edit preview did not reuse the saved Step 2 location.");

  if (errors.length) throw new Error("Worker registration/edit JS errors: " + errors.join(" | "));
  if (await page.getByText("This page didn't load").count()) throw new Error("Worker setup displayed the page-load error.");
  console.log(`Five-step registration, Settings and existing-worker edit passed at ${viewport.width}px width.`);
  await context.close();
}
} finally {
  await browser.close();
}
