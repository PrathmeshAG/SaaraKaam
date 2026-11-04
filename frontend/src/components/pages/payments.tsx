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
  const { state } = useDemoState();
  const [open, setOpen] = useState<Payment | null>(null);
  const paid = state.payments.filter((p) => p.status === "Paid").reduce((s, p) => s + p.amount, 0);
  const refunded = state.payments
    .filter((p) => p.status === "Refunded")
    .reduce((s, p) => s + p.amount, 0);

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
            <div className="invoice-print grid gap-3 text-sm">
              <DialogHeader>
                <DialogTitle>
                  {open.kind === "refund" ? "Refund note" : "Payment receipt"}
                </DialogTitle>
                <DialogDescription>SaaraKaam · {open.paymentId}</DialogDescription>
              </DialogHeader>
              <dl className="grid gap-1.5">
                {[
                  ["For", open.label],
                  ["Date", new Date(open.at).toLocaleString("en-IN")],
                  ["Method", open.method || "—"],
                  ["Order", open.orderId || "—"],
                  ...(open.gst > 0
                    ? [
                        ["Amount (before GST)", formatINR(open.amount - open.gst)],
                        ["GST 18%", formatINR(open.gst)],
                      ]
                    : []),
                  [open.kind === "refund" ? "Refunded" : "Total paid", formatINR(open.amount)],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="flex justify-between gap-4 border-b border-border/60 pb-1.5"
                  >
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="text-right font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              {open.note && <p className="text-xs text-muted-foreground">{open.note}</p>}
              <p className="text-xs text-muted-foreground">
                Test-mode receipt. Not a tax invoice until the live payment gateway and your GSTIN
                are connected.
              </p>
              <Button variant="outline" onClick={() => window.print()} className="print:hidden">
                <Printer size={14} /> Print or save as PDF
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PageFrame>
  );
}
