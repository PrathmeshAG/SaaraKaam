import { Link } from "@tanstack/react-router";
import { ArrowRight, Printer, Receipt } from "lucide-react";
import { useState } from "react";
import { PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDemoState } from "@/lib/demo-state";
import type { Payment } from "@/lib/payments";
import { formatINR } from "@/lib/sabkaam";
import { EmptyState, StatusChip, Time } from "./shared";

export function PaymentsPage() {
  const { state, businessFlowAccess } = useDemoState();
  const [open, setOpen] = useState<Payment | null>(null);
  const sum = (status: Payment["status"]) =>
    state.payments.filter((p) => p.status === status).reduce((s, p) => s + p.amount, 0);
  const paid = sum("Paid");
  const refunded = sum("Refunded");
  const refunding = sum("Refund pending");

  return (
    <PageFrame
      eyebrow="Your space"
      title="Payments"
      description="Every payment, refund and receipt in one place."
    >
      <div className="activity-stats">
        <span>
          <strong>{formatINR(paid)}</strong>
          <small>Paid</small>
        </span>
        <span>
          <strong>{formatINR(refunded)}</strong>
          <small>Refunded</small>
        </span>
        {refunding > 0 && (
          <span>
            <strong>{formatINR(refunding)}</strong>
            <small>Refund on the way</small>
          </span>
        )}
        <span>
          <strong>{state.payments.filter((p) => p.status === "Failed").length}</strong>
          <small>Failed tries</small>
        </span>
      </div>
      {state.payments.length === 0 ? (
        <EmptyState
          title="No payments yet."
          text={businessFlowAccess ? "When you book a worker or post a job, the payment shows up here with a receipt." : "When you book a worker, the payment shows up here with a receipt."}
          action={
            <Button asChild>
              <Link to="/workers">
                Browse workers <ArrowRight size={15} />
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="activity-list">
          {state.payments.map((p) => (
            <article key={p.id} className="activity-card activity-card-rich">
              <span className="activity-entry-icon activity-booking">
                <Receipt size={17} />
              </span>
              <span className="activity-entry-main">
                <strong>{p.label}</strong>
                <small>
                  {p.method || "—"} · <Time iso={p.at} mode="date" /> · {p.paymentId}
                </small>
                {p.note && <small className="reason">{p.note}</small>}
                {p.status === "Refund pending" && (
                  <small className="reason">
                    Refund started. It reaches your bank or UPI in about 5 to 7 working days.
                  </small>
                )}
              </span>
              <span className="text-right">
                <strong className="block">
                  {p.kind === "refund" ? "+" : p.status === "Failed" ? "" : "−"}
                  {formatINR(p.amount)}
                </strong>
                <StatusChip status={p.status} />
              </span>
              <div className="activity-actions">
                {p.status !== "Failed" && (
                  <Button variant="outline" size="sm" onClick={() => setOpen(p)}>
                    {p.kind === "refund" ? "Details" : "Receipt"}
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <Dialog open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader className="sr-only">
            <DialogTitle>{open?.kind === "refund" ? "Refund receipt" : "Payment receipt"}</DialogTitle>
            <DialogDescription>Receipt for payment {open?.paymentId}</DialogDescription>
          </DialogHeader>
          {open && <ReceiptSheet p={open} />}
        </DialogContent>
      </Dialog>
    </PageFrame>
  );
}

const STATUS_LOOK: Record<Payment["status"], { text: string; cls: string }> = {
  Paid: { text: "Paid", cls: "border-emerald-600 text-emerald-700" },
  Failed: { text: "Failed", cls: "border-red-600 text-red-700" },
  "Refund pending": { text: "Refund processing", cls: "border-amber-600 text-amber-700" },
  Refunded: { text: "Refund completed", cls: "border-sky-600 text-sky-700" },
};

/** A receipt that reads like a paper one: dark text on white, so it prints and saves to PDF properly. */
const formatReceiptAmount = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);

export function ReceiptSheet({ p }: { p: Payment }) {
  const { state } = useDemoState();
  const refund = p.kind === "refund";
  const no = `SK-${(p.paymentId || p.id).replace(/[^A-Za-z0-9]/g, "").slice(-8).toUpperCase()}`;
  const look = STATUS_LOOK[p.status];
  const when = new Date(p.at);
  const date = when.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const time = when.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  const who = state.profile;
  const rows: [string, string][] = [
    ["Payment ID", p.paymentId || "—"],
    ...(p.orderId ? ([["Order ID", p.orderId]] as [string, string][]) : []),
    ...(p.ref ? ([[refund ? "Refund for" : "Reference", p.ref]] as [string, string][]) : []),
  ];
  return (
    <div className="invoice-print grid gap-5 bg-white text-sm text-slate-900">
      <header className="flex items-start justify-between gap-3 border-b border-slate-300 pb-4">
        <div>
          <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight">
            <Receipt size={20} /> SaaraKaam
          </span>
          <p className="mt-0.5 text-xs text-slate-500">Local people, good work.</p>
        </div>
        <div className="text-right">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            {refund ? "Refund receipt" : "Payment receipt"}
          </p>
          <p className="mt-0.5 font-mono text-sm font-semibold">{no}</p>
          <p className="text-xs text-slate-500">
            {date}, {time}
          </p>
        </div>
      </header>

      <section className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-500">{refund ? "Refund amount" : "Amount paid"}</p>
          <p className="text-3xl font-bold tracking-tight">{formatINR(p.amount)}</p>
        </div>
        <span className={`rounded-full border-2 px-3 py-1 text-xs font-bold ${look.cls}`}>{look.text}</span>
      </section>

      <section className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 p-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{refund ? "Refunded to" : "Paid by"}</p>
          <p className="mt-1 font-semibold">{who.name || "Customer"}</p>
          {who.phone && <p className="text-slate-600">{who.phone}</p>}
          {who.email && <p className="break-all text-slate-600">{who.email}</p>}
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Method</p>
          <p className="mt-1 font-semibold">{refund ? "Original payment method" : p.method || "—"}</p>
        </div>
      </section>

      <section>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wider text-slate-500">
              <th className="py-2 font-semibold">Description</th>
              <th className="py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-slate-200">
              <td className="py-2.5 pr-3">{p.label}</td>
              <td className="py-2.5 text-right">{formatINR(p.amount)}</td>
            </tr>
            {!refund && p.kind === "worker-plan" && p.gst > 0 && <>
              <tr className="text-slate-600">
                <td className="py-1">Taxable value</td>
                <td className="py-1 text-right">{formatReceiptAmount(p.baseAmount ?? Math.round((p.amount - p.gst) * 100) / 100)}</td>
              </tr>
              <tr className="text-slate-600">
                <td className="py-1">GST included (18%)</td>
                <td className="py-1 text-right">{formatReceiptAmount(p.gst)}</td>
              </tr>
            </>}
            <tr>
              <td className="pt-3 font-bold">{refund ? "Total refunded" : "Total paid"}</td>
              <td className="pt-3 text-right text-base font-bold">{formatINR(p.amount)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <dl className="grid gap-1.5 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
            <dt className="text-slate-500">{k}</dt>
            <dd className="break-all font-mono text-slate-800">{v}</dd>
          </div>
        ))}
      </dl>

      {p.note && <p className="rounded-md border border-slate-200 p-2.5 text-xs text-slate-600">{p.note}</p>}

      <footer className="border-t border-slate-300 pt-3 text-xs text-slate-500">
        <p>
          {refund
            ? "Refunds go back to the method you paid with and can take 5 to 7 working days to show in your bank or UPI app."
            : "This is a computer-generated receipt and needs no signature."}
        </p>
        <p className="mt-1">
          {/\.example$/.test(state.adminSettings.supportEmail) || !state.adminSettings.supportEmail
            ? "Questions about this payment? Use Help & support in the app and quote the Payment ID."
            : `Questions about this payment? Write to ${state.adminSettings.supportEmail} with the Payment ID.`}
        </p>
      </footer>

      <Button variant="outline" onClick={() => window.print()} className="w-full print:hidden">
        <Printer size={14} /> Print or save as PDF
      </Button>
    </div>
  );
}
