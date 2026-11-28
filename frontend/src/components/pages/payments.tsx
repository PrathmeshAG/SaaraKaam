import { Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Printer, Receipt, ShieldCheck } from "lucide-react";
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
  const { state } = useDemoState();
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
          text="When you book a worker or post a job, the payment shows up here with a receipt."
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
        <DialogContent className="max-w-md">
          {open && (
            <div className="invoice-print grid gap-4 text-sm">
              <div className="receipt-brand-panel rounded-2xl bg-[#102c4e] p-5 text-white">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold tracking-wide">
                    <Receipt size={17} /> SaaraKaam
                  </span>
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium">
                    {open.kind === "refund" ? "Refund record" : "Payment receipt"}
                  </span>
                </div>
                <div className="mt-5 flex items-center gap-2 text-sm text-white/75">
                  <CheckCircle2 size={17} className="text-[#22b89a]" />
                  {open.status === "Refund pending" ? "Refund processing" : open.status === "Refunded" ? "Refund completed" : "Payment recorded"}
                </div>
                <div className="mt-1 text-3xl font-bold tracking-tight">
                  {formatINR(open.amount)}
                </div>
                <p className="mt-1 text-xs text-white/70">
                  {open.kind === "refund" ? "Refund amount" : "Total paid"}
                </p>
              </div>
              <DialogHeader className="gap-1">
                <DialogTitle className="text-lg">{open.kind === "refund" ? "Refund details" : "Receipt details"}</DialogTitle>
                <DialogDescription className="break-all">Payment ID · {open.paymentId}</DialogDescription>
              </DialogHeader>
              <div className="rounded-xl border border-border p-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Transaction summary</div>
                <dl className="grid gap-2.5">
                  {[
                    ["Service / purchase", open.label],
                    ["Date & time", new Date(open.at).toLocaleString("en-IN")],
                    ["Payment method", open.method || "—"],
                    ["Order ID", open.orderId || "—"],
                    ...(open.gst > 0
                      ? [
                          ["Amount before GST", formatINR(open.amount - open.gst)],
                          ["GST (18%)", formatINR(open.gst)],
                        ]
                      : []),
                  ].map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border/60 pb-2 last:border-0 last:pb-0">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="max-w-[60%] break-all text-right font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              {open.note && <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">{open.note}</p>}
              <div className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
                <ShieldCheck size={15} className="mt-0.5 shrink-0" />
                <span>
                  {open.kind === "refund"
                    ? "Refunds go back to the method you paid with and can take 5 to 7 working days to show in your bank or UPI app."
                    : "Keep this receipt for your records. Write to support if you need a GST invoice."}
                </span>
              </div>
              <Button variant="outline" onClick={() => window.print()} className="print:hidden w-full">
                <Printer size={14} /> Print or save as PDF
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PageFrame>
  );
}
