// Client-side image shrinking, so a 6 MB phone photo becomes a ~60 KB JPEG before it is stored.

export const ACCEPTED_IMAGES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Returns an error sentence, or null when the file is acceptable. */
export function imageProblem(file: File): string | null {
  if (!ACCEPTED_IMAGES.includes(file.type)) return "Use a JPG, PNG or WebP photo.";
  if (file.size > MAX_UPLOAD_BYTES) return "That photo is over 10 MB. Pick a smaller one.";
  return null;
}

/** Resizes so the longest side is at most `maxSide` px and re-encodes as JPEG (also strips metadata like GPS). */
export function compressImage(
  file: File,
  maxSide: number,
  quality = 0.75,
  square = false,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const side = square ? Math.min(img.width, img.height) : 0;
        const sx = square ? (img.width - side) / 2 : 0;
        const sy = square ? (img.height - side) / 2 : 0;
        const sw = square ? side : img.width;
        const sh = square ? side : img.height;
        const scale = Math.min(1, maxSide / Math.max(sw, sh));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(sw * scale));
        canvas.height = Math.max(1, Math.round(sh * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas is not available"));
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch (e) {
        reject(e instanceof Error ? e : new Error("Could not process the photo"));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that photo"));
    };
    img.src = url;
  });
}
