import { useEffect } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import { enablePush, pushState } from "@/lib/push";

const ASKED = "sk-alerts-asked";

/**
 * Once, a few seconds after a person signs in on a device that can show phone alerts, offer to turn them on.
 * Booking alerts matter most when the app is closed. The browser's own permission window opens only after a tap.
 */
export function AlertsPrompt() {
  const { state, ready } = useDemoState();
  useEffect(() => {
    if (!ready || !state.serverLive || !state.settings.notificationsOn) return;
    if (pushState() !== "default") return;
    try {
      if (localStorage.getItem(ASKED)) return;
    } catch {
      return;
    }
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(ASKED, "1");
      } catch {
        /* private mode: ask again next time */
      }
      toast("Get booking alerts on this phone", {
        description: "Turn on alerts to hear about bookings, even when the app is closed.",
        duration: 20_000,
        action: {
          label: "Turn on",
          onClick: () => {
            void (async () => {
              const cfg = await api<{ push: { publicKey: string } }>("/config").catch(() => null);
              const r = await enablePush(cfg?.push.publicKey ?? "", (subscription) =>
                api("/me/push", { body: { subscription } }),
              );
              (r.ok ? toast.success : toast.error)(r.message);
            })();
          },
        },
      });
    }, 6000);
    return () => window.clearTimeout(t);
  }, [ready, state.serverLive, state.settings.notificationsOn]);
  return null;
}
