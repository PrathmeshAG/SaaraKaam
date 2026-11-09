import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { AlertText } from "@/components/otp-text";
import { useDemoState } from "@/lib/demo-state";

/**
 * A new alert (booking accepted, payment done, new message...) pops up on screen while the app is open,
 * so the person does not have to notice a small dot. Alerts that were already there when the app opened are not repeated.
 * When the app is closed, the phone alert (Web Push) does this job instead.
 */
export function NotificationPopups() {
  const { state, ready } = useDemoState();
  const router = useRouter();
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!ready || !state.serverLive) return;
    if (seen.current === null) {
      seen.current = new Set(state.notifications.map((n) => n.id));
      return;
    }
    const fresh = state.notifications.filter((n) => !seen.current!.has(n.id));
    for (const n of fresh) seen.current.add(n.id);
    if (!state.settings.notificationsOn) return;
    // Oldest first, and never a flood: more than three at once become one line.
    const shown = fresh.filter((n) => !n.read).reverse();
    if (shown.length === 0) return;
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(150);
    const open = (to: string) => () => {
      if (to.startsWith("/")) router.history.push(to);
    };
    if (shown.length > 3) {
      toast(`${shown.length} new alerts`, {
        description: shown[0]?.title ?? "",
        duration: 10_000,
        action: { label: "Open", onClick: open("/notifications") },
      });
      return;
    }
    for (const n of shown)
      toast(n.title, {
        description: <AlertText text={n.text} />,
        duration: 10_000,
        action: n.to ? { label: "Open", onClick: open(n.to) } : undefined,
      });
  }, [state.notifications, state.serverLive, state.settings.notificationsOn, ready, router]);

  // Signing out starts the next person from a clean slate.
  useEffect(() => {
    if (!state.serverLive) seen.current = null;
  }, [state.serverLive]);

  return null;
}
