// One booking in full for support: people (numbers masked until a reason is given), address, payments and refunds,
// a Razorpay re-check, the staff activity for this booking, and internal notes.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { PaymentRecheck } from "@/components/admin/payment-recheck";
import { StatusChip, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/sabkaam";

type Who = "customer" | "worker" | "visitor";
type SupportView = {
  booking: {
    id: string;
    status: string;
    service: string;
    provider: string;
    date: string;
    time: string;
    city: string;
    area: string;
    address: string;
    mapsUrl: string;
    servicePrice: number;
    fee: number;
    advance: number;
    total: number;
    balance: number;
    method: string;
    txn: string;
    orderId: string;
    createdAt: string;
    updatedAt: string;
    risk: { score: number; level: string; reasons: string[] } | null;
  };
  people: {
    customer: { id: string; name: string; phone: string };
    worker: { id: string; name: string; phone: string };
    visitor: { name: string; phone: string } | null;
  };
  payments: {
    id: string;
    kind: string;
    label: string;
    amount: number;
    status: string;
    method: string;
    at: string;
    orderId: string;
    paymentId: string;
    note: string;
  }[];
  activity: { id: string; at: string; actor: string; action: string }[];
  notes: { at: string; by: string; text: string }[];
  gateway: "demo" | "razorpay";
};

const heading = "mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground";

export function BookingSupport({ bookingId }: { bookingId: string }) {
  const [data, setData] = useState<SupportView | null>(null);
  const [error, setError] = useState("");
  const [revealing, setRevealing] = useState<Who | null>(null);
  const [reason, setReason] = useState("");
  const [shown, setShown] = useState<Partial<Record<Who, string>>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(
        await api<SupportView>(`/admin/bookings/${encodeURIComponent(bookingId)}/support`, {
          admin: true,
        }),
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the support details.");
    }
  }, [bookingId]);

  useEffect(() => {
    setData(null);
    setShown({});
    setRevealing(null);
    void load();
  }, [load]);

  const reveal = async (who: Who) => {
    setBusy(true);
    try {
      const r = await api<{ phone: string }>(
        `/admin/bookings/${encodeURIComponent(bookingId)}/reveal-contact`,
        {
          method: "POST",
          admin: true,
          body: { who, reason: reason.trim() },
        },
      );
      setShown((old) => ({ ...old, [who]: r.phone }));
      setRevealing(null);
      setReason("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not show the number.");
    } finally {
      setBusy(false);
    }
  };

  const addNote = async () => {
    setBusy(true);
    try {
      const r = await api<{ notes: SupportView["notes"] }>(
        `/admin/bookings/${encodeURIComponent(bookingId)}/notes`,
        {
          method: "POST",
          admin: true,
          body: { text: note.trim() },
        },
      );
      setData((old) => (old ? { ...old, notes: r.notes } : old));
      setNote("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the note.");
    } finally {
      setBusy(false);
    }
  };

  if (error)
    return <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading support details…</p>;
  const { booking: b, people, payments } = data;

  const person = (who: Who, label: string, name: string, masked: string) => (
    <div className="rounded-lg border border-border p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>{label}</strong> · {name || "—"}
        </span>
        {shown[who] ? (
          <a className="font-medium underline" href={`tel:${shown[who]}`}>
            {shown[who]}
          </a>
        ) : (
          <span className="flex items-center gap-2">
            <span className="tabular-nums">{masked || "No number"}</span>
            {masked && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setRevealing(revealing === who ? null : who);
                  setReason("");
                }}
              >
                Show number
              </Button>
            )}
          </span>
        )}
      </div>
      {revealing === who && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input
            aria-label="Reason for showing the number"
            className="max-w-xs"
            placeholder="Why do you need it? (saved in the log)"
            value={reason}
            maxLength={200}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button
            size="sm"
            disabled={busy || reason.trim().length < 5}
            onClick={() => void reveal(who)}
          >
            Show
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="grid gap-4 border-t border-border pt-3 text-sm">
      <section>
        <h3 className={heading}>Booking</h3>
        <p className="flex flex-wrap items-center gap-2">
          <StatusChip status={b.status} />
          <span>
            {b.service} · {b.date}, {b.time}
          </span>
        </p>
        <p className="mt-1">
          {b.address || "No address"}
          {b.area ? `, ${b.area}` : ""}
          {b.city ? `, ${b.city}` : ""}
          {b.mapsUrl && (
            <>
              {" · "}
              <a className="underline" href={b.mapsUrl} target="_blank" rel="noreferrer">
                Open map
              </a>
            </>
          )}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Work price {formatINR(b.servicePrice)} · Platform fee {formatINR(b.fee)} · Visit charge{" "}
          {formatINR(b.advance)} · Total {formatINR(b.total)}
        </p>
        {b.risk && b.risk.level !== "low" && (
          <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
            Fraud check ({b.risk.level}): {b.risk.reasons.join(" ")}
          </p>
        )}
      </section>

      <section className="grid gap-2">
        <h3 className={heading}>People</h3>
        {person("customer", "Customer", people.customer.name, people.customer.phone)}
        {person("worker", "Worker", people.worker.name, people.worker.phone)}
        {people.visitor &&
          person("visitor", "Meeting at the address", people.visitor.name, people.visitor.phone)}
      </section>

      <section>
        <h3 className={heading}>Payments and refunds</h3>
        {payments.length === 0 ? (
          <p className="text-muted-foreground">No payment record for this booking yet.</p>
        ) : (
          <ul className="grid gap-1.5">
            {payments.map((p) => (
              <li key={p.id} className="rounded-lg border border-border p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {p.kind === "refund" ? "Refund" : "Payment"} · {p.kind === "refund" ? "−" : ""}
                    {formatINR(p.amount)} · {p.method || "—"}
                  </span>
                  <StatusChip status={p.kind === "refund" ? "Refunded" : p.status} />
                </div>
                <small className="block text-xs text-muted-foreground">
                  <Time iso={p.at} /> · {p.paymentId || p.orderId || "no gateway id"}
                  {p.note ? ` · ${p.note}` : ""}
                </small>
              </li>
            ))}
          </ul>
        )}
        {data.gateway === "razorpay" && (
          <div className="mt-2">
            <p className="mb-1 text-xs text-muted-foreground">
              Customer says they paid but the booking did not move? Ask Razorpay. This only confirms
              or completes the record; it never refunds.
            </p>
            <PaymentRecheck bookingId={b.id} paymentId={b.txn} onDone={() => void load()} />
          </div>
        )}
      </section>

      <section>
        <h3 className={heading}>Staff activity on this booking</h3>
        {data.activity.length === 0 ? (
          <p className="text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="grid gap-1 text-xs">
            {data.activity.map((a) => (
              <li key={a.id}>
                <Time iso={a.at} /> · <strong>{a.actor}</strong>: {a.action}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className={heading}>Internal notes (only staff see these)</h3>
        <div className="grid gap-2">
          <Textarea
            aria-label="New internal note"
            value={note}
            maxLength={500}
            placeholder="What did the customer or worker say? What did you do?"
            onChange={(e) => setNote(e.target.value)}
          />
          <div>
            <Button
              size="sm"
              disabled={busy || note.trim().length < 2}
              onClick={() => void addNote()}
            >
              Add note
            </Button>
          </div>
          {data.notes.map((n) => (
            <p key={`${n.at}-${n.text.slice(0, 12)}`} className="rounded-lg bg-muted p-2.5">
              {n.text}
              <small className="mt-1 block text-xs text-muted-foreground">
                {n.by} · <Time iso={n.at} />
              </small>
            </p>
          ))}
        </div>
      </section>
    </div>
  );
}
