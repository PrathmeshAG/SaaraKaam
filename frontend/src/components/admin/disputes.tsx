import { useState } from "react";
import { toast } from "sonner";
import { ProofGallery } from "@/components/workers/lifecycle";
import { EmptyState, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
  const [refund, setRefund] = useState("");
  const [worker, setWorker] = useState("");
  const [note, setNote] = useState("");
  const live = state.adminLive;
  const disputes = (
    live ? state.adminDisputes : state.bookings.filter((b) => b.status === "Disputed")
  ).filter((b) => b.issueStatus === "Open");

  const open = (b: Booking) => {
    setDeciding(b);
    setRefund(String(b.fee ?? 0));
    setWorker(String(b.advance ?? 0));
    setNote("");
  };
  const decide = (b: Booking, outcome: "refund" | "release", text: string) => {
    dispatch({ type: "resolveDispute", id: b.id, at: nowIso(), outcome, note: text });
    toast.success(outcome === "refund" ? "Refund started" : "Worker paid, complaint closed");
  };
  const refundN = Math.max(0, Number(refund) || 0);
  const workerN = Math.max(0, Number(worker) || 0);
  const problem = !deciding
    ? ""
    : workerN > (deciding.advance ?? 0)
      ? `The worker's visit charge is only ${formatINR(deciding.advance ?? 0)}.`
      : refundN + workerN > deciding.total
        ? `The customer paid ${formatINR(deciding.total)}. The two amounts cannot add up to more.`
        : refundN + workerN <= 0
          ? "Refund the customer or pay the worker something."
          : note.trim().length < 5
            ? "Write the reason in a few words. Both people will see the result."
            : "";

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
                {b.issueBy === "worker" ? (
                  <p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-900">
                    <strong>Worker reports:</strong> reached the address and the customer was not
                    available. Call the customer and ask.
                    {(b as { customerPhone?: string }).customerPhone && (
                      <>
                        {" "}
                        <a
                          className="font-medium underline"
                          href={`tel:+91${(b as { customerPhone?: string }).customerPhone}`}
                        >
                          Call customer {(b as { customerPhone?: string }).customerPhone}
                        </a>
                      </>
                    )}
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
                  <Button size="sm" onClick={() => decide(b, "refund", "Refund after review.")}>
                    Refund customer fully ({formatINR(b.total)})
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => decide(b, "release", "Work accepted after review.")}
                  >
                    Work is fine, pay worker {formatINR(b.advance ?? 0)}
                  </Button>
                  {live && (
                    <Button size="sm" variant="outline" onClick={() => open(b)}>
                      Split: choose both amounts
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
        <Dialog open={Boolean(deciding)} onOpenChange={(o) => !o && setDeciding(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Split the money</DialogTitle>
            </DialogHeader>
            {deciding && (
              <div className="grid gap-3 text-sm">
                <p className="text-muted-foreground">
                  The customer paid {formatINR(deciding.total)}: platform charge{" "}
                  {formatINR(deciding.fee ?? 0)} and visit charge {formatINR(deciding.advance ?? 0)}
                  . The platform keeps whatever you do not give out.
                </p>
                <label className="grid gap-1">
                  <span className="font-medium">Refund to the customer (₹)</span>
                  <Input
                    inputMode="numeric"
                    value={refund}
                    onChange={(e) => setRefund(e.target.value.replace(/[^\d.]/g, ""))}
                  />
                </label>
                <label className="grid gap-1">
                  <span className="font-medium">
                    To the worker's wallet (₹, at most the visit charge)
                  </span>
                  <Input
                    inputMode="numeric"
                    value={worker}
                    onChange={(e) => setWorker(e.target.value.replace(/[^\d.]/g, ""))}
                  />
                </label>
                <label className="grid gap-1">
                  <span className="font-medium">Reason (both people will see this)</span>
                  <Textarea
                    rows={3}
                    value={note}
                    maxLength={200}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                {problem && <p className="text-sm text-destructive">{problem}</p>}
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setDeciding(null)}>
                    Cancel
                  </Button>
                  <Button
                    disabled={Boolean(problem)}
                    onClick={() => {
                      dispatch({
                        type: "resolveDispute",
                        id: deciding.id,
                        at: nowIso(),
                        outcome: "split",
                        note: note.trim(),
                        refund: refundN,
                        worker: workerN,
                      });
                      toast.success("Decision sent to both people");
                      setDeciding(null);
                    }}
                  >
                    Confirm decision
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
