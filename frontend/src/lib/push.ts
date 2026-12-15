import { API_BASE } from "@/lib/api";
// Phone alerts (Web Push) in the browser. Free, works on Android Chrome even when the app is closed.
// This file only covers the browser half: permission, installing the app, and a local test alert.
// Sending real alerts needs a server that holds the worker's push subscription (see public/sw.js).

export type PushState = "unsupported" | "default" | "granted" | "denied";

export function pushState(): PushState {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    !("serviceWorker" in navigator)
  )
    return "unsupported";
  return Notification.permission;
}

export async function registerWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    // The address goes in the file's URL so the Accept / Reject buttons on a phone alert know where to send the answer.
    const file = API_BASE ? `/sw.js?api=${encodeURIComponent(API_BASE)}` : "/sw.js";
    return await navigator.serviceWorker.register(file, { scope: "/" });
  } catch {
    return null;
  }
}

export async function askForPush(): Promise<PushState> {
  if (pushState() === "unsupported") return "unsupported";
  const result = await Notification.requestPermission();
  return result;
}

/** Shows a local alert exactly the way a pushed one will look. Returns false if it could not. */
export async function showTestAlert(): Promise<boolean> {
  if (pushState() !== "granted") return false;
  const options: NotificationOptions = {
    body: "Anjali · Dharampeth · tomorrow 10 AM. Open SaaraKaam to accept.",
    icon: "/icon-192.png",
    tag: "sabkaam-test",
  };
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      await reg.showNotification("New booking request (test)", options);
      return true;
    }
    new Notification("New booking request (test)", options);
    return true;
  } catch {
    return false;
  }
}

export type InstallPrompt = {
  prompt: () => Promise<void>;
  outcome: () => Promise<"accepted" | "dismissed">;
};
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);
export const isIos = () =>
  typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);

const b64ToBytes = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
/** Asks permission, subscribes this browser and gives the subscription to the server. Returns a message for the person. */
export async function enablePush(
  publicKey: string,
  send: (subscription: unknown) => Promise<unknown>,
  permissionAlreadyGranted = false,
): Promise<{ ok: boolean; message: string }> {
  if (!publicKey)
    return { ok: false, message: "Phone alerts are not switched on by the SaaraKaam team yet." };
  const state = permissionAlreadyGranted ? pushState() : await askForPush();
  if (state === "unsupported")
    return { ok: false, message: "This browser cannot show phone alerts." };
  if (state !== "granted")
    return {
      ok: false,
      message: "Alerts are blocked. Allow notifications for this site in your browser settings.",
    };
  const reg = (await registerWorker()) ?? (await navigator.serviceWorker.ready);
  try {
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: b64ToBytes(publicKey) as BufferSource,
      }));
    await send(sub.toJSON());
    return { ok: true, message: "Phone alerts are on for this device." };
  } catch {
    return { ok: false, message: "Could not turn on alerts. Try again." };
  }
}
