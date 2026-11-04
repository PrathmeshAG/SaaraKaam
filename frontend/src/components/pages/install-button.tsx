// "Install the app" for everyone (Android Chrome shows the real prompt; iPhone needs Add to Home Screen).
import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { isIos, isStandalone, registerWorker } from "@/lib/push";

type Evt = Event & { prompt: () => Promise<void> };
export function InstallButton() {
  const [evt, setEvt] = useState<Evt | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    void registerWorker();
    setDone(isStandalone());
    const on = (e: Event) => (e.preventDefault(), setEvt(e as Evt));
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  if (done) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        if (evt) await evt.prompt();
        else
          toast(
            isIos()
              ? "Tap Share, then “Add to Home Screen”."
              : "Open the browser menu and choose “Install app”.",
          );
      }}
    >
      <span className="settings-icon">
        <Download size={18} />
      </span>
      <span>
        <strong>Install SaaraKaam on your phone</strong>
        <small>Opens like an app, with alerts</small>
      </span>
    </button>
  );
}
