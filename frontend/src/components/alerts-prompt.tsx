import { useEffect } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import { enablePush, isIos, isStandalone, pushState } from "@/lib/push";
import { isLocationFlowDone, LOCATION_FLOW_EVENT } from "@/lib/location-flow";

// No custom dialog: the browser (Chrome on laptop / phone, or the phone system for an installed
// PWA) shows its own notification permission prompt. We only decide WHEN to ask.
// Once per page load, so while permission is still "default" it comes back every app open.
let askedThisLoad = false;
export function resetAlertsPromptForTests(): void { askedThisLoad = false; }

// Chrome and Edge allow the prompt without a tap. iOS and other browsers need a user gesture,
// so for those we ask on the very first tap instead.
const needsGesture = () => isIos() || !/(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent);

async function askNativeNotificationPermission() {
  if (!("Notification" in window)) return;
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return;
    const cfg = await api<{ push: { publicKey: string } }>("/config").catch(() => null);
    const result = await enablePush(
      cfg?.push.publicKey ?? "",
      (subscription) => api("/me/push", { body: { subscription } }),
      true,
    );
    if (!result.ok) toast.error(result.message);
  } catch {
    toast.error("Could not turn on booking notifications. Try again from Settings.");
  }
}

export function AlertsPrompt() {
  const { state, ready } = useDemoState();

  useEffect(() => {
    if (!ready || !state.signedIn) return;
    if (pushState() !== "default" || (isIos() && !isStandalone())) return;
    let removeGesture = () => {};
    const ask = () => {
      if (askedThisLoad) return;
      askedThisLoad = true;
      if (!needsGesture()) {
        void askNativeNotificationPermission();
        return;
      }
      const onGesture = () => {
        removeGesture();
        void askNativeNotificationPermission();
      };
      removeGesture = () => {
        window.removeEventListener("pointerdown", onGesture, true);
        window.removeEventListener("keydown", onGesture, true);
      };
      window.addEventListener("pointerdown", onGesture, true);
      window.addEventListener("keydown", onGesture, true);
    };
    const skipsLocation = /^\/(?:admin|business|worker|staff|login|register)(?:\/|$)/.test(window.location.pathname);
    if (state.profile.role === "Service provider" || skipsLocation || isLocationFlowDone()) {
      ask();
      return () => removeGesture();
    }
    window.addEventListener(LOCATION_FLOW_EVENT, ask);
    return () => {
      window.removeEventListener(LOCATION_FLOW_EVENT, ask);
      removeGesture();
    };
  }, [ready, state.signedIn, state.profile.role]);

  return null;
}
