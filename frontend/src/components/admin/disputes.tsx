import { useState } from "react";
import { toast } from "sonner";
import { ProofGallery } from "@/components/workers/lifecycle";
import { EmptyState, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { formatINR, refCode } from "@/lib/sabkaam";
import type { Booking } from "@/lib/store";

/**
 * Complaints from customers, one card each, with the three decisions the team can make:
 *  - refund everything the customer paid,
 *  - accept the work and pay the worker the visit charge,
 *  - split: pick both amounts (e.g. refund the platform charge, still pay the worker for the visit).
 */
export function AdminDisputes() {
  const { state, dispatch } = useDemoState();
  const [deciding, setDeciding] = useState<Booking | null>(null);
  const [decision, setDecision] = useState<"refund" | "release" | null>(null);
  const [note, setNote] = useState("");
  const live = state.adminLive;
  const disputes = (
    live ? state.adminDisputes : []
  ).filter((b) => b.issueStatus === "Open");

  const open = (b: Booking, outcome: "refund" | "release") => {
    setDeciding(b);
    setDecision(outcome);
    setNote("");
  };
  const decide = () => {
    if (!deciding || !decision || note.trim().length < 5) return;
    dispatch({
      type: "resolveDispute",
      id: deciding.id,
      at: nowIso(),
      outcome: decision,
      note: note.trim(),
    });
    toast.success(decision === "refund" ? "Refund decision submitted" : "Complaint closed; work accepted");
    setDeciding(null);
    setDecision(null);
    setNote("");
  };

  const flagged = live ? state.adminFlagged : [];
  return (
    <>
      {flagged.length > 0 && (
        <section className="admin-card mb-4">
          <h2 className="mb-1 text-base font-semibold">
            Flagged by the fraud check ({flagged.length})
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            Something about these bookings looked unusual (a price far from normal, a new account,
            many bookings at once, a shared phone number). Look, call if needed, then clear them. A
            high score holds the worker&apos;s visit charge until you do.
          </p>
          <div className="grid gap-3">
            {flagged.map((b) => (
              <article key={b.id} className="rounded-xl border border-border bg-card p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <strong>
                    {b.service} · {b.provider} · {formatINR(b.total)}
                  </strong>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${b.risk?.level === "high" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"}`}
                  >
                    {b.risk?.level === "high" ? "High" : "Medium"} · {b.risk?.score}/100
                  </span>
                </div>
                <ul className="mt-2 list-disc pl-5 text-muted-foreground">
                  {b.risk?.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                {b.risk?.level === "high" &&
                  b.status === "Completed" &&
                  (b.released ?? 0) === 0 &&
                  (b.advance ?? 0) > 0 && (
                    <p className="mt-2 text-amber-900">
                      The worker&apos;s visit charge of {formatINR(b.advance ?? 0)} is on hold.
                    </p>
                  )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      dispatch({ type: "clearRisk", id: b.id, at: nowIso() });
                      toast.success("Cleared. Any held visit charge is released.");
                    }}
                  >
                    Looks fine, clear it
                  </Button>
                  {(b.status === "Confirmed" ||
                    b.status === "Awaiting payment" ||
                    b.status === "Requested") && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        dispatch({
                          type: "setBookingStatus",
                          id: b.id,
                          status: "Cancelled",
                          at: nowIso(),
                          actor: "admin",
                        });
                        toast.success("Booking cancelled");
                      }}
                    >
                      Cancel this booking
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      <section className="admin-card">
        <h2 className="mb-1 text-base font-semibold">Complaints to decide</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          A customer said the work was not right. Look at what both sides said and the photos, then
          decide. The customer and the worker both get an alert with your decision.
        </p>
        {disputes.length === 0 ? (
          <EmptyState
            title="No open complaints."
            text="When a customer reports a problem, it shows up here."
          />
        ) : (
          <div className="grid gap-4">
            {disputes.map((b) => (
              <article key={b.id} className="rounded-xl border border-border bg-card p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <strong>
                    {b.service} · {b.provider}
                  </strong>
                  <small className="text-muted-foreground">
                    {refCode("BK", b.id)}
                    {b.issueAt ? (
                      <>
                        {" "}
                        · reported <Time iso={b.issueAt} mode="date" />
                      </>
                    ) : null}
                  </small>
                </div>
                <ContactBoth b={b} />
                {b.issueBy === "worker" ? (
                  <p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-900">
                    <strong>Worker reports:</strong> reached the address and the customer was not
                    available. Call both of them and ask. If the customer says they were home and
                    the team agrees, refund: the worker gets a strike and loses a customer. If the
                    customer was really out, close the complaint: the worker keeps the visit charge.
                  </p>
                ) : (
                  <p className="mt-2">Customer says: “{b.issueReason}”</p>
                )}
                {b.workerNote && (
                  <p className="text-muted-foreground">Worker says: “{b.workerNote}”</p>
                )}
                <p className="mt-2 text-xs text-muted-foreground">
                  Customer paid {formatINR(b.total)} = platform charge {formatINR(b.fee ?? 0)} +
                  visit charge {formatINR(b.advance ?? 0)} · final job price{" "}
                  {formatINR(b.finalAmount || b.servicePrice)} (settled directly between them) ·{" "}
                  {b.daysTaken || "—"} day(s)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <ProofGallery title="Before" photos={b.proofBefore} />
                  <ProofGallery title="After" photos={b.proofAfter} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => open(b, "refund")}>
                    Review & approve refund ({formatINR(b.total)})
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => open(b, "release")}
                  >
                    Review & close complaint
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
        <Dialog
          open={Boolean(deciding)}
          onOpenChange={(o) => {
            if (!o) {
              setDeciding(null);
              setDecision(null);
              setNote("");
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {decision === "refund" ? "Approve customer refund?" : "Close complaint after review?"}
              </DialogTitle>
            </DialogHeader>
            {deciding && decision && (
              <div className="grid gap-3 text-sm">
                <p>
                  <strong>{deciding.service} · {refCode("BK", deciding.id)}</strong>
                </p>
                <p className="text-muted-foreground">
                  Customer paid {formatINR(deciding.total)} (platform charge {formatINR(deciding.fee ?? 0)}
                  {" "}+ visit charge {formatINR(deciding.advance ?? 0)}).
                  {decision === "refund"
                    ? " This records the admin approval. Complete and verify the actual payment refund in the payment gateway before closing the case."
                    : " This confirms the work was accepted and closes the complaint without a refund."}
                </p>
                <label className="grid gap-1">
                  <span className="font-medium">Admin review note (required)</span>
                  <Textarea
                    rows={3}
                    value={note}
                    maxLength={200}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Record what you checked and why this decision is fair"
                  />
                </label>
                {note.trim().length > 0 && note.trim().length < 5 && (
                  <p className="text-xs text-destructive">Please enter at least 5 characters.</p>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setDeciding(null);
                      setDecision(null);
                      setNote("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button disabled={note.trim().length < 5} onClick={decide}>
                    {decision === "refund" ? "Confirm full refund" : "Confirm and close"}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </section>
    </>
  );
}

type Contactable = { customerName?: string; customerPhone?: string; customerEmail?: string; provider: string; workerPhone?: string; workerWhatsapp?: string };

/** Both people's names and numbers, so the team can call the customer and the worker straight from a complaint. */
function ContactBoth({ b }: { b: Contactable }) {
  const row = (role: string, name: string, phone?: string, extra?: string) => (
    <div className="rounded-lg border border-border p-2.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{role}</p>
      <p className="font-semibold">{name || "Name not available"}</p>
      {phone ? (
        <p className="mt-0.5 flex flex-wrap items-center gap-2">
          <a className="font-medium underline" href={`tel:+91${phone.replace(/\D/g, "").slice(-10)}`}>
            {phone}
          </a>
          <a
            className="text-xs underline"
            href={`https://wa.me/91${phone.replace(/\D/g, "").slice(-10)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp
          </a>
        </p>
      ) : (
        <p className="text-muted-foreground">No number on file</p>
      )}
      {extra && <p className="break-all text-xs text-muted-foreground">{extra}</p>}
    </div>
  );
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2" aria-label="Contact both people">
      {row("Customer", b.customerName ?? "", b.customerPhone, b.customerEmail)}
      {row("Worker", b.provider, b.workerPhone || b.workerWhatsapp)}
    </div>
  );
}
