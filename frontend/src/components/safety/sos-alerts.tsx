import { useEffect, useState } from "react";
import { api, ApiError, apiEnabled } from "@/lib/api";

type Alert = { id: string; bookingId: string; by: string; name: string; phone: string; otherName: string; otherPhone: string; address: string; service: string; lat: number | null; lng: number | null; createdAt: string; updatedAt: string };

/** Open SOS alerts, shown on every admin screen. Checks every 15 seconds. */
export function SosAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    try {
      const r = await api<{ alerts: Alert[] }>("/admin/sos", { admin: true });
      setAlerts(r?.alerts ?? []); setFailed(false);
    } catch (e) {
      // Reviewers may not see SOS alerts, so their "not allowed" answer is not a failure.
      setFailed(!(e instanceof ApiError && e.status === 403));
    }
  };
  useEffect(() => {
    if (!apiEnabled) return;
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => clearInterval(timer);
  }, []);
  if (!alerts.length && !failed) return null;
  return (
    <div role="alert" className="mb-4 grid gap-2">
      {failed && <p className="rounded-md border border-red-600 p-2 text-sm">SOS alerts load nahi ho rahe. Page refresh karein.</p>}
      {alerts.map((a) => (
        <div key={a.id} className="grid gap-1 rounded-lg border-2 border-red-600 bg-red-50 p-3 text-sm text-red-950">
          <strong>SOS: {a.name} ({a.by}), {a.service}</strong>
          <span><a className="underline" href={`tel:${a.phone}`}>{a.phone || "phone nahi"}</a>, saamne: {a.otherName} <a className="underline" href={`tel:${a.otherPhone}`}>{a.otherPhone}</a></span>
          <span>{a.address} (booking {a.bookingId})</span>
          {a.lat !== null && a.lng !== null
            ? <a className="font-semibold underline" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${a.lat},${a.lng}`}>Live location kholein</a>
            : <span>Location abhi nahi mili.</span>}
          <span>Aakhri update: {new Date(a.updatedAt).toLocaleTimeString("en-IN")}</span>
          <button type="button" className="min-h-10 justify-self-start rounded-md border border-red-700 px-3" onClick={() => void api(`/admin/sos/${encodeURIComponent(a.id)}/close`, { admin: true, method: "POST", body: {} }).then(load)}>Sab theek, band karein</button>
        </div>
      ))}
    </div>
  );
}
