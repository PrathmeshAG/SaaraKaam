// A phone-like ring for a new booking request, made with the browser's own sound engine, so there is no sound file to load.
// It rings every few seconds until the request is answered or lapses. A worker can switch it off. Browsers only allow
// sound after the person has touched the page once, so a blocked ring reports false and the screen asks for one tap.
const OFF_KEY = "sabkaam:ring-off";
const EVERY_MS = 2600;
let ctx: AudioContext | null = null;
let timer: number | undefined;
const activeOscillators = new Set<OscillatorNode>();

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
      activeOscillators.add(osc);
      osc.onended = () => activeOscillators.delete(osc);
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
  for (const oscillator of activeOscillators) {
    try {
      oscillator.stop();
    } catch {
      /* it may already have stopped */
    }
  }
  activeOscillators.clear();
  try {
    if (typeof navigator !== "undefined") navigator.vibrate?.(0);
  } catch {
    /* not every phone can vibrate */
  }
}

/** One stop entry point for the in-page ring and this booking's phone notification. */
export function stopBookingAlert(bookingId?: string): void {
  stopRing();
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.ready
    .then(async (registration) => {
      const tag = bookingId ? `req-${bookingId}` : undefined;
      const notifications = await registration.getNotifications(tag ? { tag } : {});
      for (const notification of notifications) {
        const id = (notification.data as { bookingId?: string } | null)?.bookingId;
        if (id && (!bookingId || id === bookingId || notification.tag === tag)) notification.close();
      }
      /* The page can close its own notifications directly; do not echo a stop message back to the worker. */
    })
    .catch(() => undefined);
}
/** Call from a tap: lets the browser play sound from now on. */
export function unlockSound(): void {
  const c = audio();
  if (c && c.state !== "running") void c.resume().catch(() => undefined);
}
