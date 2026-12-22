import { useEffect, useRef, useState } from "react";
import { api, apiEnabled } from "@/lib/api";

/** Two taps to send, so a pocket touch does not raise an alarm. Location is shared while this page stays open. */
export function SosButton({ bookingId }: { bookingId: string }) {
  const [step, setStep] = useState<"idle" | "confirm" | "on">("idle");
  const [note, setNote] = useState("");
  const watch = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const position = useRef<{ lat: number; lng: number } | null>(null);
  // True until the server has accepted this press once.
  const pressing = useRef(false);
  const lastSent = useRef(0);

  const stop = () => {
    if (watch.current !== null) navigator.geolocation?.clearWatch(watch.current);
    if (timer.current) clearInterval(timer.current);
    watch.current = timer.current = null;
  };
  useEffect(() => stop, []);

  const send = async () => {
    try {
      lastSent.current = Date.now();
      const r = await api<{ closed?: boolean }>(`/bookings/${encodeURIComponent(bookingId)}/sos`, { body: { ...position.current, start: pressing.current }, retries: 2 });
      pressing.current = false;
      if (r?.closed) {
        stop(); position.current = null; setStep("idle");
        return;
      }
      setNote(position.current ? "Team ko alert aur location bhej di gayi." : "Team ko alert bhej diya. Location abhi nahi mili.");
    } catch {
      setNote("Alert nahi gaya. Turant 112 par call karein.");
    }
  };
  const start = () => {
    setStep("on");
    pressing.current = true;
    // The alert goes first; it must not wait for GPS.
    void send();
    watch.current = navigator.geolocation?.watchPosition(
      (p) => {
        const next = { lat: p.coords.latitude, lng: p.coords.longitude };
        const moved = next.lat !== position.current?.lat || next.lng !== position.current?.lng;
        const first = !position.current;
        position.current = next;
        // New places go at once, at most one every 5 seconds; the 20 second timer covers the rest.
        if (first || (moved && Date.now() - lastSent.current >= 5_000)) void send();
      },
      () => setNote("Location band hai. Phone mein location allow karein aur 112 par call karein."),
      { enableHighAccuracy: true },
    ) ?? null;
    timer.current = setInterval(() => void send(), 20_000);
  };

  if (!apiEnabled) return null;
  const red = "min-h-11 rounded-md bg-red-700 px-4 text-sm font-semibold text-white";
  return (
    <div className="my-3 grid gap-2 rounded-lg border border-red-300 p-3 text-sm">
      {step === "idle" && <button type="button" className={red} onClick={() => setStep("confirm")}>SOS</button>}
      {step === "confirm" && (
        <div className="flex gap-2">
          <button type="button" className={red + " flex-1"} onClick={start}>Haan, madad chahiye</button>
          <button type="button" className="min-h-11 rounded-md border border-border px-4" onClick={() => setStep("idle")}>Cancel</button>
        </div>
      )}
      {step === "on" && (
        <>
          <p role="alert" className="font-semibold text-red-800">{note || "Alert bhej rahe hain..."}</p>
          <p>Yeh page khula rakhein, tabhi live location jaati rahegi.</p>
          <button type="button" className="min-h-11 rounded-md border border-border" onClick={() => { stop(); position.current = null; setStep("idle"); }}>Location bhejna band karein</button>
        </>
      )}
      <a className="font-semibold text-red-800 underline" href="tel:112">Khatra ho to turant 112 par call karein</a>
    </div>
  );
}
