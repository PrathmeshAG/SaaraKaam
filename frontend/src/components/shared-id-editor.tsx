import { useEffect, useRef, useState } from "react";

type Rect = { x: number; y: number; w: number; h: number };
const MAX_BYTES = 400_000;

/** Draw on an ID photo: "crop" keeps only the dragged area, "mask" burns solid black boxes into the pixels. */
export function IdPhotoEditor({ src, mode, onSave, onCancel }: {
  src: string; mode: "crop" | "mask"; onSave: (dataUrl: string) => void; onCancel: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [boxes, setBoxes] = useState<Rect[]>([]);
  const [drag, setDrag] = useState<Rect | null>(null);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    setReady(false); setBoxes([]);
    const img = new Image();
    img.onload = () => { image.current = img; setReady(true); };
    img.onerror = () => setProblem("Photo open nahi hui.");
    img.src = src;
  }, [src]);

  useEffect(() => {
    const canvas = ref.current, img = image.current;
    if (!ready || !canvas || !img) return;
    const scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.round(img.naturalWidth * scale), height = Math.round(img.naturalHeight * scale);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, width, height);
    ctx.fillStyle = "#000";
    if (mode === "mask") for (const b of drag ? [...boxes, drag] : boxes) ctx.fillRect(b.x, b.y, b.w, b.h);
    else {
      const b = drag ?? boxes[0];
      if (b) { ctx.strokeStyle = "#16a34a"; ctx.lineWidth = Math.max(3, width / 200); ctx.strokeRect(b.x, b.y, b.w, b.h); }
    }
  }, [ready, boxes, drag, mode]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget, r = c.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
    return { x: clamp((e.clientX - r.left) * c.width / r.width, c.width), y: clamp((e.clientY - r.top) * c.height / r.height, c.height) };
  };
  const rect = (a: { x: number; y: number }, b: { x: number; y: number }): Rect =>
    ({ x: Math.floor(Math.min(a.x, b.x)), y: Math.floor(Math.min(a.y, b.y)), w: Math.ceil(Math.abs(a.x - b.x)), h: Math.ceil(Math.abs(a.y - b.y)) });

  const save = () => {
    const canvas = ref.current;
    if (!canvas || !boxes.length) return setProblem(mode === "crop" ? "Pehle card ke upar box banayein." : "Pehle number par black box banayein.");
    let out = canvas;
    if (mode === "crop") {
      const b = boxes[0]!, ratio = b.w / b.h;
      if (ratio < 1.35 || ratio > 2) return setProblem("Sirf card select karein (aadi/landscape patti), poora kagaz nahi.");
      if (b.w < 400) return setProblem("Card bahut chhota hai. Paas se photo lein.");
      out = document.createElement("canvas"); out.width = b.w; out.height = b.h;
      // Draw from the original image so the green guide line is not saved.
      const img = image.current!, k = img.naturalWidth / canvas.width;
      out.getContext("2d")!.drawImage(img, b.x * k, b.y * k, b.w * k, b.h * k, 0, 0, b.w, b.h);
    }
    for (const q of [0.86, 0.76, 0.66, 0.54]) {
      const url = out.toDataURL("image/jpeg", q);
      if (((url.length - url.indexOf(",") - 1) * 3) / 4 <= MAX_BYTES) return onSave(url);
    }
    setProblem("Photo bahut badi hai.");
  };

  const button = "min-h-11 rounded-md border border-border bg-background px-3 text-sm font-medium";
  return (
    <div className="grid gap-2">
      <p className="text-sm">{mode === "crop" ? "Ungli/mouse se sirf Aadhaar card (neeche wala front card) par box banayein." : "Aadhaar number ke pehle 8 digits, VID aur QR par box banayein. Sirf aakhri 4 digits dikhne chahiye."}</p>
      <canvas
        ref={ref} className="max-h-[70vh] max-w-full touch-none cursor-crosshair justify-self-start rounded-md border border-border"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = point(e); setProblem(""); }}
        onPointerMove={(e) => { if (start.current) setDrag(rect(start.current, point(e))); }}
        onPointerUp={(e) => {
          if (!start.current) return;
          const b = rect(start.current, point(e)); start.current = null; setDrag(null);
          if (b.w > 5 && b.h > 5) setBoxes((all) => (mode === "crop" ? [b] : [...all, b]));
        }}
        onPointerCancel={() => { start.current = null; setDrag(null); }}
      />
      {problem && <em className="form-error" role="alert">{problem}</em>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={save}>{mode === "crop" ? "Card use karein" : "Mask lagayein"}</button>
        <button type="button" className={button} disabled={!boxes.length} onClick={() => setBoxes((all) => all.slice(0, -1))}>Undo</button>
        <button type="button" className={button} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
