import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const report = { total: 12, masked: 0, rejected: 0, cases: [], imageUploadRequestsObserved: 0, uploadPathExercised: false };
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("request", request => {
    if (["POST", "PUT", "PATCH"].includes(request.method()) && /worker|verification|upload|id-photo/i.test(request.url())) {
      report.imageUploadRequestsObserved += 1;
    }
  });
  await page.goto(base, { waitUntil: "networkidle" });
  const result = await page.evaluate(async () => {
    const { createAadhaarMaskDraft, resetAadhaarScanFailures } = await import("/src/lib/id-photo.ts");
    const scenarios = [
      { name: "sans-40", font: "Arial", size: 40, clear: true },
      { name: "serif-52", font: "Georgia", size: 52, clear: true },
      { name: "mono-78", font: "Courier New", size: 78, clear: true },
      { name: "serif-104", font: "Georgia", size: 104, clear: true },
      { name: "sans-104", font: "Arial", size: 104, clear: true },
      { name: "mono-40", font: "Courier New", size: 40, clear: true },
      { name: "tilted-7deg", font: "Arial", size: 78, tilt: 7, clear: true },
      { name: "upside-down", font: "Georgia", size: 78, rotation: 180, clear: true },
      { name: "small-image", font: "Arial", size: 40, width: 600, height: 360, clear: true },
      { name: "noisy", font: "Courier New", size: 78, noise: true },
      { name: "jpeg-low-quality", font: "Georgia", size: 78, jpegQuality: 0.24 },
      { name: "dark-blurred", font: "Arial", size: 52, brightness: 0.62, blur: 1.2 },
    ];
    const outcomes = [];
    for (const scenario of scenarios) {
      resetAadhaarScanFailures();
      const width = scenario.width ?? 1200, height = scenario.height ?? 720;
      const factor = width / 1200;
      const card = document.createElement("canvas");
      card.width = width; card.height = height;
      const ctx = card.getContext("2d");
      if (!ctx) throw new Error("Synthetic canvas unavailable");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height);
      const angle = (scenario.tilt ?? 0) + (scenario.rotation ?? 0);
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(angle * Math.PI / 180);
      ctx.translate(-width / 2, -height / 2);
      ctx.fillStyle = "#f3edda"; ctx.fillRect(35 * factor, 35 * factor, 1130 * factor, 650 * factor);
      ctx.strokeStyle = "#8b7854"; ctx.lineWidth = 8 * factor; ctx.strokeRect(35 * factor, 35 * factor, 1130 * factor, 650 * factor);
      ctx.fillStyle = "#8b7854"; ctx.font = "bold " + (26 * factor) + "px Arial";
      ctx.fillText("SYNTHETIC TEST CARD", 85 * factor, 115 * factor);
      ctx.fillStyle = "#343434";
      ctx.font = "24px Arial";
      ctx.fillText("DATE OF BIRTH: 14/08/2002", 85 * factor, 205 * factor);
      ctx.fillText("ISSUE DATE: 22/03/2021", 85 * factor, 265 * factor);
      const zones = [];
      ctx.fillStyle = "#b00020";
      ctx.font = "bold " + (scenario.size * factor) + "px " + scenario.font;
      let x = 90 * factor;
      for (const group of ["2369", "8765", "4327"]) {
        const textWidth = ctx.measureText(group).width;
        ctx.fillText(group, x, 490 * factor);
        zones.push({ x, y: 370 * factor, width: textWidth, height: 130 * factor });
        x += textWidth + 24 * factor;
      }
      ctx.restore();
      const rotateZone = zone => {
        const radians = angle * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
        const corners = [
          [zone.x, zone.y], [zone.x + zone.width, zone.y],
          [zone.x, zone.y + zone.height], [zone.x + zone.width, zone.y + zone.height],
        ].map(([px, py]) => {
          const dx = px - width / 2, dy = py - height / 2;
          return { x: cos * dx - sin * dy + width / 2, y: sin * dx + cos * dy + height / 2 };
        });
        const xs = corners.map(point => point.x), ys = corners.map(point => point.y);
        const left = Math.floor(Math.min(...xs)), top = Math.floor(Math.min(...ys));
        return { x: left, y: top, width: Math.ceil(Math.max(...xs)) - left, height: Math.ceil(Math.max(...ys)) - top };
      };
      const expectedZones = zones.map(rotateZone);
      const output = document.createElement("canvas");
      output.width = width; output.height = height;
      const out = output.getContext("2d");
      if (!out) throw new Error("Synthetic output canvas unavailable");
      out.filter = scenario.blur ? "blur(" + scenario.blur + "px)" : "none";
      out.drawImage(card, 0, 0);
      out.filter = "none";
      if (scenario.brightness && scenario.brightness < 1) {
        out.fillStyle = "rgba(0,0,0," + (1 - scenario.brightness) + ")";
        out.fillRect(0, 0, width, height);
      }
      if (scenario.noise) {
        const image = out.getImageData(0, 0, width, height);
        for (let i = 0; i < image.data.length; i += 4) {
          const n = ((i * 17 + 31) % 29) - 14;
          image.data[i] = Math.max(0, Math.min(255, image.data[i] + n));
          image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + n));
          image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + n));
        }
        out.putImageData(image, 0, 0);
      }
      const mime = scenario.jpegQuality ? "image/jpeg" : "image/png";
      const blob = await new Promise(resolve => output.toBlob(resolve, mime, scenario.jpegQuality ?? 0.92));
      if (!blob) throw new Error("Could not encode synthetic test card");
      const file = new File([blob], "synthetic-" + scenario.name + (mime === "image/jpeg" ? ".jpg" : ".png"), { type: mime });
      const diagnostics = [];
      try {
        const draft = await createAadhaarMaskDraft(file, undefined, diagnostic => diagnostics.push(diagnostic));
        if (!draft?.image || draft.last4 !== "4327") throw new Error("Accepted scan returned invalid masked output");
        const maskedImage = new Image();
        maskedImage.src = draft.image;
        await maskedImage.decode();
        const pixels = document.createElement("canvas");
        pixels.width = maskedImage.naturalWidth; pixels.height = maskedImage.naturalHeight;
        const pixelContext = pixels.getContext("2d", { willReadFrequently: true });
        if (!pixelContext) throw new Error("Masked output pixel context unavailable");
        pixelContext.drawImage(maskedImage, 0, 0);
        const data = pixelContext.getImageData(0, 0, pixels.width, pixels.height).data;
        const redPixels = zone => {
          let count = 0;
          for (let py = Math.max(0, Math.floor(zone.y)); py < Math.min(pixels.height, Math.ceil(zone.y + zone.height)); py++) {
            for (let px = Math.max(0, Math.floor(zone.x)); px < Math.min(pixels.width, Math.ceil(zone.x + zone.width)); px++) {
              const i = (py * pixels.width + px) * 4;
              if (data[i] > 55 && data[i] > data[i + 1] * 1.6 && data[i] > data[i + 2] * 1.3) count++;
            }
          }
          return count;
        };
        const firstEightResidual = expectedZones.slice(0, 2).map(redPixels);
        const lastFourPixels = redPixels(expectedZones[2]);
        if (firstEightResidual.some(count => count > 0) || lastFourPixels < 8) {
          throw new Error("Pixel audit failed: first8=" + firstEightResidual.join(",") + ", last4=" + lastFourPixels);
        }
        outcomes.push({ name: scenario.name, status: "masked", firstEightResidual, lastFourPixels, diagnostics });
      } catch (error) {
        if (scenario.clear) throw new Error("Clear card " + scenario.name + " was rejected or leaked: " + error.message + "; OCR=" + JSON.stringify(diagnostics));
        outcomes.push({ name: scenario.name, status: "rejected", reason: error.message, diagnostics });
      }
    }
    return outcomes;
  });
  for (const item of result) {
    if (item.status === "masked") report.masked++;
    else report.rejected++;
    report.cases.push(item);
  }
  if (report.masked < 8) throw new Error("Fewer than 8/9 clear synthetic cards were masked.");
  if (report.imageUploadRequestsObserved !== 0) throw new Error("The local-only OCR audit unexpectedly issued an image upload request.");
  report.note = "Local masked-draft audit only; upload endpoint is not invoked by this synthetic test.";
  console.log("REAL TESSERACT 12-CARD AADHAAR AUDIT " + JSON.stringify(report));
} finally {
  await browser.close();
}
