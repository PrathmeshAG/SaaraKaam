// Sends script errors from people's browsers to the server log (and Sentry, when the server has it).
import { apiEnabled } from "@/lib/api";

const BASE = (import.meta.env["VITE_API_URL"] as string | undefined)?.replace(/\/$/, "") ?? "";
let installed = false;
let sent = 0;

function report(message: string, stack = "") {
  if (!apiEnabled || sent >= 5) return; // a broken page must not flood the server
  sent += 1;
  try {
    void fetch(`${BASE}/client-error`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: message.slice(0, 300),
        stack: stack.slice(0, 1500),
        page: window.location.pathname.slice(0, 200),
      }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* reporting must never cause another error */
  }
}

export function installErrorReporter() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e) =>
    report(e.message || "Script error", e.error?.stack ?? ""),
  );
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason as { message?: string; stack?: string } | string | undefined;
    report(
      typeof r === "string" ? r : (r?.message ?? "Unhandled promise rejection"),
      typeof r === "object" ? (r?.stack ?? "") : "",
    );
  });
}
