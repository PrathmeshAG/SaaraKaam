import { verhoeffValid } from "@/lib/govid";
export const MAX_ID_PHOTO_BYTES = 400_000;
const MAX_PICKED_BYTES = 20_000_000;
const FAILURE = "Card seedha rakho, achhi roshni mein dobara photo lo.";
const SUPPORT = "Support se contact karo";
type Box = { x: number; y: number; width: number; height: number };
type OcrWord = {
  text?: string; confidence?: number;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
  block?: number; paragraph?: number; line?: number;
  block_num?: number; par_num?: number; line_num?: number;
};
type OcrLine = { words?: OcrWord[] };
type OcrBlock = { paragraphs?: { lines?: OcrLine[] }[] };
type OcrWorker = {
  setParameters(parameters: Record<string, string | number>): Promise<unknown>;
  recognize(image: HTMLCanvasElement, options?: Record<string, unknown>, output?: Record<string, unknown>):
    Promise<{ data: { words?: OcrWord[]; blocks?: OcrBlock[] | null } }>;
};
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
  for (const quality of [.84, .76, .68, .58, .48]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (byteSize(url) <= MAX_ID_PHOTO_BYTES) return url;
  }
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
      logger: (m: { status?: string; progress?: number }) => {
        if (m.status === "recognizing text") progressHandler?.(Math.round((m.progress ?? 0) * 100));
      },
    }) as unknown as OcrWorker;
  })().catch(error => { workerPromise = null; throw error; });
  return workerPromise;
}
function scaleCanvas(source: HTMLCanvasElement, scale: number) {
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const { canvas, ctx } = makeCanvas(width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}
function rotateCanvas(source: HTMLCanvasElement, degrees: number) {
  const radians = degrees * Math.PI / 180, swap = Math.abs(degrees) === 90;
  const { canvas, ctx } = makeCanvas(swap ? source.height : source.width, swap ? source.width : source.height);
  ctx.translate(canvas.width / 2, canvas.height / 2); ctx.rotate(radians);
  ctx.drawImage(source, -source.width / 2, -source.height / 2, source.width, source.height);
  return canvas;
}
function wordsFrom(data: { words?: OcrWord[]; blocks?: OcrBlock[] | null }): OcrWord[] {
  const nested = data.blocks?.flatMap(block =>
    block.paragraphs?.flatMap(paragraph => paragraph.lines?.flatMap(line => line.words ?? []) ?? []) ?? []) ?? [];
  const words = data.words?.length ? data.words : nested;
  return words.filter(word => Boolean(word.text?.replace(/\D/g, "")) && Boolean(word.bbox));
}
function wordBox(word: OcrWord, width: number, height: number): Box | null {
  if (!word.bbox) return null;
  const x = Math.max(0, word.bbox.x0), y = Math.max(0, word.bbox.y0);
  const right = Math.min(width, word.bbox.x1), bottom = Math.min(height, word.bbox.y1);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}
function black(ctx: CanvasRenderingContext2D, box: Box) {
  const left = Math.max(0, Math.floor(box.x)), top = Math.max(0, Math.floor(box.y));
  const right = Math.ceil(box.x + box.width), bottom = Math.ceil(box.y + box.height);
  ctx.fillStyle = "#000";
  ctx.fillRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}
function alignedTracks(words: OcrWord[], axis: "horizontal" | "vertical", width: number, height: number) {
  const entries = words.map(word => {
    const box = wordBox(word, width, height);
    if (!box) return null;
    return { word, box, center: axis === "horizontal" ? box.y + box.height / 2 : box.x + box.width / 2 };
  }).filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => a.center - b.center);
  const tracks: typeof entries[] = [];
  for (const entry of entries) {
    const tolerance = (axis === "horizontal" ? entry.box.height : entry.box.width) * 1.25;
    let track = tracks.find(candidate => {
      const center = candidate.reduce((sum, item) => sum + item.center, 0) / candidate.length;
      return Math.abs(center - entry.center) <= Math.max(tolerance, ...candidate.map(item =>
        (axis === "horizontal" ? item.box.height : item.box.width) * 1.25));
    });
    if (!track) { track = []; tracks.push(track); }
    track.push(entry);
  }
  return tracks.map(track => track.sort((a, b) =>
    axis === "horizontal" ? a.box.x - b.box.x : a.box.y - b.box.y));
}
type NumberHit = { digits: string; boxes: Box[]; valid: boolean; confident: boolean };
function findNumberHits(words: OcrWord[], width: number, height: number, length = 12): NumberHit[] {
  const hits: NumberHit[] = [];
  for (const axis of ["horizontal", "vertical"] as const) {
    for (const track of alignedTracks(words, axis, width, height)) {
      for (let start = 0; start < track.length; start++) {
        let digits = "";
        const digitWords: { digit: string; box: Box; confidence: number }[] = [];
        for (let end = start; end < Math.min(track.length, start + 8); end++) {
          const entry = track[end]!;
          const box = entry.box;
          if (end > start) {
            const previous = track[end - 1]!.box;
            const gap = axis === "horizontal" ? box.x - (previous.x + previous.width) : box.y - (previous.y + previous.height);
            const limit = (axis === "horizontal" ? Math.max(box.height, previous.height) : Math.max(box.width, previous.width)) * 3;
            if (gap > limit || gap < -limit) break;
          }
          const chars = (entry.word.text ?? "").replace(/\D/g, "");
          if (!chars) continue;
          for (const digit of chars) digitWords.push({ digit, box, confidence: entry.word.confidence ?? 0 });
          digits += chars;
          if (digits.length < length) continue;
          for (let offset = 0; offset <= digits.length - length; offset++) {
            const candidate = digits.slice(offset, offset + length);
            const selected = digitWords.slice(offset, offset + (length === 12 ? 8 : length));
            if (selected.length !== (length === 12 ? 8 : length)) continue;
            const boxes = [...new Map(selected.map(item => [
              [item.box.x, item.box.y, item.box.width, item.box.height].join(":"),
              item.box,
            ])).values()];
            hits.push({ digits: candidate, boxes, valid: length !== 12 || verhoeffValid(candidate), confident: digitWords.slice(offset, offset + length).every(item => item.confidence >= 45) });
          }
        }
      }
    }
  }
  return hits;
}
function mapBoxToSource(box: Box, source: HTMLCanvasElement, rotated: HTMLCanvasElement, degrees: number, scale: number): Box {
  const radians = degrees * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
  const points = [
    [box.x, box.y], [box.x + box.width, box.y],
    [box.x, box.y + box.height], [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => {
    const dx = x! - rotated.width / 2, dy = y! - rotated.height / 2;
    return {
      x: cos * dx + sin * dy + source.width / 2,
      y: -sin * dx + cos * dy + source.height / 2,
    };
  });
  const xs = points.map(point => point.x), ys = points.map(point => point.y);
  const left = Math.max(0, Math.floor(Math.min(...xs))), top = Math.max(0, Math.floor(Math.min(...ys)));
  const right = Math.min(source.width, Math.ceil(Math.max(...xs))), bottom = Math.min(source.height, Math.ceil(Math.max(...ys)));
  return {
    x: left / scale, y: top / scale,
    width: Math.max(0, right - left) / scale,
    height: Math.max(0, bottom - top) / scale,
  };
}
function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
function verifyBlackPixels(canvas: HTMLCanvasElement, boxes: Box[]) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  for (const box of boxes) {
    const x = Math.max(0, Math.floor(box.x)), y = Math.max(0, Math.floor(box.y));
    const width = Math.min(canvas.width - x, Math.ceil(box.x + box.width) - x);
    const height = Math.min(canvas.height - y, Math.ceil(box.y + box.height) - y);
    if (width <= 0 || height <= 0) return false;
    const pixels = ctx.getImageData(x, y, width, height).data;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i]! > 20 || pixels[i + 1]! > 20 || pixels[i + 2]! > 20) return false;
  }
  return true;
}
async function inspectWords(canvas: HTMLCanvasElement, worker: OcrWorker, sparse: boolean) {
  // Tesseract PSM.AUTO=3; PSM.SPARSE_TEXT=11.
  await worker.setParameters({ tessedit_pageseg_mode: sparse ? "11" : "3" });
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });
  return wordsFrom(data);
}
const OCR_SCALES = [1, 0.5, 0.35] as const;
const OCR_ANGLES = [0, -8, 8, -90, 90, 180] as const;
async function collectOcrPasses(
  source: HTMLCanvasElement,
  worker: OcrWorker,
  onWords: (words: OcrWord[], scaled: HTMLCanvasElement, rotated: HTMLCanvasElement, angle: number, scale: number) => void,
  scales: readonly number[] = OCR_SCALES,
  angles: readonly number[] = OCR_ANGLES,
) {
  for (const scale of scales) {
    const scaled = scale === 1 ? source : scaleCanvas(source, scale);
    for (const sparse of [false, true]) {
      for (const angle of angles) {
        const rotated = rotateCanvas(scaled, angle);
        const words = await inspectWords(rotated, worker, sparse);
        onWords(words, scaled, rotated, angle, scale);
      }
    }
  }
}
export async function maskAadhaarCanvas(source: HTMLCanvasElement, worker: OcrWorker, onDiagnostic?: (event: Record<string, number | string | boolean>) => void) {
  const masks: Box[] = [], last4 = new Set<string>();
  let confidentValidMatch = false, detected12DigitCandidates = 0, checksumMatches = 0;
  // Keep every OCR pass independent and map its word boxes back to source pixels.
  await collectOcrPasses(source, worker, (words, scaled, rotated, angle, scale) => {
    const hits = findNumberHits(words, rotated.width, rotated.height);
    detected12DigitCandidates += hits.length;
    for (const hit of hits) {
      if (hit.valid && hit.confident) {
        checksumMatches += 1;
        last4.add(hit.digits.slice(-4));
        confidentValidMatch = true;
      }
      for (const box of hit.boxes) {
        const mapped = mapBoxToSource(box, scaled, rotated, angle, scale);
        if (mapped.width > 0 && mapped.height > 0) masks.push(mapped);
      }
    }
    // A 16-digit VID is not an Aadhaar; retain the existing conservative masking.
    for (const hit of findNumberHits(words, rotated.width, rotated.height, 16)) {
      for (const box of hit.boxes) {
        const mapped = mapBoxToSource(box, scaled, rotated, angle, scale);
        if (mapped.width > 0 && mapped.height > 0) masks.push(mapped);
      }
    }
  });
  onDiagnostic?.({
    phase: "scan",
    detected12DigitCandidates,
    checksumMatches,
    distinctLast4Count: last4.size,
    maskBoxCount: masks.length,
  });
  if (!masks.length || !confidentValidMatch || last4.size !== 1) return null;
  const uniqueMasks = [...new Map(masks.map(box => [
    [box.x, box.y, box.width, box.height].join(":"),
    box,
  ])).values()];
  const ctx = source.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  uniqueMasks.forEach(box => black(ctx, box));
  if (!verifyBlackPixels(source, uniqueMasks)) return null;

  // Re-OCR the masked pixels at full resolution in both segmentation modes and orientations. Any surviving
  // eight-digit run is a hard rejection, even if it no longer has a valid checksum.
  let residualDigits = false;
  await collectOcrPasses(source, worker, (words, scaled, rotated, angle, scale) => {
    if (words.some(word => /\d{8,}/.test((word.text ?? "").replace(/\D/g, "")))) residualDigits = true;
    if (findNumberHits(words, rotated.width, rotated.height, 8).length) residualDigits = true;
    if (words.some(word => {
      const box = wordBox(word, rotated.width, rotated.height);
      if (!box || !/\d/.test(word.text ?? "")) return false;
      const mapped = mapBoxToSource(box, scaled, rotated, angle, scale);
      return uniqueMasks.some(mask => overlaps(mapped, mask));
    })) residualDigits = true;
  }, [1], [0, -90, 90, 180]);
  onDiagnostic?.({ phase: "verification", residualEightDigitDetected: residualDigits });
  if (residualDigits) return null;
  return { canvas: source, last4: [...last4][0]! };
}
async function makeSourceCanvas(image: HTMLImageElement) {
  const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const { canvas, ctx } = makeCanvas(width, height);
  ctx.drawImage(image, 0, 0, width, height);
  return canvas;
}
export async function createAadhaarMaskDraft(file: File, onProgress?: (progress: number) => void, onDiagnostic?: (event: Record<string, number | string | boolean>) => void) {
  if (!file.type.startsWith("image/") || file.size > MAX_PICKED_BYTES) throw new Error(FAILURE);
  try {
    const image = await loadImage(file), source = await makeSourceCanvas(image), worker = await getWorker(onProgress);
    const result = await maskAadhaarCanvas(source, worker, onDiagnostic);
    if (!result) throw new Error(FAILURE);
    const previewUrl = encode(result.canvas);
    if (!previewUrl) throw new Error(FAILURE);
    failures = 0;
    return { image: previewUrl, last4: result.last4 };
  } catch {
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
