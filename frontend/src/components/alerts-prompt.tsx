import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import { enablePush, isIos, isStandalone, pushState } from "@/lib/push";
import { isLocationFlowDone, LOCATION_FLOW_EVENT } from "@/lib/location-flow";

// Once per page load (not per session): while permission is still "default" the dialog
// comes back every time the app is opened, like other apps. Granting or blocking ends it.
let shownThisLoad = false;
export function resetAlertsPromptForTests(): void { shownThisLoad = false; }

export function AlertsPrompt() {
  const { state, ready } = useDemoState();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || !state.signedIn) return;
    if (pushState() !== "default" || (isIos() && !isStandalone())) return;
    const showPrompt = () => {
      if (shownThisLoad) return;
      shownThisLoad = true;
      setOpen(true);
    };
    const locationSkippedRoute = /^\/(?:admin|business|worker|staff|login|register)(?:\/|$)/.test(window.location.pathname);
    if (state.profile.role === "Service provider" || locationSkippedRoute || isLocationFlowDone()) {
      showPrompt();
      return;
    }
    window.addEventListener(LOCATION_FLOW_EVENT, showPrompt);
    return () => window.removeEventListener(LOCATION_FLOW_EVENT, showPrompt);
  }, [ready, state.signedIn, state.profile.role]);

  const allowNotifications = async () => {
    if (!("Notification" in window)) {
      setOpen(false);
      return;
    }
    setBusy(true);
    try {
      // This browser permission request is deliberately the first async operation in the tap handler.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setOpen(false);
        return;
      }
      const cfg = await api<{ push: { publicKey: string } }>("/config").catch(() => null);
      const result = await enablePush(cfg?.push.publicKey ?? "", (subscription) =>
        api("/me/push", { body: { subscription } }),
        true,
      );
      (result.ok ? toast.success : toast.error)(result.message);
      setOpen(false);
    } catch {
      toast.error("Could not turn on booking notifications. Try again from Settings.");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="notification-permission-root">
      <section className="notification-permission-dialog" role="dialog" aria-modal="true" aria-labelledby="notification-permission-title">
        <h2 id="notification-permission-title">Booking updates ke liye notifications allow karein</h2>
        <p>Booking requests aur important updates ka alert paane ke liye notifications on karein.</p>
        <Button type="button" disabled={busy} onClick={() => void allowNotifications()}>
          {busy ? "Enabling…" : "Allow notifications"}
        </Button>
      </section>
    </div>,
    document.body,
  );
}
