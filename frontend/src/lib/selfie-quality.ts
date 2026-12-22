/** Quick local checks on a live selfie, so a blurred, dark, backlit or covered-camera photo is retaken before upload. */
export type SelfieQuality = { ok: true } | { ok: false; reason: "dark" | "bright" | "backlit" | "flat" | "blurry" | "no-face"; message: string };
type Pixels = { data: ArrayLike<number>; width: number; height: number };

export const SELFIE_LIMITS = { minBrightness: 55, maxBrightness: 215, minFaceBrightness: 60, minContrast: 20, minSharpness: 40, backlitGap: 70 } as const;

const MESSAGES = {
  dark: "The photo is too dark. Move to a brighter place and try again.",
  bright: "The photo is too bright. Move away from strong direct light and try again.",
  backlit: "Light is coming from behind you and your face is dark. Face the light and try again.",
  flat: "Your face is not clearly visible. Clean the camera and try again.",
  blurry: "The photo is blurry. Hold the phone steady for a moment and try again.",
  "no-face": "No face found. Look straight at the camera and try again.",
} as const;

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

type FaceDetectorCtor = new (options?: { fastMode?: boolean; maxDetectedFaces?: number }) => { detect(source: CanvasImageSource): Promise<unknown[]> };

/** Pixel checks first, then the browser's own face detector where it has one (Chrome on some devices). Browsers without it skip the face check. */
export async function assessSelfieCanvas(canvas: HTMLCanvasElement): Promise<SelfieQuality> {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { ok: true };
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const result = assessSelfiePixels(pixels);
  if (!result.ok) return result;
  const Detector = (globalThis as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
  if (Detector) {
    try {
      const faces = await new Detector({ fastMode: true, maxDetectedFaces: 2 }).detect(canvas);
      if (faces.length === 0) return { ok: false, reason: "no-face", message: MESSAGES["no-face"] };
    } catch { /* detector not usable here: keep the pixel result */ }
  }
  return result;
}
