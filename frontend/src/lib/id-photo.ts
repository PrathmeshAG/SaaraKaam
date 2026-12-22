import { verhoeffValid } from "@/lib/govid";
import { findCodeBoxes, findExtraNumberBoxes } from "@/lib/id-extra-mask";
export const MAX_ID_PHOTO_BYTES = 400_000;
const MAX_PICKED_BYTES = 20_000_000;
const FAILURE = "Card seedha rakho, achhi roshni mein dobara photo lo.";
type Box = { x: number; y: number; width: number; height: number };
type OcrSymbol = { text?: string; confidence?: number; bbox?: { x0: number; y0: number; x1: number; y1: number } };
type OcrWord = {
  text?: string; confidence?: number; symbols?: OcrSymbol[];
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
type NumberHit = { digits: string; boxes: Box[]; confidence: number };
function findNumberHits(words: OcrWord[], width: number, height: number): NumberHit[] {
  const hits: NumberHit[] = [];
  for (const axis of ["horizontal", "vertical"] as const) {
    for (const track of alignedTracks(words, axis, width, height)) {
      for (let start = 0; start < track.length; start++) {
        const first = track[start]!;
        const firstDigits = (first.word.text ?? "").replace(/\D/g, "");
        let selected: typeof track = [];
        let digits = "";
        if (firstDigits.length === 12) {
          selected = [first]; digits = firstDigits;
        } else if (firstDigits.length === 4 && start + 2 < track.length) {
          const groups = [first, track[start + 1]!, track[start + 2]!];
          const groupDigits = groups.map(item => (item.word.text ?? "").replace(/\D/g, ""));
          const adjacent = groups.slice(1).every((item, index) => {
            const previous = groups[index]!.box;
            const gap = axis === "horizontal" ? item.box.x - (previous.x + previous.width) : item.box.y - (previous.y + previous.height);
            const limit = (axis === "horizontal" ? Math.max(item.box.height, previous.height) : Math.max(item.box.width, previous.width)) * 3;
            return gap <= limit && gap >= -limit;
          });
          if (groupDigits.every(group => group.length === 4) && adjacent) {
            selected = groups; digits = groupDigits.join("");
          }
        }
        if (digits.length !== 12 || !verhoeffValid(digits)) continue;
        const confidences = selected.map(item => item.word.confidence ?? 0);
        if (confidences.some(confidence => confidence < 45)) continue;
        let boxes: Box[];
        if (selected.length === 3) {
          boxes = selected.slice(0, 2).map(item => item.box);
        } else {
          const symbols = (first.word.symbols ?? []).filter(symbol => (symbol.text ?? "").replace(/\D/g, "").length === 1);
          if (symbols.length !== 12 || symbols.some(symbol => (symbol.confidence ?? 0) < 45)) continue;
          boxes = symbols.slice(0, 8).map(symbol => {
            const box = symbol.bbox;
            return box ? { x: box.x0, y: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 } : null;
          }).filter((box): box is Box => Boolean(box && box.width > 0 && box.height > 0));
          if (boxes.length !== 8) continue;
        }
        hits.push({ digits, boxes, confidence: confidences.reduce((sum, value) => sum + value, 0) / confidences.length });
      }
    }
  }
  return hits;
}
function hasReadableEightDigitRun(words: OcrWord[], selectedFirstEight: string, width: number, height: number) {
  for (const axis of ["horizontal", "vertical"] as const) {
    for (const track of alignedTracks(words, axis, width, height)) {
      let run = "";
      let previous: Box | undefined;
      for (const entry of track) {
        if (previous) {
          const gap = axis === "horizontal" ? entry.box.x - (previous.x + previous.width) : entry.box.y - (previous.y + previous.height);
          const limit = (axis === "horizontal" ? Math.max(entry.box.height, previous.height) : Math.max(entry.box.width, previous.width)) * 3;
          if (gap > limit || gap < -limit) run = "";
        }
        run += (entry.word.text ?? "").replace(/\D/g, "");
        if (run.includes(selectedFirstEight)) return true;
        if (run.length > 24) run = run.slice(-24);
        previous = entry.box;
      }
    }
  }
  return false;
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
  source: HTMLCanvasElement, worker: OcrWorker,
  onWords: (words: OcrWord[], scaled: HTMLCanvasElement, rotated: HTMLCanvasElement, angle: number, scale: number, passKey: string) => void,
  scales: readonly number[] = OCR_SCALES, angles: readonly number[] = OCR_ANGLES,
  onProgress?: (progress: number) => void, progressStart = 0, progressSpan = 100,
) {
  const total = scales.length * 2 * angles.length; let completed = 0;
  for (const scale of scales) {
    const scaled = scale === 1 ? source : scaleCanvas(source, scale);
    for (const sparse of [false, true]) for (const angle of angles) {
      progressHandler = onProgress ? raw => onProgress(Math.round(progressStart + ((completed + raw / 100) / total) * progressSpan)) : undefined;
      const rotated = rotateCanvas(scaled, angle);
      const words = await inspectWords(rotated, worker, sparse);
      onWords(words, scaled, rotated, angle, scale, [scale, angle, sparse ? 1 : 0].join(":"));
      completed += 1; onProgress?.(Math.round(progressStart + completed / total * progressSpan));
    }
  }
  return completed;
}
export async function maskAadhaarCanvas(source: HTMLCanvasElement, worker: OcrWorker, onDiagnostic?: (event: Record<string, number | string | boolean>) => void, onProgress?: (progress: number) => void) {
  const votes = new Map<string, { passes: Set<string>; confidenceTotal: number; confidenceCount: number; masks: Box[] }>();
  const extras: Box[] = [];
  let detected12DigitCandidates = 0, checksumMatches = 0;
  const collectCandidates = (scales: readonly number[], from: number, span: number) => collectOcrPasses(source, worker, (words, scaled, rotated, angle, scale, passKey) => {
    for (const box of findExtraNumberBoxes(words)) extras.push(mapBoxToSource(box, scaled, rotated, angle, scale));
    const hits = findNumberHits(words, rotated.width, rotated.height); detected12DigitCandidates += hits.length;
    for (const hit of hits) {
      checksumMatches += 1;
      const vote = votes.get(hit.digits) ?? { passes: new Set<string>(), confidenceTotal: 0, confidenceCount: 0, masks: [] };
      vote.passes.add(passKey); vote.confidenceTotal += hit.confidence; vote.confidenceCount += 1;
      for (const box of hit.boxes) { const mapped = mapBoxToSource(box, scaled, rotated, angle, scale); if (mapped.width > 0 && mapped.height > 0) vote.masks.push(mapped); }
      votes.set(hit.digits, vote);
    }
  }, scales, OCR_ANGLES, onProgress, from, span);
  let detectionPasses = await collectCandidates([1], 0, 70);
  // Downscaled OCR is a fallback only when original-resolution scans find no valid candidate.
  if (!votes.size) detectionPasses += await collectCandidates([0.5, 0.35], 70, 15);
  onProgress?.(85);
  const ranked = [...votes.entries()].sort((a, b) => {
    const avgA = a[1].confidenceTotal / Math.max(1, a[1].confidenceCount);
    const avgB = b[1].confidenceTotal / Math.max(1, b[1].confidenceCount);
    return b[1].passes.size - a[1].passes.size || avgB - avgA;
  });
  const selected = ranked[0], selectedDigits = selected?.[0], selectedVote = selected?.[1], masks = selectedVote?.masks ?? [];
  onDiagnostic?.({ phase: "scan", detected12DigitCandidates, checksumMatches, distinctChecksumCandidateCount: votes.size, selectedVoteCount: selectedVote?.passes.size ?? 0, selectedConfidence: selectedVote ? Math.round(selectedVote.confidenceTotal / Math.max(1, selectedVote.confidenceCount)) : 0, maskBoxCount: masks.length, detectionPasses });
  if (!selectedDigits || !selectedVote || !masks.length) return null;
  const uniqueMasks = [...new Map(masks.map(box => [[box.x, box.y, box.width, box.height].join(":"), box])).values()];
  const ctx = source.getContext("2d", { willReadFrequently: true }); if (!ctx) return null;
  uniqueMasks.forEach(box => black(ctx, box)); if (!verifyBlackPixels(source, uniqueMasks)) return null;
  extras.forEach(box => black(ctx, box));
  let residualDigits = false;
  const verificationPasses = await collectOcrPasses(source, worker, (words, _scaled, rotated) => {
    // Ignore OCR hallucinations on black pixels; only a readable match of the protected digits fails.
    if (hasReadableEightDigitRun(words, selectedDigits.slice(0, 8), rotated.width, rotated.height)) residualDigits = true;
    if (findNumberHits(words, rotated.width, rotated.height).some(hit => hit.digits === selectedDigits)) residualDigits = true;
  }, [1], [0, -90, 90, 180], onProgress, 85, 15);
  onDiagnostic?.({ phase: "verification", residualEightDigitDetected: residualDigits, verificationPasses });
  if (residualDigits) return null;
  return { canvas: source, last4: selectedDigits.slice(-4) };
}
/** Blacks out QR codes and barcodes. Runs before OCR, so it also works when the number scan fails. */
function maskCodes(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error(FAILURE);
  // Codes are searched at several sizes: a large or close-up QR only looks dense once scaled down.
  const boxes = [1, 0.5, 0.3].flatMap(scale => {
    const small = scale === 1 ? canvas : scaleCanvas(canvas, scale);
    const pixels = small.getContext("2d", { willReadFrequently: true })?.getImageData(0, 0, small.width, small.height).data;
    if (!pixels) throw new Error(FAILURE);
    return findCodeBoxes(pixels, small.width, small.height)
      .map(box => ({ x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale }));
  });
  // Paint only after every size has been read.
  boxes.forEach(box => black(ctx, box));
}
export async function hideAadhaarCodes(dataUrl: string) {
  const image = await loadImage(new File([await (await fetch(dataUrl)).blob()], "card.jpg", { type: "image/jpeg" }));
  const source = await makeSourceCanvas(image);
  maskCodes(source);
  return encode(source) || dataUrl;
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
    maskCodes(source);
    const result = await maskAadhaarCanvas(source, worker, onDiagnostic, onProgress);
    if (!result) throw new Error(FAILURE);
    const previewUrl = encode(result.canvas);
    if (!previewUrl) throw new Error(FAILURE);
    onProgress?.(100);
    return { image: previewUrl, last4: result.last4 };
  } catch (error) {
    onDiagnostic?.({ phase: "error", error: error instanceof Error ? error.message : String(error) });
    throw new Error(FAILURE);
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
