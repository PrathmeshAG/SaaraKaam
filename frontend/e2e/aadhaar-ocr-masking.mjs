import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const report = { masked: 0, rejected: 0, cases: [], unmaskedUploads: 0 };
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("request", request => {
    if (["POST", "PUT", "PATCH"].includes(request.method()) && /worker|verification|upload|id-photo/i.test(request.url())) {
      report.unmaskedUploads += 1;
    }
  });
  await page.goto(base, { waitUntil: "networkidle" });
  const result = await page.evaluate(async () => {
    const { createAadhaarMaskDraft, resetAadhaarScanFailures } = await import("/src/lib/id-photo.ts");
    const scenarios = [
      { name: "straight", tilt: 0, brightness: 1, blur: 0 },
      { name: "tilted", tilt: 7, brightness: 1, blur: 0 },
      { name: "dark", tilt: 0, brightness: 0.58, blur: 0 },
      { name: "blurry", tilt: 0, brightness: 1, blur: 2.2 },
    ];
    const outcomes = [];
    for (const scenario of scenarios) {
      resetAadhaarScanFailures();
      const card = document.createElement("canvas");
      card.width = 1200; card.height = 720;
      const ctx = card.getContext("2d");
      if (!ctx) throw new Error("Synthetic canvas unavailable");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, card.width, card.height);
      ctx.save();
      ctx.translate(600, 360);
      ctx.rotate(scenario.tilt * Math.PI / 180);
      ctx.translate(-600, -360);
      ctx.fillStyle = "#f3edda"; ctx.fillRect(70, 70, 1060, 580);
      ctx.strokeStyle = "#8b7854"; ctx.lineWidth = 8; ctx.strokeRect(70, 70, 1060, 580);
      ctx.fillStyle = "#8b7854"; ctx.font = "bold 26px Arial"; ctx.fillText("SYNTHETIC TEST CARD", 125, 160);
      ctx.fillStyle = "#b00020"; ctx.font = "bold 104px Arial";
      ctx.fillText("2369 8765 4327", 125, 490);
      ctx.save();
      ctx.translate(1010, 185);
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = "#174e9b"; ctx.font = "bold 34px Arial";
      ctx.fillText("2369 8765 4327", 0, 0);
      ctx.restore();
      ctx.restore();

      const output = document.createElement("canvas");
      output.width = card.width; output.height = card.height;
      const out = output.getContext("2d");
      if (!out) throw new Error("Synthetic output canvas unavailable");
      out.fillStyle = "#fff"; out.fillRect(0, 0, output.width, output.height);
      out.filter = scenario.blur ? "blur(" + scenario.blur + "px)" : "none";
      out.drawImage(card, 0, 0);
      out.filter = "none";
      if (scenario.brightness < 1) {
        out.fillStyle = "rgba(0,0,0," + (1 - scenario.brightness) + ")";
        out.fillRect(0, 0, output.width, output.height);
      }
      const blob = await new Promise(resolve => output.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Could not encode synthetic test card");
      const file = new File([blob], "synthetic-" + scenario.name + ".png", { type: "image/png" });
      try {
        const draft = await createAadhaarMaskDraft(file);
        if (!draft?.image || draft.last4 !== "4327") throw new Error("Accepted scan did not return masked pixels and expected last four digits");
        const maskedImage = new Image();
        maskedImage.src = draft.image;
        await maskedImage.decode();
        const pixels = document.createElement("canvas");
        pixels.width = maskedImage.naturalWidth; pixels.height = maskedImage.naturalHeight;
        const pixelContext = pixels.getContext("2d", { willReadFrequently: true });
        if (!pixelContext) throw new Error("Masked output pixel context unavailable");
        pixelContext.drawImage(maskedImage, 0, 0);
        const data = pixelContext.getImageData(0, 0, pixels.width, pixels.height).data;
        const blackIn = (left, top, right, bottom) => {
          let count = 0;
          for (let y = Math.max(0, top); y < Math.min(pixels.height, bottom); y += 1) {
            for (let x = Math.max(0, left); x < Math.min(pixels.width, right); x += 1) {
              const i = (y * pixels.width + x) * 4;
              if (data[i] < 24 && data[i + 1] < 24 && data[i + 2] < 24) count += 1;
            }
          }
          return count;
        };
        // The lower horizontal and upper-right vertical duplicate must both have
        // sizeable black word-box masks in the actual encoded output image.
        const largeMaskPixels = blackIn(80, 320, 920, 590);
        const verticalMaskPixels = blackIn(820, 70, 1160, 640);
        if (largeMaskPixels < 1200 || verticalMaskPixels < 500) {
          throw new Error("Pixel audit failed: large=" + largeMaskPixels + ", vertical=" + verticalMaskPixels);
        }
        outcomes.push({ name: scenario.name, status: "masked", largeMaskPixels, verticalMaskPixels });
      } catch (error) {
        if (scenario.name === "straight" || scenario.name === "tilted") {
          throw new Error(scenario.name + " clear synthetic card should be maskable: " + error.message);
        }
        outcomes.push({ name: scenario.name, status: "rejected", reason: error.message });
      }
    }
    return outcomes;
  });
  for (const item of result) {
    if (item.status === "masked") report.masked += 1;
    else report.rejected += 1;
    report.cases.push(item);
  }
  if (report.masked < 2) throw new Error("Clear straight and tilted cards were not both masked.");
  if (report.unmaskedUploads !== 0) throw new Error("An unmasked original image was uploaded.");
  console.log("REAL TESSERACT SYNTHETIC AADHAAR PIXEL AUDIT " + JSON.stringify(report));
} finally {
  await browser.close();
}
