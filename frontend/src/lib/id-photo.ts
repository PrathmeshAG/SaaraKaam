import { verhoeffValid } from "@/lib/govid";
export const MAX_ID_PHOTO_BYTES = 400_000;
const MAX_PICKED_BYTES = 20_000_000;
const FAILURE = "Card seedha rakho, achhi roshni mein dobara photo lo.";
const SUPPORT = "Support se contact karo";
type Box = { x: number; y: number; width: number; height: number };
type OcrLine = { text?: string; confidence?: number; bbox?: { x0: number; y0: number; x1: number; y1: number } };
type OcrBlock = { paragraphs?: { lines?: OcrLine[] }[] };
type OcrWorker = { recognize(image: HTMLCanvasElement, options?: Record<string, unknown>, output?: Record<string, unknown>): Promise<{ data: { blocks?: OcrBlock[] | null; lines?: OcrLine[] } }> };
let workerPromise: Promise<OcrWorker> | null = null;
let progressHandler: ((progress: number) => void) | undefined;
let failures = 0;
const loadImage = (file: File) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(file), image = new Image();
  image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
  image.onerror = () => { URL.revokeObjectURL(url); reject(new Error(FAILURE)); };
  image.src = url;
});
const byteSize = (url: string) => Math.floor(((url.length - url.indexOf(",") - 1) * 3) / 4);
function encode(canvas: HTMLCanvasElement) {
  for (const quality of [.84, .76, .68, .58, .48]) { const url = canvas.toDataURL("image/jpeg", quality); if (byteSize(url) <= MAX_ID_PHOTO_BYTES) return url; }
  return "";
}
function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error(FAILURE);
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}
async function getWorker(onProgress?: (progress: number) => void): Promise<OcrWorker> {
  progressHandler = onProgress;
  if (!workerPromise) workerPromise = (async () => {
    const { createWorker, OEM } = await import("tesseract.js");
    return await createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: "/ocr/worker.min.js", corePath: "/ocr/core", langPath: "/ocr/lang",
      gzip: true, cacheMethod: "write",
      logger: (m: { status?: string; progress?: number }) => { if (m.status === "recognizing text") progressHandler?.(Math.round((m.progress ?? 0) * 100)); },
    }) as unknown as OcrWorker;
  })().catch(error => { workerPromise = null; throw error; });
  return workerPromise;
}
function makeRotated(image: HTMLImageElement, degrees: number) {
  const radians = degrees * Math.PI / 180, scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const w = Math.max(1, Math.round(image.naturalWidth * scale)), h = Math.max(1, Math.round(image.naturalHeight * scale));
  const swap = Math.abs(degrees) === 90 || Math.abs(degrees) === 270;
  const { canvas, ctx } = makeCanvas(swap ? h : w, swap ? w : h);
  ctx.translate(canvas.width / 2, canvas.height / 2); ctx.rotate(radians);
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
  return canvas;
}
function bounds(line: OcrLine, width: number, height: number): Box | null {
  if (!line.bbox) return null;
  const x = Math.max(0, line.bbox.x0), y = Math.max(0, line.bbox.y0);
  const right = Math.min(width, line.bbox.x1), bottom = Math.min(height, line.bbox.y1);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}
function black(ctx: CanvasRenderingContext2D, box: Box) {
  ctx.fillStyle = "#000"; ctx.fillRect(Math.floor(box.x), Math.floor(box.y), Math.ceil(box.width), Math.ceil(box.height));
}
function findValid(lines: OcrLine[]) {
  const hits: { line: OcrLine; digits: string }[] = [];
  for (const line of lines) {
    const digits = (line.text ?? "").replace(/\D/g, "");
    for (const match of digits.match(/[2-9]\d{11}/g) ?? []) if (verhoeffValid(match)) hits.push({ line, digits: match });
  }
  return hits;
}
async function inspect(canvas: HTMLCanvasElement, worker: OcrWorker) {
  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  const lines = data.blocks?.flatMap(block => block.paragraphs?.flatMap(paragraph => paragraph.lines ?? []) ?? []) ?? data.lines ?? [], hits = findValid(lines);
  if (hits.length !== 1) return null;
  const hit = hits[0]!, box = bounds(hit.line, canvas.width, canvas.height);
  if (!box || (hit.line.confidence ?? 0) < 55) return null;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const text = hit.line.text ?? "", positions = [...text].map((char, index) => /\d/.test(char) ? index : -1).filter(index => index >= 0);
  if (positions.length < 12) return null;
  const charWidth = box.width / Math.max(1, text.length), maskStart = positions[0]!, maskEnd = positions[7]! + 1;
  black(ctx, { x: Math.max(0, box.x + maskStart * charWidth - 3), y: Math.max(0, box.y - box.height * .18), width: Math.min(canvas.width - box.x, (maskEnd - maskStart) * charWidth + 7), height: box.height * 1.36 });
  // VID is not partially revealed: cover the complete OCR line containing a 16-digit sequence.
  for (const line of lines) {
    if (/\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d[\s-]*\d/.test(line.text ?? "")) {
      const vid = bounds(line, canvas.width, canvas.height);
      if (vid) black(ctx, { x: Math.max(0, vid.x - 5), y: Math.max(0, vid.y - 5), width: Math.min(canvas.width - vid.x, vid.width + 10), height: Math.min(canvas.height - vid.y, vid.height + 10) });
    }
  }
  // Decode QR locally and flatten its entire detected quadrilateral to black.
  const jsQR = (await import("jsqr")).default, pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const qr = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" });
  if (qr?.location) {
    const points = [qr.location.topLeftCorner, qr.location.topRightCorner, qr.location.bottomLeftCorner, qr.location.bottomRightCorner];
    const xs = points.map(p => p.x), ys = points.map(p => p.y), left = Math.max(0, Math.min(...xs) - 8), top = Math.max(0, Math.min(...ys) - 8);
    black(ctx, { x: left, y: top, width: Math.min(canvas.width - left, Math.max(...xs) - left + 8), height: Math.min(canvas.height - top, Math.max(...ys) - top + 8) });
  }
  return { canvas, last4: hit.digits.slice(-4) };
}
export async function createAadhaarMaskDraft(file: File, onProgress?: (progress: number) => void) {
  if (!file.type.startsWith("image/") || file.size > MAX_PICKED_BYTES) throw new Error(FAILURE);
  const image = await loadImage(file), worker = await getWorker(onProgress);
  try {
    for (const angle of [0, -8, 8, -90, 90, 180, -4, 4]) {
      const result = await inspect(makeRotated(image, angle), worker);
      if (!result) continue;
      const previewUrl = encode(result.canvas);
      if (!previewUrl) throw new Error(FAILURE);
      failures = 0;
      return { image: previewUrl, last4: result.last4 };
    }
    failures += 1;
    throw new Error(failures >= 3 ? SUPPORT : FAILURE);
  } finally { progressHandler = undefined; }
}
export async function compressIdPhoto(file: File) {
  if (!file.type.startsWith("image/") || file.size > MAX_PICKED_BYTES) throw new Error("Choose a clear photo of the ID.");
  const image = await loadImage(file), scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
  const { canvas, ctx } = makeCanvas(Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)));
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const result = encode(canvas);
  if (!result) throw new Error("The picture is too large. Move closer and take it again.");
  return result;
}
export function resetAadhaarScanFailures() { failures = 0; }
