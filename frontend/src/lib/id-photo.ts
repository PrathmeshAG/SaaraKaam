// Turns a photo taken or picked on a phone into a small JPEG the server accepts (under 450 KB), as a data URL.
// A phone photo is often 4 to 8 MB; for reading an ID, 1400 pixels on the long side is plenty.
export const MAX_ID_PHOTO_BYTES = 400_000;
const MAX_PICKED_BYTES = 20_000_000;

const load = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file is not a picture we can open. Take a photo of the ID, or choose a JPEG or PNG picture."));
    };
    img.src = url;
  });

const bytesOf = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);

/** Shrinks until it fits: first by quality, then by size. Throws a plain sentence when it cannot be used. */
export async function compressIdPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a picture (a photo of the ID).");
  if (file.size > MAX_PICKED_BYTES) throw new Error("That picture is too large. Take the photo again.");
  const img = await load(file);
  let side = 1400;
  for (let round = 0; round < 4; round += 1) {
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This phone could not prepare the picture. Try another browser.");
    ctx.fillStyle = "#fff"; // a PNG with a see-through background would turn black as a JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.7, 0.58, 0.46]) {
      const url = canvas.toDataURL("image/jpeg", quality);
      if (bytesOf(url) <= MAX_ID_PHOTO_BYTES) return url;
    }
    side = Math.round(side * 0.75);
  }
  throw new Error("The picture is still too large. Move closer to the ID and take it again.");
}
