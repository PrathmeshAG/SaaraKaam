// One place that catches Chrome's "install app" event, so every Install button works from any page.
// The browser fires \`beforeinstallprompt\` only once, soon after the site loads. If each button waited for
// its own page to open before listening, it missed the event and could only show a "use the menu" hint.
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { isIos, isStandalone } from "@/lib/push";

type PromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed" }>;
};
export type InstallState = { canPrompt: boolean; installed: boolean };

const SERVER_STATE: InstallState = { canPrompt: false, installed: false };
let deferred: PromptEvent | null = null;
let state: InstallState = SERVER_STATE;
const listeners = new Set<() => void>();
const update = (next: Partial<InstallState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

if (typeof window !== "undefined") {
  state = { canPrompt: false, installed: isStandalone() };
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep the event so our own button can use it
    deferred = e as PromptEvent;
    update({ canPrompt: true });
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    update({ canPrompt: false, installed: true });
    toast.success("SaaraKaam is installed.");
  });
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const getSnapshot = () => state;
const getServerSnapshot = () => SERVER_STATE;

export function useInstallApp() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function manualHint(): string {
  if (isIos()) return "Tap Share, then “Add to Home Screen”.";
  if (typeof navigator !== "undefined" && /android/i.test(navigator.userAgent))
    return "Open the Chrome menu (⋮) and choose “Install app”. If SaaraKaam is already installed, open it from your apps.";
  return "Click the install icon at the right end of the address bar, or open the browser menu and choose “Install SaaraKaam”. If it is already installed, open it from your apps.";
}

/** Opens the real browser install popup. Falls back to a short how-to only when the browser gives no popup. */
export async function installApp(): Promise<void> {
  const evt = deferred;
  if (evt) {
    try {
      await evt.prompt();
      const choice = await evt.userChoice;
      deferred = null; // the browser allows one use per event
      update({ canPrompt: false });
      if (choice?.outcome === "accepted") toast.success("Installing SaaraKaam…");
      return;
    } catch {
      deferred = null;
      update({ canPrompt: false });
    }
  }
  toast(manualHint(), { duration: 9000 });
}
