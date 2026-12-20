import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminDataTable } from "@/components/admin/data-table";
import { PaymentRecheck } from "@/components/admin/payment-recheck";
import { refCode } from "@/lib/sabkaam";
import { Download } from "lucide-react";
import { StatusChip, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import type { Payment } from "@/lib/payments";
import { formatINR } from "@/lib/sabkaam";

type Lookup = { payments: Payment[]; bookingIds: string[] };
const NO_PAYMENTS: Payment[] = [];
const STATUSES = ["All", "Paid", "Failed", "Refunded", "Refund pending"] as const;

export function AdminPayments() {
  const { state } = useDemoState();
  const all = state.adminLive ? state.adminPayments : NO_PAYMENTS;
  const [text, setText] = useState("");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [lookupText, setLookupText] = useState("");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [looking, setLooking] = useState(false);
  const [checking, setChecking] = useState<{ bookingId: string; paymentId: string } | null>(null);
  const rows = useMemo(() => {
    const q = text.trim().toLowerCase();
    return all.filter((p) => {
      if (status !== "All" && (p.kind === "refund" ? "Refunded" : p.status) !== status)
        return false;
      if (!q) return true;
      return [p.label, p.ref, p.orderId, p.paymentId, p.id, refCode("PY", p.id)].some((v) =>
        String(v ?? "")
          .toLowerCase()
          .includes(q),
      );
    });
  }, [all, text, status]);
  const runLookup = async () => {
    setLooking(true);
    try {
      setLookup(
        await api<Lookup>(`/admin/payments/lookup?q=${encodeURIComponent(lookupText.trim())}`, {
          admin: true,
        }),
      );
    } catch (error) {
      setLookup(null);
      toast.error(error instanceof Error ? error.message : "Could not look this up.");
    } finally {
      setLooking(false);
    }
  };
  const paid = all
    .filter((p) => p.status === "Paid" && p.kind !== "refund")
    .reduce((s, p) => s + p.amount, 0);
  const refunded = all.filter((p) => p.kind === "refund").reduce((s, p) => s + p.amount, 0);
  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      "time,kind,label,amount,method,status,order,payment",
      ...rows.map((p) =>
        [p.at, p.kind, p.label, p.amount, p.method, p.status, p.orderId, p.paymentId]
          .map(esc)
          .join(","),
      ),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "saarakaam-payments.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="admin-card notranslate" translate="no">
      <div className="admin-stat-grid compact-stats">
        <span>
          <small>Collected</small>
          <strong>{formatINR(paid)}</strong>
        </span>
        <span>
          <small>Refunded</small>
          <strong>{formatINR(refunded)}</strong>
        </span>
      </div>
      <div className="admin-toolbar">
        <p className="text-sm text-muted-foreground">
          Showing live payment records only. No sample transactions are included.
        </p>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={!all.length}>
          <Download size={14} /> Export CSV
        </Button>
      </div>
      <div className="admin-toolbar">
        <Input
          aria-label="Search payments"
          className="max-w-xs"
          placeholder="Search the loaded payments…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <select
          aria-label="Filter by status"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value as (typeof STATUSES)[number])}
        >
          {STATUSES.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <div className="grid gap-2 rounded-xl border border-border p-3">
        <p className="text-sm font-medium">Look up any payment (also older ones)</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Payment id, order id or booking id"
            className="max-w-sm"
            placeholder="Razorpay payment id, order id or booking id"
            value={lookupText}
            maxLength={120}
            onChange={(e) => setLookupText(e.target.value)}
            onKeyDown={(e) =>
              e.key === "Enter" && lookupText.trim().length >= 4 && void runLookup()
            }
          />
          <Button
            size="sm"
            variant="outline"
            disabled={looking || lookupText.trim().length < 4}
            onClick={() => void runLookup()}
          >
            {looking ? "Looking…" : "Look up"}
          </Button>
        </div>
        {lookup && (
          <div className="grid gap-2 text-sm">
            {lookup.payments.length === 0 && lookup.bookingIds.length === 0 && (
              <p className="text-muted-foreground">Nothing found for this id.</p>
            )}
            {lookup.payments.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-2.5"
              >
                <span>
                  {p.label} · {p.kind === "refund" ? "−" : ""}
                  {formatINR(p.amount)} ·{" "}
                  <StatusChip status={p.kind === "refund" ? "Refunded" : p.status} />
                  <small className="block text-xs text-muted-foreground">
                    <Time iso={p.at} /> · {p.paymentId || p.orderId || p.id}
                  </small>
                </span>
                {p.kind === "booking" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setChecking({ bookingId: p.ref, paymentId: p.paymentId })}
                  >
                    Check
                  </Button>
                )}
              </div>
            ))}
            {lookup.payments.length === 0 &&
              lookup.bookingIds.map((id) => (
                <div
                  key={id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-2.5"
                >
                  <span>Booking {refCode("BK", id)} has no payment record yet.</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setChecking({ bookingId: id, paymentId: "" })}
                  >
                    Check
                  </Button>
                </div>
              ))}
          </div>
        )}
      </div>
      <AdminDataTable label="Payments">
        <table className="data-table">
          <thead>
            <tr>
              <th>When</th>
              <th>For</th>
              <th>Amount</th>
              <th>Method</th>
              <th>Status</th>
              <th>Reference</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>
                  <Time iso={p.at} />
                </td>
                <td>{p.label}</td>
                <td>
                  {p.kind === "refund" ? "−" : ""}
                  {formatINR(p.amount)}
                </td>
                <td>{p.method || "—"}</td>
                <td>
                  <StatusChip status={p.kind === "refund" ? "Refunded" : p.status} />
                </td>
                <td>
                  <strong className="text-xs">{refCode("PY", p.id)}</strong>
                  <small className="cell-sub">{p.paymentId || p.orderId}</small>
                </td>
                <td>
                  {p.kind === "booking" && p.ref && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setChecking({ bookingId: p.ref, paymentId: p.paymentId })}
                    >
                      Check
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="table-empty">
                  {all.length
                    ? "No payments match these filters."
                    : "No payments yet. Make a test booking or post a job to see them here."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </AdminDataTable>
      <Dialog open={Boolean(checking)} onOpenChange={(open) => !open && setChecking(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Check this payment with Razorpay</DialogTitle>
          </DialogHeader>
          {checking && (
            <div className="grid gap-2 text-sm">
              <p className="text-muted-foreground">
                Booking {refCode("BK", checking.bookingId)}. Leave the payment id empty and it is
                found from the order. This only confirms a waiting booking or completes the record.
                It never refunds.
              </p>
              <PaymentRecheck
                key={checking.bookingId + checking.paymentId}
                bookingId={checking.bookingId}
                paymentId={checking.paymentId}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
