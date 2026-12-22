/** Finds the other private items on an Aadhaar card: QR code, barcode, VID and enrolment number. */
export type MaskBox = { x: number; y: number; width: number; height: number };
type Word = { text?: string; bbox?: { x0: number; y0: number; x1: number; y1: number } };

/** QR codes and barcodes are found by their dense black/white pattern, so they need not be readable. */
export function findCodeBoxes(data: Uint8ClampedArray, width: number, height: number): MaskBox[] {
  const size = Math.max(6, Math.round(Math.max(width, height) / 120));
  const cols = Math.floor(width / size), rows = Math.floor(height / size);
  if (!cols || !rows) return [];
  const gray = (x: number, y: number) => { const i = (y * width + x) * 4; return (data[i]! * 3 + data[i + 1]! * 6 + data[i + 2]!) / 10; };
  // 1 = QR like (changes both ways), 2 = upright bars, 3 = sideways bars.
  const kind = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    let low = 255, high = 0;
    for (let y = row * size; y < (row + 1) * size; y++) for (let x = col * size; x < (col + 1) * size; x++) {
      const g = gray(x, y); if (g < low) low = g; if (g > high) high = g;
    }
    if (high - low < 70) continue;
    const mid = (low + high) / 2;
    let across = 0, down = 0;
    for (let y = row * size; y < (row + 1) * size; y++) for (let x = col * size; x < (col + 1) * size; x++) {
      if (x + 1 < width && (gray(x, y) > mid) !== (gray(x + 1, y) > mid)) across++;
      if (y + 1 < height && (gray(x, y) > mid) !== (gray(x, y + 1) > mid)) down++;
    }
    const a = across / (size * size), d = down / (size * size);
    if (a > 0.065 && d > 0.065) kind[row * cols + col] = 1;
    else if (a > 0.07 && d < 0.03) kind[row * cols + col] = 2;
    else if (d > 0.07 && a < 0.03) kind[row * cols + col] = 3;
  }
  const seen = new Uint8Array(cols * rows), boxes: MaskBox[] = [];
  for (let start = 0; start < kind.length; start++) {
    const type: number = kind[start]!;
    if (!type || seen[start]) continue;
    const stack = [start]; seen[start] = 1;
    let left = cols, right = 0, top = rows, bottom = 0, count = 0;
    while (stack.length) {
      const at = stack.pop()!, col = at % cols, row = Math.floor(at / cols);
      count++; left = Math.min(left, col); right = Math.max(right, col); top = Math.min(top, row); bottom = Math.max(bottom, row);
      // Bars have wide white gaps, so they may skip one empty cell.
      const reachX = type === 2 ? 2 : 1, reachY = type === 3 ? 2 : 1;
      for (let dy = -reachY; dy <= reachY; dy++) for (let dx = -reachX; dx <= reachX; dx++) {
        const c = col + dx, r = row + dy, next = r * cols + c;
        if (c >= 0 && c < cols && r >= 0 && r < rows && !seen[next] && kind[next] === type) { seen[next] = 1; stack.push(next); }
      }
    }
    const w = right - left + 1, h = bottom - top + 1, filled = count / (w * h), shortSide = Math.min(cols, rows);
    const qr = type === 1 && w / h > 0.7 && w / h < 1.4 && Math.min(w, h) >= shortSide * 0.14 && filled > 0.65;
    const bars = type === 2 ? w / h > 1.8 && w >= shortSide * 0.25 : type === 3 && h / w > 1.8 && h >= shortSide * 0.25;
    if (!qr && !(bars && Math.min(w, h) >= 3 && filled > 0.7)) continue;
    const x = Math.max(0, (left - 1) * size), y = Math.max(0, (top - 1) * size);
    boxes.push({ x, y, width: Math.min(width, (right + 2) * size) - x, height: Math.min(height, (bottom + 2) * size) - y });
  }
  return boxes;
}

/** VID is 16 digits (4 groups). Enrolment number looks like 1234/12345/12345. */
export function findExtraNumberBoxes(words: Word[]): MaskBox[] {
  const items = words.flatMap(word => {
    const b = word.bbox, text = (word.text ?? "").trim();
    return b && /\d/.test(text) ? [{ text, box: { x: b.x0, y: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 } }] : [];
  });
  const found: MaskBox[] = [];
  for (const item of items) {
    if (/\d{4}\/\d{5}\/\d{4,5}/.test(item.text) || /^\d{16}$/.test(item.text)) found.push(item.box);
  }
  const groups = items.filter(item => /^\d{4}$/.test(item.text)).sort((a, b) => a.box.x - b.box.x);
  for (const first of groups) {
    const run = [first];
    for (const next of groups) {
      const last = run[run.length - 1]!.box, gap = next.box.x - (last.x + last.width);
      if (next.box.x > last.x && gap > -last.height && gap < last.height * 3 && Math.abs(next.box.y - last.y) < last.height * 0.7) run.push(next);
    }
    if (run.length === 4) found.push(...run.map(item => item.box));
  }
  return found;
}
