import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import { enablePush, isIos, isStandalone, pushState } from "@/lib/push";

const ASKED = "sk-alerts-asked";

export function AlertsPrompt() {
  const { state, ready } = useDemoState();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || !state.signedIn) return;
    if (pushState() !== "default" || (isIos() && !isStandalone())) return;
    const showPrompt = () => {
      try {
        if (sessionStorage.getItem(ASKED) === "1") return;
        sessionStorage.setItem(ASKED, "1");
      } catch { /* Continue for this mount if session storage is unavailable. */ }
      setOpen(true);
    };
    const locationSkippedRoute = /^\\/(?:admin|business|worker)(?:\\/|$)/.test(window.location.pathname);
    if (state.profile.role === "Service provider" || locationSkippedRoute) {
      showPrompt();
      return;
    }
    window.addEventListener("saarakaam:location-flow-complete", showPrompt);
    try {
      if (sessionStorage.getItem("sk-location-flow-complete") === "1") showPrompt();
    } catch { /* The location picker will dispatch the completion event. */ }
    return () => window.removeEventListener("saarakaam:location-flow-complete", showPrompt);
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
