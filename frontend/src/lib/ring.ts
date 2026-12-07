// Booking request ringtone with a bundled audio file and the original oscillator tone as fallback.
// Sound starts after the existing user-gesture unlock and keeps looping until the request is closed.
const OFF_KEY = "sabkaam:ring-off";
const EVERY_MS = 2600;
const RINGTONE_SOURCES = [
  { src: "/booking-ring.mp3", type: "audio/mpeg" },
  { src: "/bookind_Ring.mpeg", type: "audio/mpeg" },
] as const;
let ctx: AudioContext | null = null;
let timer: number | undefined;
let ringing = false;
let customAudioActive = false;
let soundUnlocked = false;
let ringtone: HTMLAudioElement | null = null;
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
export const isRinging = () => ringing;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  return ctx;
}

function ringtoneAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!ringtone) {
    const player = new Audio();
    const supportedSources = RINGTONE_SOURCES.filter((source) => player.canPlayType(source.type) !== "");
    if (supportedSources.length === 0) return null;
    for (const source of supportedSources) {
      const element = document.createElement("source");
      element.src = source.src;
      element.type = source.type;
      player.appendChild(element);
    }
    player.preload = "auto";
    player.loop = true;
    player.volume = 0.9;
    player.onerror = () => startOscillatorFallback();
    player.load();
    ringtone = player;
  }
  return ringtone;
}

/** Original oscillator ringtone retained as a fallback if the MPEG cannot load or play. */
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

function startOscillatorFallback(): void {
  if (!ringing || !customAudioActive) return;
  customAudioActive = false;
  if (ringtone) {
    ringtone.pause();
    try {
      ringtone.currentTime = 0;
    } catch {
      /* media metadata may not be available yet */
    }
  }
  const c = audioContext();
  if (!c || c.state !== "running") {
    ringing = false;
    return;
  }
  burst(c);
  timer = window.setInterval(() => {
    if (ringing && c.state === "running") burst(c);
  }, EVERY_MS);
}

/** Starts ringing. Returns false when muted or the browser needs a user tap first. */
export function startRing(): boolean {
  if (ringing) return true;
  if (ringMuted()) return false;

  const player = ringtoneAudio();
  if (player && soundUnlocked) {
    ringing = true;
    customAudioActive = true;
    try {
      const playback = player.play();
      void playback.catch(() => startOscillatorFallback());
      try {
        navigator.vibrate?.([350, 150, 350]);
      } catch {
        /* not every phone can vibrate */
      }
      return true;
    } catch {
      startOscillatorFallback();
      return ringing;
    }
  }

  const c = audioContext();
  if (!c) return false;
  void c.resume().catch(() => undefined);
  if (c.state !== "running") return false;
  ringing = true;
  burst(c);
  timer = window.setInterval(() => {
    if (ringing && c.state === "running") burst(c);
  }, EVERY_MS);
  return true;
}

export function stopRing(): void {
  ringing = false;
  customAudioActive = false;
  if (timer !== undefined) window.clearInterval(timer);
  timer = undefined;
  if (ringtone) {
    ringtone.pause();
    try {
      ringtone.currentTime = 0;
    } catch {
      /* media metadata may not be available yet */
    }
  }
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
/** Existing gesture-unlock entry point; no separate autoplay flow is introduced. */
export function unlockSound(): void {
  soundUnlocked = true;
  const c = audioContext();
  if (c && c.state !== "running") void c.resume().catch(() => undefined);
}
