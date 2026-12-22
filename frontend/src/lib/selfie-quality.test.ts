import { describe, expect, it } from "vitest";
import { assessSelfiePixels } from "@/lib/selfie-quality";

const W = 400, H = 400;
function make(fn: (x: number, y: number) => number) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = Math.max(0, Math.min(255, fn(x, y))), i = (y * W + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; }
  return { data, width: W, height: H };
}
// Large shapes (face, shoulders) plus fine texture (hair, skin, edges).
const detail = (x: number, y: number) =>
  120 + 45 * Math.sin(x / 35) * Math.cos(y / 45) + ((Math.floor(x / 2) * 7 + Math.floor(y / 2) * 13) % 5) * 12 - 24;
function blur(src: ReturnType<typeof make>, r: number) {
  const g = (x: number, y: number) => src.data[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4]!;
  return make((x, y) => { let s = 0, n = 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { s += g(x + dx, y + dy); n++; } return s / n; });
}

describe("assessSelfiePixels", () => {
  it("accepts a well-lit sharp photo", () => expect(assessSelfiePixels(make(detail)).ok).toBe(true));
  it("rejects a blurry photo", () => {
    const r = assessSelfiePixels(blur(make(detail), 2));
    expect(r).toMatchObject({ ok: false, reason: "blurry" });
  });
  it("rejects a very dark photo", () => expect(assessSelfiePixels(make((x, y) => detail(x, y) * 0.2))).toMatchObject({ ok: false, reason: "dark" }));
  it("rejects a covered camera (all black)", () => expect(assessSelfiePixels(make(() => 3)).ok).toBe(false));
  it("rejects an over-exposed photo", () => expect(assessSelfiePixels(make((x, y) => 200 + detail(x, y) * 0.3))).toMatchObject({ ok: false, reason: "bright" }));
  it("rejects a backlit photo with a dark face and bright window behind", () => {
    const r = assessSelfiePixels(make((x, y) => (x > 100 && x < 300 && y > 100 && y < 300 ? detail(x, y) * 0.25 : 235)));
    expect(r).toMatchObject({ ok: false, reason: "backlit" });
  });
  it("rejects a flat, featureless frame", () => expect(assessSelfiePixels(make(() => 128)).ok).toBe(false));
});
