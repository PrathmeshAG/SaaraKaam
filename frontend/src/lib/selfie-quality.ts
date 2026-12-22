/** Quick local checks on a live selfie, so a blurred, dark, backlit or covered-camera photo is retaken before upload. */
export type SelfieQuality = { ok: true } | { ok: false; reason: "dark" | "bright" | "backlit" | "flat" | "blurry" | "no-face" | "far" | "close" | "off-centre"; message: string };
type Pixels = { data: ArrayLike<number>; width: number; height: number };

export const SELFIE_LIMITS = { minBrightness: 70, maxBrightness: 215, minFaceBrightness: 60, minContrast: 20, minSharpness: 40, backlitGap: 70 } as const;

const MESSAGES = {
  dark: "The photo is too dark. Move to a brighter place and try again.",
  bright: "The photo is too bright. Move away from strong direct light and try again.",
  backlit: "Light is coming from behind you and your face is dark. Face the light and try again.",
  flat: "Your face is not clearly visible. Clean the camera and try again.",
  blurry: "The photo is blurry. Hold the phone steady for a moment and try again.",
  "no-face": "No face found. Show your full face to the camera.",
  far: "Move closer to the camera.",
  close: "Move a little back from the camera.",
  "off-centre": "Keep your face in the middle of the frame.",
  faceDark: "Your face is too dark. Face a light or move to a brighter place.",
  faceBright: "Your face is too bright. Move away from strong direct light.",
  faceBlurry: "Face is not sharp. Hold the phone steady and wait a moment.",
} as const;

export const FACE_LIMITS = { minWidthShare: 0.25, maxWidthShare: 0.85, minCentreX: 0.2, maxCentreX: 0.8, minCentreY: 0.15, maxCentreY: 0.85, minBrightness: 75, maxBrightness: 225, minSharpness: 55 } as const;

/** Gray values (0-255) on a grid no wider than `maxWidth`. */
function toGray({ data, width, height }: Pixels, maxWidth = 320) {
  const step = Math.max(1, Math.floor(width / maxWidth));
  const w = Math.floor(width / step), h = Math.floor(height / step), gray = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y * step) * width + x * step) * 4;
    gray[y * w + x] = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
  }
  return { gray, w, h };
}

export function assessSelfiePixels(pixels: Pixels): SelfieQuality {
  const { gray, w, h } = toGray(pixels);
  if (w < 20 || h < 20) return { ok: false, reason: "flat", message: MESSAGES.flat };
  let sum = 0, sumSq = 0;
  for (const v of gray) { sum += v; sumSq += v * v; }
  const n = gray.length, mean = sum / n, contrast = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  // Centre of the frame is where the face should be.
  let cSum = 0, cN = 0;
  for (let y = Math.floor(h * 0.25); y < Math.floor(h * 0.75); y++) for (let x = Math.floor(w * 0.25); x < Math.floor(w * 0.75); x++) { cSum += gray[y * w + x]!; cN++; }
  const centre = cSum / cN, L = SELFIE_LIMITS;
  if (mean < L.minBrightness && centre < L.minBrightness) return { ok: false, reason: "dark", message: MESSAGES.dark };
  if (mean > L.maxBrightness) return { ok: false, reason: "bright", message: MESSAGES.bright };
  if (centre < L.minFaceBrightness && mean - centre > L.backlitGap) return { ok: false, reason: "backlit", message: MESSAGES.backlit };
  if (contrast < L.minContrast) return { ok: false, reason: "flat", message: MESSAGES.flat };
  // Variance of the Laplacian: low means few sharp edges, i.e. blur.
  let lSum = 0, lSq = 0, lN = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, lap = 4 * gray[i]! - gray[i - 1]! - gray[i + 1]! - gray[i - w]! - gray[i + w]!;
    lSum += lap; lSq += lap * lap; lN++;
  }
  const variance = lSq / lN - (lSum / lN) ** 2;
  if (variance < L.minSharpness) return { ok: false, reason: "blurry", message: MESSAGES.blurry };
  return { ok: true };
}

type Box = { x: number; y: number; width: number; height: number };

/** Mean brightness and sharpness (variance of the Laplacian) inside the face box, measured on a fixed 96x96 grid. */
function faceStats({ data, width, height }: Pixels, box: Box) {
  const N = 96, grid = new Float32Array(N * N);
  const x0 = Math.max(0, box.x), y0 = Math.max(0, box.y), bw = Math.min(width - x0, box.width), bh = Math.min(height - y0, box.height);
  let sum = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const xa = Math.floor(x0 + (x * bw) / N), xb = Math.max(xa + 1, Math.floor(x0 + ((x + 1) * bw) / N));
    const ya = Math.floor(y0 + (y * bh) / N), yb = Math.max(ya + 1, Math.floor(y0 + ((y + 1) * bh) / N));
    let s = 0, c = 0;
    for (let yy = ya; yy < yb; yy++) for (let xx = xa; xx < xb; xx++) { const i = (yy * width + xx) * 4; s += 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!; c++; }
    grid[y * N + x] = c ? s / c : 0; sum += grid[y * N + x]!;
  }
  let lSum = 0, lSq = 0, lN = 0;
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const i = y * N + x, lap = 4 * grid[i]! - grid[i - 1]! - grid[i + 1]! - grid[i - N]! - grid[i + N]!;
    lSum += lap; lSq += lap * lap; lN++;
  }
  return { brightness: sum / (N * N), sharpness: lSq / lN - (lSum / lN) ** 2 };
}

/** Checks tied to the detected face. `box` null means no face was found. */
export function assessFaceBox(pixels: Pixels, box: Box | null): SelfieQuality {
  const fail = (reason: Exclude<SelfieQuality, { ok: true }>["reason"], key: keyof typeof MESSAGES = reason as keyof typeof MESSAGES): SelfieQuality => ({ ok: false, reason, message: MESSAGES[key] });
  const F = FACE_LIMITS;
  if (!box || box.width < 8 || box.height < 8) return fail("no-face");
  const share = box.width / pixels.width, cx = (box.x + box.width / 2) / pixels.width, cy = (box.y + box.height / 2) / pixels.height;
  if (share < F.minWidthShare) return fail("far");
  if (share > F.maxWidthShare) return fail("close");
  if (cx < F.minCentreX || cx > F.maxCentreX || cy < F.minCentreY || cy > F.maxCentreY) return fail("off-centre");
  const { brightness, sharpness } = faceStats(pixels, box);
  if (brightness < F.minBrightness) return fail("dark", "faceDark");
  if (brightness > F.maxBrightness) return fail("bright", "faceBright");
  if (sharpness < F.minSharpness) return fail("blurry", "faceBlurry");
  return { ok: true };
}

type FaceDetectorCtor = new (options?: { fastMode?: boolean; maxDetectedFaces?: number }) => { detect(source: CanvasImageSource): Promise<{ boundingBox: Box }[]> };

/**
 * One check used both for the live red/green frame and for the final photo.
 * Frame checks (dark, bright, backlit, flat, blurry) run first, then a face must be found and be big, centred, lit and sharp.
 * If no face detector can run in this browser, the frame checks decide alone ("unchecked" is true).
 */
export async function evaluateSelfieCanvas(canvas: HTMLCanvasElement): Promise<SelfieQuality & { unchecked?: boolean }> {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || !canvas.width || !canvas.height) return { ok: false, reason: "flat", message: MESSAGES.flat };
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const frame = assessSelfiePixels(pixels);
  if (!frame.ok) return frame;
  const { findFace } = await import("@/lib/face-detector");
  const found = await findFace(canvas);
  if (found !== undefined) return assessFaceBox(pixels, found);
  const Native = (globalThis as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
  if (Native) {
    try {
      const faces = await new Native({ fastMode: true, maxDetectedFaces: 2 }).detect(canvas);
      const best = faces.map((f) => f.boundingBox).sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return assessFaceBox(pixels, best ?? null);
    } catch { /* fall through */ }
  }
  return { ...frame, unchecked: true };
}
