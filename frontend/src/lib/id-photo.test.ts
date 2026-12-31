import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verhoeffValid } from "@/lib/govid";
import { maskAadhaarCanvas } from "@/lib/id-photo";

type TestBox = { x: number; y: number; width: number; height: number };
type PixelState = { pixels: Uint8ClampedArray; width: number; height: number };
const states = new WeakMap<HTMLCanvasElement, PixelState>();
const originalGetContext = HTMLCanvasElement.prototype.getContext;

function stateFor(canvas: HTMLCanvasElement) {
  let state = states.get(canvas);
  if (!state || state.width !== canvas.width || state.height !== canvas.height) {
    state = { width: canvas.width, height: canvas.height, pixels: new Uint8ClampedArray(canvas.width * canvas.height * 4) };
    for (let i = 0; i < state.pixels.length; i += 4) {
      state.pixels[i] = 255; state.pixels[i + 1] = 255; state.pixels[i + 2] = 255; state.pixels[i + 3] = 255;
    }
    states.set(canvas, state);
  }
  return state;
}
function installPixelCanvas() {
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value(this: HTMLCanvasElement) {
      const context = {
        canvas: this,
        fillStyle: "#fff",
        fillRect(x: number, y: number, width: number, height: number) {
          const state = stateFor(this.canvas), color = String(this.fillStyle).toLowerCase() === "#000" ? 0 : 180;
          const left = Math.max(0, Math.floor(x)), top = Math.max(0, Math.floor(y));
          const right = Math.min(state.width, Math.ceil(x + width)), bottom = Math.min(state.height, Math.ceil(y + height));
          for (let py = top; py < bottom; py++) for (let px = left; px < right; px++) {
            const i = (py * state.width + px) * 4;
            state.pixels[i] = color; state.pixels[i + 1] = color; state.pixels[i + 2] = color; state.pixels[i + 3] = 255;
          }
        },
        getImageData(x: number, y: number, width: number, height: number) {
          const state = stateFor(this.canvas), data = new Uint8ClampedArray(width * height * 4);
          for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
            const from = ((y + py) * state.width + (x + px)) * 4, to = (py * width + px) * 4;
            data.set(state.pixels.subarray(from, from + 4), to);
          }
          return { data, width, height, colorSpace: "srgb" };
        },
        translate() {}, rotate() {}, drawImage() {},
      };
      return context as unknown as CanvasRenderingContext2D;
    },
  });
}
function makeCard(boxes: TestBox[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 220; canvas.height = 120;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#b4b4b4";
  boxes.forEach(box => ctx.fillRect(box.x, box.y, box.width, box.height));
  return canvas;
}
function ocrWords(boxes: TestBox[], confidence = 96) {
  return boxes.map((bbox, index) => ({
    text: ["2369", "8765", "4327"][index % 3]!,
    confidence,
    bbox: { x0: bbox.x, y0: bbox.y, x1: bbox.x + bbox.width, y1: bbox.y + bbox.height },
    block: 1, paragraph: 1, line: 1, word: index + 1,
  }));
}
function workerWith(wordsByCall: Map<number, ReturnType<typeof ocrWords>>) {
  let calls = 0;
  return {
    setParameters: async () => undefined,
    recognize: async () => ({ data: { words: wordsByCall.get(calls++) ?? [] } }),
  };
}
function isBlack(canvas: HTMLCanvasElement, box: TestBox) {
  const data = canvas.getContext("2d")!.getImageData(box.x, box.y, box.width, box.height).data;
  for (let i = 0; i < data.length; i += 4) if (data[i]! > 20 || data[i + 1]! > 20 || data[i + 2]! > 20) return false;
  return true;
}
function isCovered(canvas: HTMLCanvasElement, box: TestBox) {
  const data = canvas.getContext("2d")!.getImageData(box.x, box.y, box.width, box.height).data;
  return data.some((value, index) => index % 4 === 0 && value === 0);
}
function rotateBox(box: TestBox, degrees: number, width: number, height: number): TestBox {
  const radians = degrees * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
  const points = [
    [box.x, box.y], [box.x + box.width, box.y],
    [box.x, box.y + box.height], [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => {
    const dx = x! - width / 2, dy = y! - height / 2;
    return { x: cos * dx - sin * dy + width / 2, y: sin * dx + cos * dy + height / 2 };
  });
  const xs = points.map(point => point.x), ys = points.map(point => point.y);
  const left = Math.floor(Math.min(...xs)), top = Math.floor(Math.min(...ys));
  return { x: left, y: top, width: Math.ceil(Math.max(...xs)) - left, height: Math.ceil(Math.max(...ys)) - top };
}

describe("Aadhaar OCR checksum gate", () => {
  it("accepts a synthetic checksum-valid number (not a real person's Aadhaar)", () => {
    expect(verhoeffValid("236987654327")).toBe(true);
  });
  it("rejects a wrong checksum and non-12-digit input", () => {
    expect(verhoeffValid("236987654326")).toBe(false);
    expect(verhoeffValid("1234")).toBe(false);
  });
});

describe("Aadhaar word-box masking output pixels", () => {
  beforeEach(installPixelCanvas);
  afterEach(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: originalGetContext });
    vi.restoreAllMocks();
  });

  it("masks both the large horizontal number and the small vertical duplicate, leaving only last-four boxes unmasked", async () => {
    const large = [
      { x: 12, y: 75, width: 32, height: 12 },
      { x: 49, y: 75, width: 32, height: 12 },
      { x: 86, y: 75, width: 32, height: 12 },
    ];
    const smallVertical = [
      { x: 170, y: 12, width: 10, height: 10 },
      { x: 170, y: 29, width: 10, height: 10 },
      { x: 170, y: 46, width: 10, height: 10 },
    ];
    const all = [...large, ...smallVertical], canvas = makeCard(all);
    const worker = workerWith(new Map([[0, ocrWords(all)]]));
    const result = await maskAadhaarCanvas(canvas, worker);
    expect(result?.last4).toBe("4327");
    expect(large.slice(0, 2).every(box => isBlack(canvas, box))).toBe(true);
    expect(smallVertical.slice(0, 2).every(box => isBlack(canvas, box))).toBe(true);
    expect(isCovered(canvas, large[2]!)).toBe(false);
    expect(isCovered(canvas, smallVertical[2]!)).toBe(false);
  });

  it.each([
    ["straight", 0],
    ["slightly tilted", 1],
    ["upside down", 5],
  ] as const)("keeps the masked number black on a %s synthetic card", async (_label, ocrCall) => {
    const boxes = [
      { x: 30, y: 35, width: 28, height: 12 },
      { x: 62, y: 35, width: 28, height: 12 },
      { x: 94, y: 35, width: 28, height: 12 },
    ];
    const canvas = makeCard(boxes);
    const degrees = ocrCall === 1 ? -8 : ocrCall === 5 ? 180 : 0;
    const ocrBoxes = degrees ? boxes.map(box => rotateBox(box, degrees, canvas.width, canvas.height)) : boxes;
    const workerWords = ocrCall === 5 ? ocrWords([...ocrBoxes].reverse()) : ocrWords(ocrBoxes);
    const worker = workerWith(new Map([[ocrCall, workerWords]]));
    const result = await maskAadhaarCanvas(canvas, worker);
    expect(result?.last4).toBe("4327");
    const firstEight = ocrCall === 5 ? boxes.slice(1) : boxes.slice(0, 2);
    const lastFour = ocrCall === 5 ? boxes[0]! : boxes[2]!;
    expect(firstEight.every(box => isBlack(canvas, box))).toBe(true);
    expect(isCovered(canvas, lastFour)).toBe(false);
  });

  it("fails closed when a blurry synthetic number has low OCR confidence", async () => {
    const boxes = [
      { x: 30, y: 35, width: 28, height: 12 },
      { x: 62, y: 35, width: 28, height: 12 },
      { x: 94, y: 35, width: 28, height: 12 },
    ];
    const canvas = makeCard(boxes);
    const words = ocrWords(boxes, 20);
    const worker = { setParameters: async () => undefined, recognize: async () => ({ data: { words } }) };
    expect(await maskAadhaarCanvas(canvas, worker)).toBeNull();
    expect(boxes.every(box => !isCovered(canvas, box))).toBe(true);
  });

  it("uses the fast full-resolution path, reports monotonic overall progress, and ignores isolated OCR noise on black masks", async () => {
    const boxes = [
      { x: 30, y: 35, width: 28, height: 12 },
      { x: 62, y: 35, width: 28, height: 12 },
      { x: 94, y: 35, width: 28, height: 12 },
    ];
    const canvas = makeCard(boxes);
    let calls = 0;
    const worker = {
      setParameters: async () => undefined,
      recognize: async () => {
        const call = calls++;
        if (call === 0) return { data: { words: ocrWords(boxes) } };
        if (call === 12) return { data: { words: [{
          text: "8", confidence: 91,
          bbox: { x0: boxes[0]!.x, y0: boxes[0]!.y, x1: boxes[0]!.x + boxes[0]!.width, y1: boxes[0]!.y + boxes[0]!.height },
        }] } };
        return { data: { words: [] } };
      },
    };
    const progress: number[] = [];
    const result = await maskAadhaarCanvas(canvas, worker, undefined, value => progress.push(value));
    expect(result?.last4).toBe("4327");
    expect(calls).toBe(20);
    expect(progress[progress.length - 1]).toBe(100);
    expect(progress.every((value, index) => index === 0 || value >= progress[index - 1]!)).toBe(true);
  });

});
