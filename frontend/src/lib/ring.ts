// A phone-like ring for a new booking request, made with the browser's own sound engine, so there is no sound file to load.
// It rings every few seconds until the request is answered or lapses. A worker can switch it off. Browsers only allow
// sound after the person has touched the page once, so a blocked ring reports false and the screen asks for one tap.
const OFF_KEY = "sabkaam:ring-off";
const EVERY_MS = 2600;
let ctx: AudioContext | null = null;
let timer: number | undefined;

export function ringMuted(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}
export function setRingMuted(off: boolean): void {
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {
    /* storage can be blocked: the choice then lasts until the page closes */
  }
  if (off) stopRing();
}
export const isRinging = () => timer !== undefined;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  return ctx;
}

/** Two short double-rings, like a phone call. */
function burst(c: AudioContext) {
  const t0 = c.currentTime + 0.02;
  for (const offset of [0, 0.55]) {
    for (const freq of [440, 480]) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = t0 + offset;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.35, start + 0.04);
      gain.gain.setValueAtTime(0.35, start + 0.38);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      osc.connect(gain).connect(c.destination);
      osc.start(start);
      osc.stop(start + 0.5);
    }
  }
  try {
    navigator.vibrate?.([350, 150, 350]);
  } catch {
    /* not every phone can vibrate */
  }
}

/** Starts ringing. Returns false when it could not (muted, or the browser wants a tap first). */
export function startRing(): boolean {
  if (timer !== undefined) return true;
  if (ringMuted()) return false;
  const c = audio();
  if (!c) return false;
  void c.resume().catch(() => undefined);
  if (c.state !== "running") return false;
  burst(c);
  timer = window.setInterval(() => {
    if (c.state === "running") burst(c);
  }, EVERY_MS);
  return true;
}
export function stopRing(): void {
  if (timer !== undefined) window.clearInterval(timer);
  timer = undefined;
}
/** Call from a tap: lets the browser play sound from now on. */
export function unlockSound(): void {
  const c = audio();
  if (c && c.state !== "running") void c.resume().catch(() => undefined);
}
