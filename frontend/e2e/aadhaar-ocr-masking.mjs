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
      const largeZones = [];
      ctx.fillStyle = "#b00020"; ctx.font = "bold 104px Arial";
      let largeX = 125;
      for (const group of ["2369", "8765", "4327"]) {
        const width = ctx.measureText(group).width;
        ctx.fillText(group, largeX, 490);
        largeZones.push({ x: largeX, y: 370, width, height: 125 });
        largeX += width + 24;
      }
      const verticalZones = [];
      ctx.save();
      ctx.translate(1010, 185);
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = "#174e9b"; ctx.font = "bold 34px Arial";
      let verticalX = 0;
      for (const group of ["2369", "8765", "4327"]) {
        const width = ctx.measureText(group).width;
        ctx.fillText(group, verticalX, 0);
        verticalZones.push({ x: 1000, y: 185 + verticalX, width: 50, height: width });
        verticalX += width + 10;
      }
      ctx.restore();
      ctx.restore();
      const rotateZone = zone => {
        const radians = scenario.tilt * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
        const corners = [
          [zone.x, zone.y], [zone.x + zone.width, zone.y],
          [zone.x, zone.y + zone.height], [zone.x + zone.width, zone.y + zone.height],
        ].map(([x, y]) => {
          const dx = x - 600, dy = y - 360;
          return { x: cos * dx - sin * dy + 600, y: sin * dx + cos * dy + 360 };
        });
        const xs = corners.map(point => point.x), ys = corners.map(point => point.y);
        const left = Math.floor(Math.min(...xs)), top = Math.floor(Math.min(...ys));
        return { x: left, y: top, width: Math.ceil(Math.max(...xs)) - left, height: Math.ceil(Math.max(...ys)) - top };
      };
      const expectedZones = { large: largeZones.map(rotateZone), vertical: verticalZones.map(rotateZone) };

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
      if (scenario.name === "straight") {
        const { createWorker, OEM } = await import("tesseract.js");
        const diagnosticWorker = await createWorker("eng", OEM.LSTM_ONLY, {
          workerPath: "/ocr/worker.min.js", corePath: "/ocr/core", langPath: "/ocr/lang", gzip: true,
        });
        const diagnostic = await diagnosticWorker.recognize(output, {}, { blocks: true, text: true });
        console.log("STRAIGHT RAW TESSERACT DIAGNOSTIC " + JSON.stringify({
          text: diagnostic.data.text,
          words: (diagnostic.data.words ?? []).map(word => ({ text: word.text, confidence: word.confidence, bbox: word.bbox })),
        }));
        await diagnosticWorker.terminate();
      }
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
        const countColor = (zone, color) => {
          let count = 0;
          for (let y = Math.max(0, Math.floor(zone.y)); y < Math.min(pixels.height, Math.ceil(zone.y + zone.height)); y += 1) {
            for (let x = Math.max(0, Math.floor(zone.x)); x < Math.min(pixels.width, Math.ceil(zone.x + zone.width)); x += 1) {
              const i = (y * pixels.width + x) * 4, red = data[i], green = data[i + 1], blue = data[i + 2];
              if (color === "red" ? red > 55 && red > green * 1.6 && red > blue * 1.3 : blue > 55 && blue > red * 1.4 && blue > green * 1.15) count += 1;
            }
          }
          return count;
        };
        const largeMasked = expectedZones.large.slice(0, 2).map(zone => countColor(zone, "red"));
        const largeLast4 = countColor(expectedZones.large[2], "red");
        const verticalMasked = expectedZones.vertical.slice(0, 2).map(zone => countColor(zone, "blue"));
        const verticalLast4 = countColor(expectedZones.vertical[2], "blue");
        if (largeMasked.some(count => count > 0) || verticalMasked.some(count => count > 0) || largeLast4 < 20 || verticalLast4 < 10) {
          throw new Error("Pixel audit failed: largeFirst8=" + largeMasked.join(",") + ", largeLast4=" + largeLast4 + ", verticalFirst8=" + verticalMasked.join(",") + ", verticalLast4=" + verticalLast4);
        }
        outcomes.push({ name: scenario.name, status: "masked", largeFirst8ResidualColor: largeMasked, largeLast4ColorPixels: largeLast4, verticalFirst8ResidualColor: verticalMasked, verticalLast4ColorPixels: verticalLast4 });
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
