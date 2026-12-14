// Browser-only ID photo preparation. Aadhaar originals never leave this module.
export const MAX_ID_PHOTO_BYTES = 400_000;
const MAX_PICKED_BYTES = 20_000_000;
export type AadhaarMaskBox = { x: number; y: number; width: number; height: number };
export const DEFAULT_AADHAAR_MASK_BOX: AadhaarMaskBox = { x: 0.12, y: 0.68, width: 0.72, height: 0.13 };
const load = (file: File) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(file); const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a picture we can open. Choose a JPEG or PNG photo.")); };
  img.src = url;
});
const bytesOf = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);
const toSmallJpeg = (canvas: HTMLCanvasElement) => {
  for (const quality of [0.82, 0.7, 0.58, 0.46]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (bytesOf(url) <= MAX_ID_PHOTO_BYTES) return url;
  }
  return "";
};
function drawScaled(img: HTMLImageElement, side = 1400) {
  const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This phone could not prepare the picture. Try another browser.");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}
type Detection = { rawValue?: string; boundingBox?: { x: number; y: number; width: number; height: number } };
type DetectorCtor = new () => { detect(source: HTMLImageElement): Promise<Detection[]> };
export async function detectAadhaarMaskBox(file: File): Promise<AadhaarMaskBox | null> {
  const Detector = (window as unknown as { TextDetector?: DetectorCtor }).TextDetector;
  if (!Detector) return null;
  try {
    const img = await load(file);
    const hits = (await new Detector().detect(img)).filter(x => (x.rawValue ?? "").replace(/\D/g, "").match(/^[2-9]\d{11}$/));
    if (hits.length !== 1 || !hits[0]?.boundingBox) return null;
    const b = hits[0].boundingBox, x = Math.max(0, (b.x - b.width * .025) / img.naturalWidth);
    const y = Math.max(0, (b.y - b.height * .22) / img.naturalHeight);
    const width = Math.min(1 - x, b.width * .70 / img.naturalWidth), height = Math.min(1 - y, b.height * 1.45 / img.naturalHeight);
    return width < .12 || height < .012 ? null : { x, y, width, height };
  } catch { return null; }
}
export async function createAadhaarMaskDraft(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose a picture of the front of your Aadhaar card.");
  if (file.size > MAX_PICKED_BYTES) throw new Error("That picture is too large. Take the photo again.");
  const box = await detectAadhaarMaskBox(file);
  return { previewUrl: URL.createObjectURL(file), box: box ?? DEFAULT_AADHAAR_MASK_BOX, autoDetected: Boolean(box) };
}
export async function maskAadhaarPhoto(file: File, box: AadhaarMaskBox): Promise<string> {
  if (file.size > MAX_PICKED_BYTES) throw new Error("That picture is too large. Take the photo again.");
  const img = await load(file);
  for (let round = 0, side = 1400; round < 5; round += 1, side = Math.round(side * .75)) {
    const { canvas, ctx } = drawScaled(img, side);
    const x = Math.max(0, Math.min(canvas.width - 1, Math.round(box.x * canvas.width))), y = Math.max(0, Math.min(canvas.height - 1, Math.round(box.y * canvas.height)));
    ctx.fillStyle = "#000"; ctx.fillRect(x, y, Math.max(1, Math.min(canvas.width - x, Math.round(box.width * canvas.width))), Math.max(1, Math.min(canvas.height - y, Math.round(box.height * canvas.height))));
    const result = toSmallJpeg(canvas); if (result) return result;
  }
  throw new Error("The masked photo is still too large. Move closer to the ID and take it again.");
}
export async function compressIdPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a picture (a photo of the ID).");
  if (file.size > MAX_PICKED_BYTES) throw new Error("That picture is too large. Take the photo again.");
  const img = await load(file);
  for (let round = 0, side = 1400; round < 5; round += 1, side = Math.round(side * .75)) {
    const { canvas } = drawScaled(img, side), url = toSmallJpeg(canvas); if (url) return url;
  }
  throw new Error("The picture is still too large. Move closer to the ID and take it again.");
}
