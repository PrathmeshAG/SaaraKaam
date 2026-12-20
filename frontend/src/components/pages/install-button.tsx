// "Install the app" row on the Settings page. Opens the real install popup on Android and on laptop
// Chrome / Edge; iPhone shows how to Add to Home Screen.
import { Download } from "lucide-react";
import { useEffect } from "react";
import { installApp, useInstallApp } from "@/lib/install";
import { registerWorker } from "@/lib/push";

export function InstallButton() {
  const { installed } = useInstallApp();
  useEffect(() => {
    void registerWorker();
  }, []);
  if (installed) return null;
  return (
    <button type="button" onClick={() => void installApp()}>
      <span className="settings-icon">
        <Download size={18} />
      </span>
      <span>
        <strong>Install SaaraKaam on your phone or laptop</strong>
        <small>Opens like an app, with alerts</small>
      </span>
    </button>
  );
}

/** Small link-style install button for the website footer. Hidden once the app is installed. */
export function FooterInstallButton() {
  const { installed } = useInstallApp();
  if (installed) return null;
  return (
    <button type="button" className="v2-footer-install" onClick={() => void installApp()}>
      <Download size={15} /> Install the app
    </button>
  );
}
