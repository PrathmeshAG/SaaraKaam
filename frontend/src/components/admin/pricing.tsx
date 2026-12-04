import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/sabkaam";
import { WORKER_PLANS, type WorkerPlanId } from "@/lib/payments";
import { formatWorkerPlanOfferEnd, isoToIstDateTimeInput, istDateTimeInputToIso } from "@/lib/worker-plan-pricing";

type Entry = { actualPrice: number; offerPrice: number | null; offerActive: boolean; offerEndsAt?: string | null };
type Response = { plans: Record<WorkerPlanId, Entry> };
type Draft = { actualPrice: string; offerPrice: string; offerActive: boolean; offerEndsAt: string; reason: string };

const emptyDraft: Draft = { actualPrice: "", offerPrice: "", offerActive: false, offerEndsAt: "", reason: "" };

export function AdminWorkerPlanPricingPage() {
  const [saved, setSaved] = useState<Record<WorkerPlanId, Entry> | null>(null);
  const [selected, setSelected] = useState<WorkerPlanId>("mistri");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true); setError("");
    try {
      const data = await api<Response>("/admin/worker-plan-pricing", { admin: true });
      setSaved(data.plans);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load pricing.");
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const current = saved?.[selected];
  useEffect(() => {
    if (!current) return;
    setDraft({
      actualPrice: String(current.actualPrice),
      offerPrice: current.offerPrice === null ? "" : String(current.offerPrice),
      offerActive: current.offerActive,
      offerEndsAt: current.offerEndsAt ? isoToIstDateTimeInput(current.offerEndsAt) : "",
      reason: "",
    });
  }, [selected, saved]);

  const plan = WORKER_PLANS.find((p) => p.id === selected)!;
  const preview = useMemo(() => {
    const actual = Number(draft.actualPrice);
    const offer = Number(draft.offerPrice);
    const active = draft.offerActive && Number.isSafeInteger(offer) && offer > 0 && offer < actual && (!draft.offerEndsAt || Date.parse(istDateTimeInputToIso(draft.offerEndsAt)) > Date.now());
    return { actual, price: active ? offer : actual, active };
  }, [draft.actualPrice, draft.offerPrice, draft.offerActive, draft.offerEndsAt]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d+$/.test(draft.actualPrice) || Number(draft.actualPrice) < 1 || Number(draft.actualPrice) > 100000) {
      setError("Actual price must be a whole rupee amount between ₹1 and ₹1,00,000."); return;
    }
    if (draft.offerPrice && (!/^\d+$/.test(draft.offerPrice) || Number(draft.offerPrice) < 1 || Number(draft.offerPrice) >= Number(draft.actualPrice))) {
      setError("Offer price must be a whole rupee amount below actual price."); return;
    }
    if (draft.offerActive && !draft.offerPrice) { setError("Enter an offer price before activating the offer."); return; }
    if (draft.offerEndsAt && Date.parse(istDateTimeInputToIso(draft.offerEndsAt)) <= Date.now()) { setError("Offer end date must be in the future."); return; }
    if (draft.reason.trim().length < 10) { setError("Reason must contain at least 10 characters."); return; }
    const next = { actualPrice: Number(draft.actualPrice), offerPrice: draft.offerPrice ? Number(draft.offerPrice) : null,
      offerActive: draft.offerActive, offerEndsAt: draft.offerEndsAt ? istDateTimeInputToIso(draft.offerEndsAt) : null };
    const oldOfferLive = Boolean(current?.offerActive && current.offerPrice !== null &&
      (!current.offerEndsAt || Date.parse(current.offerEndsAt) > Date.now()));
    const oldPrice = current ? (oldOfferLive ? current.offerPrice! : current.actualPrice) : 0;
    const newPrice = next.offerActive && next.offerPrice !== null ? next.offerPrice : next.actualPrice;
    if (!window.confirm(`Confirm ${plan.name} pricing change?\nCurrent customer charge: ${formatINR(oldPrice)}\nNew customer charge: ${formatINR(newPrice)}\nActual: ${formatINR(next.actualPrice)}\nOffer: ${next.offerPrice === null ? "Off" : formatINR(next.offerPrice)}`)) return;
    setSaving(true); setError("");
    try {
      const data = await api<Response>("/admin/worker-plan-pricing", { method: "PUT", admin: true,
        body: { planId: selected, ...next, reason: draft.reason.trim() } });
      setSaved(data.plans);
      setDraft((d) => ({ ...d, reason: "" }));
      toast.success("Worker plan pricing saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save pricing.");
    } finally { setSaving(false); }
  };

  if (loading) return <section className="admin-card p-6" role="status">Loading worker plan pricing…</section>;
  if (!saved) return <section className="admin-card p-6" role="alert"><p>{error || "Pricing could not be loaded."}</p><Button type="button" variant="outline" onClick={() => void load()}>Retry</Button></section>;

  return <section className="grid gap-5">
    <div className="admin-card p-5">
      <h2 className="text-lg font-semibold">Worker plan pricing</h2>
      <p className="mt-1 text-sm text-muted-foreground">Enter customer-facing prices in whole rupees, including 18% GST. Razorpay charges the effective price exactly.</p>
      <label className="mt-4 block text-sm font-medium">Plan
        <select className="mt-1 block w-full rounded-md border bg-background p-2" value={selected} onChange={(e) => setSelected(e.target.value as WorkerPlanId)}>
          {WORKER_PLANS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
    </div>
    <form className="admin-card grid gap-4 p-5" onSubmit={save}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Actual price (GST included)
          <input className="rounded-md border bg-background p-2" type="number" min="1" max="100000" step="1" value={draft.actualPrice} onChange={(e) => setDraft((d) => ({ ...d, actualPrice: e.target.value }))} required />
        </label>
        <label className="grid gap-1 text-sm">Offer price (GST included)
          <input className="rounded-md border bg-background p-2" type="number" min="1" max="100000" step="1" value={draft.offerPrice} onChange={(e) => setDraft((d) => ({ ...d, offerPrice: e.target.value }))} placeholder="Leave blank for no offer" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.offerActive} onChange={(e) => setDraft((d) => ({ ...d, offerActive: e.target.checked }))} /> Activate offer</label>
      <label className="grid gap-1 text-sm">Offer end date and time (IST, optional)
        <input className="rounded-md border bg-background p-2" type="datetime-local" value={draft.offerEndsAt} onChange={(e) => setDraft((d) => ({ ...d, offerEndsAt: e.target.value }))} />
      </label>
      <div className="rounded-lg border p-4">
        <h3 className="font-semibold">Live plan-card preview · {plan.name}</h3>
        <p className="mt-2 text-sm text-muted-foreground">Customer charge</p>
        {preview.active && <p className="text-sm"><s>{formatINR(preview.actual)}</s> <span className="font-semibold">Launch offer</span></p>}
        <p className="text-2xl font-bold">{Number.isFinite(preview.price) && preview.price > 0 ? formatINR(preview.price) : "Enter a valid price"}</p>
        {draft.offerActive && draft.offerEndsAt && <p className="text-xs text-muted-foreground">Offer ends {formatWorkerPlanOfferEnd(istDateTimeInputToIso(draft.offerEndsAt))}</p>}
      </div>
      <label className="grid gap-1 text-sm">Mandatory reason (min. 10 characters)
        <textarea className="min-h-20 rounded-md border bg-background p-2" value={draft.reason} onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))} required minLength={10} />
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Review and save pricing"}</Button><Button type="button" variant="outline" onClick={() => void load()} disabled={saving}>Reload saved values</Button></div>
    </form>
  </section>;
}
