import { useEffect, useRef, useState } from "react";
import * as Popup from "@radix-ui/react-dialog";

type Rect = { x: number; y: number; w: number; h: number };
const MAX_BYTES = 400_000;

type Props = { src: string; onSave: (dataUrl: string) => void; onCancel: () => void };

/** "crop" fits the photo inside a card shaped box, "mask" burns solid black boxes into the pixels. */
export function IdPhotoEditor({ mode, review, ...props }: Props & { mode: "crop" | "mask"; review?: boolean | undefined }) {
  return (
    <Popup.Root open onOpenChange={(open) => { if (!open) props.onCancel(); }}>
      <Popup.Portal>
        {/* Must sit above the "Verify your ID" window, which uses z-[100]. */}
        <Popup.Overlay className="fixed inset-0 z-[200] bg-black/80" />
        {/* Outside taps are ignored so a slipped finger does not throw away the work. */}
        <Popup.Content className="fixed left-1/2 top-1/2 z-[201] grid max-h-[95dvh] w-[calc(100%-1rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-lg border border-border bg-background p-4 shadow-xl" onInteractOutside={(e) => e.preventDefault()}>
          <Popup.Title className="text-base font-semibold">{mode === "crop" ? "Aadhaar card box mein set karein" : "Aadhaar number chhupayein"}</Popup.Title>
          <Popup.Description className="sr-only">Aadhaar photo ko upload se pehle theek karein.</Popup.Description>
          {mode === "crop" ? <CardFrameEditor key={props.src} {...props} /> : <MaskEditor {...props} review={review} />}
        </Popup.Content>
      </Popup.Portal>
    </Popup.Root>
  );
}

const button = "min-h-11 rounded-md border border-border bg-background px-3 text-sm font-medium";
// Aadhaar / ID-1 card shape (85.6 x 54 mm).
const FRAME_W = 1400, FRAME_H = 883, MAX_ZOOM = 8, MIN_CARD_PIXELS = 400;

function encodeJpeg(canvas: HTMLCanvasElement) {
  for (const q of [0.86, 0.76, 0.66, 0.54]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if (((url.length - url.indexOf(",") - 1) * 3) / 4 <= MAX_BYTES) return url;
  }
  return "";
}

/** The box stays still; the user moves, zooms and rotates the photo until the card fills it. */
function CardFrameEditor({ src, onSave, onCancel }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0, turns: 0 });
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const next = new Image();
    next.onload = () => setImg(next);
    next.onerror = () => setProblem("Photo open nahi hui.");
    next.src = src;
  }, [src]);

  // Photo size as it looks after rotation, and the scale at which all of it fits in the box.
  const sideways = view.turns % 2 === 1;
  const width = img ? (sideways ? img.naturalHeight : img.naturalWidth) : 1;
  const height = img ? (sideways ? img.naturalWidth : img.naturalHeight) : 1;
  const fit = Math.min(FRAME_W / width, FRAME_H / height);

  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx || !img) return;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, FRAME_W, FRAME_H);
    ctx.save();
    ctx.translate(FRAME_W / 2 + view.x, FRAME_H / 2 + view.y);
    ctx.rotate((view.turns * Math.PI) / 2);
    ctx.scale(fit * view.zoom, fit * view.zoom);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();
  }, [img, view, fit]);

  // Move and zoom together, never letting the photo slide completely out of the box.
  const adjust = (factor: number, moveX = 0, moveY = 0) => {
    setProblem("");
    setView((v) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom * factor)), k = zoom / v.zoom;
      const limitX = Math.max(FRAME_W, width * fit * zoom) / 2, limitY = Math.max(FRAME_H, height * fit * zoom) / 2;
      const clamp = (n: number, limit: number) => Math.min(limit, Math.max(-limit, n));
      return { ...v, zoom, x: clamp(v.x * k + moveX, limitX), y: clamp(v.y * k + moveY, limitY) };
    });
  };

  // Mouse wheel zoom for laptops. A native listener is needed to stop the popup from scrolling.
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); adjust(e.deltaY < 0 ? 1.08 : 1 / 1.08); };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  });

  // Jumps near the front card of a full e-Aadhaar page (bottom left). The user then fine-tunes it.
  const showPageCard = () => {
    const zoom = Math.min(MAX_ZOOM, Math.max(1, FRAME_W / (0.46 * width * fit)));
    setProblem("");
    setView((v) => ({ ...v, zoom, x: 0.23 * width * fit * zoom, y: -0.32 * height * fit * zoom }));
  };

  // One finger drags, two fingers pinch.
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const after = { x: e.clientX, y: e.clientY };
    const toCanvas = FRAME_W / (e.currentTarget.getBoundingClientRect().width || FRAME_W);
    const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, after);
    if (!other) return adjust(1, (after.x - before.x) * toCanvas, (after.y - before.y) * toCanvas);
    const gap = Math.hypot(before.x - other.x, before.y - other.y);
    adjust(gap ? Math.hypot(after.x - other.x, after.y - other.y) / gap : 1,
      ((after.x - before.x) / 2) * toCanvas, ((after.y - before.y) / 2) * toCanvas);
  };
  const release = (e: React.PointerEvent<HTMLCanvasElement>) => { pointers.current.delete(e.pointerId); };

  const save = () => {
    const canvas = ref.current;
    if (!canvas || !img) return;
    // A tall photo left as it is means a full page: only the card should be sent.
    if (view.zoom === 1 && height > width) return setProblem("Zoom karke sirf card ko box mein laayein, poora kagaz nahi.");
    if (FRAME_W / (fit * view.zoom) < MIN_CARD_PIXELS) return setProblem("Card bahut chhota hai. Zoom kam karein ya paas se photo lein.");
    const url = encodeJpeg(canvas);
    if (!url) return setProblem("Photo bahut badi hai.");
    onSave(url);
  };

  return (
    <div className="grid gap-2">
      <p className="text-sm">Apna photo wala hissa dhaanche se milayein: <b>ungli ya mouse se khiskayein</b>, phir <b>+ / −</b> se bada-chhota karein.</p>
      <div className="relative w-full max-w-md overflow-hidden rounded-xl border border-border">
        <canvas
          ref={ref} width={FRAME_W} height={FRAME_H} aria-label="Aadhaar card adjust box"
          className="block h-auto w-full cursor-move touch-none"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
          onPointerMove={move} onPointerUp={release} onPointerCancel={release}
        />
        {/* Ghost of an Aadhaar front, so the user can see where each part should land. Never saved. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-2 rounded-lg border-2 border-dashed border-emerald-600">
          <span className="absolute left-[5%] top-[27%] grid h-[45%] w-[23%] place-items-center rounded border-2 border-dashed border-emerald-600 bg-white/20 text-xs font-semibold text-emerald-800">Photo</span>
          <span className="absolute bottom-[8%] left-[22%] grid h-[15%] w-[56%] place-items-center rounded border-2 border-dashed border-emerald-600 bg-white/20 text-xs font-semibold text-emerald-800">Aadhaar number</span>
        </div>
      </div>
      <div className="flex w-full max-w-md items-center gap-2 text-sm">
        <button type="button" className={button + " w-11 text-xl"} aria-label="Chhota karein" disabled={!img} onClick={() => adjust(1 / 1.15)}>−</button>
        <input type="range" aria-label="Zoom" className="min-h-11 flex-1" min={1} max={MAX_ZOOM} step={0.01} value={view.zoom} onChange={(e) => adjust(Number(e.target.value) / view.zoom)} />
        <button type="button" className={button + " w-11 text-xl"} aria-label="Bada karein" disabled={!img} onClick={() => adjust(1.15)}>+</button>
      </div>
      {img && height > width && <button type="button" className={button} onClick={showPageCard}>Poora Aadhaar page hai? Card dhoondein</button>}
      {problem && <em className="form-error" role="alert">{problem}</em>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button + " w-full !border-emerald-700 !bg-emerald-700 text-white"} disabled={!img} onClick={save}>Card use karein</button>
        <button type="button" className={button} disabled={!img} onClick={() => { setProblem(""); setView((v) => ({ zoom: 1, x: 0, y: 0, turns: (v.turns + 1) % 4 })); }}>Ghumayein</button>
        <button type="button" className={button} disabled={!img} onClick={() => { setProblem(""); setView({ zoom: 1, x: 0, y: 0, turns: 0 }); }}>Reset</button>
        <button type="button" className={button} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function MaskEditor({ src, onSave, onCancel, review }: Props & { review?: boolean | undefined }) {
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
    for (const b of drag ? [...boxes, drag] : boxes) ctx.fillRect(b.x, b.y, b.w, b.h);
  }, [ready, boxes, drag]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget, r = c.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
    return { x: clamp((e.clientX - r.left) * c.width / r.width, c.width), y: clamp((e.clientY - r.top) * c.height / r.height, c.height) };
  };
  const rect = (a: { x: number; y: number }, b: { x: number; y: number }): Rect =>
    ({ x: Math.floor(Math.min(a.x, b.x)), y: Math.floor(Math.min(a.y, b.y)), w: Math.ceil(Math.abs(a.x - b.x)), h: Math.ceil(Math.abs(a.y - b.y)) });

  const save = () => {
    const canvas = ref.current;
    if (!canvas || (!boxes.length && !review)) return setProblem("Pehle number par black box banayein.");
    const url = encodeJpeg(canvas);
    if (!url) return setProblem("Photo bahut badi hai.");
    onSave(url);
  };

  return (
    <div className="grid gap-2">
      <p className="text-sm">{review ? "Dhyan se dekhein. " : ""}Aadhaar number ke pehle 8 digit, VID, enrolment number, QR aur barcode kaale hone chahiye. Kuch dikh raha ho to us par ungli ya mouse se box banayein.</p>
      <canvas
        ref={ref} className="max-h-[70vh] max-w-full touch-none cursor-crosshair justify-self-start rounded-md border border-border"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = point(e); setProblem(""); }}
        onPointerMove={(e) => { if (start.current) setDrag(rect(start.current, point(e))); }}
        onPointerUp={(e) => {
          if (!start.current) return;
          const b = rect(start.current, point(e)); start.current = null; setDrag(null);
          if (b.w > 5 && b.h > 5) setBoxes((all) => [...all, b]);
        }}
        onPointerCancel={() => { start.current = null; setDrag(null); }}
      />
      {problem && <em className="form-error" role="alert">{problem}</em>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={save}>{review ? "Sab chhupa hai, aage badhein" : "Mask lagayein"}</button>
        <button type="button" className={button} disabled={!boxes.length} onClick={() => setBoxes((all) => all.slice(0, -1))}>Undo</button>
        <button type="button" className={button} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
