// Staff: worker withdrawals, account deletion requests, and the money check.
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/lib/api";
import { formatINR } from "@/lib/sabkaam";
import { type AdminPayout, type DeletionRow, useExtra } from "@/lib/sync-extras";

const refresh = () => window.dispatchEvent(new Event("sabkaam:admin-token"));
const run = async (job: () => Promise<unknown>, ok: string) => {
  try {
    await job();
    toast.success(ok);
    refresh();
  } catch (e) {
    toast.error(e instanceof ApiError ? e.message : "Failed");
  }
};

export function AdminMoney() {
  const wallet = useExtra<{ payouts: AdminPayout[]; payoutsAuto?: boolean; payoutSetupWarning?: string; testModeWarning?: string }>("admin:wallet");
  const payouts = wallet?.payouts ?? [];
  const auto = wallet?.payoutsAuto === true;
  const deletions = useExtra<{ deletions: DeletionRow[] }>("admin:account")?.deletions ?? [];
  const [check, setCheck] = useState<{
    checkedAt: string;
    bookings: number;
    payments: number;
    problems: { booking: string; problem: string }[];
  } | null>(null);
  const waiting = payouts.filter((p) => p.status === "Requested" || p.status === "Processing");
  const askNote = (label: string) => window.prompt(label)?.trim() ?? "";
  return (
    <>
      <section className="admin-card">
        <div className="admin-toolbar">
          <h2>Money check</h2>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void api<NonNullable<typeof check>>("/admin/reconcile", { admin: true })
                .then(setCheck)
                .catch((e) => toast.error(e instanceof Error ? e.message : "Failed"))
            }
          >
            Run check (last 14 days)
          </Button>
        </div>
        {check ? (
          check.problems.length === 0 ? (
            <p>
              All good: {check.bookings} bookings and {check.payments} payments agree.
            </p>
          ) : (
            <ul>
              {check.problems.map((p, i) => (
                <li key={i}>
                  <strong>{p.booking}</strong> {p.problem}
                </li>
              ))}
            </ul>
          )
        ) : (
          <p className="text-xs text-muted-foreground">
            Finds paid bookings with no refund, confirmed bookings with no payment, stuck refunds
            and negative wallets.
          </p>
        )}
      </section>
      <section className="admin-card">
        {wallet?.testModeWarning && (
          <p className="rounded-lg border border-amber-500 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
            {wallet.testModeWarning}
          </p>
        )}
        {wallet?.payoutSetupWarning && (
          <p className="rounded-lg border border-amber-500 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
            {wallet.payoutSetupWarning}
          </p>
        )}
        <h2>Worker withdrawals ({waiting.length} waiting)</h2>
        {payouts.length === 0 ? (
          <EmptyState title="No withdrawals yet." text="Requests from workers appear here." />
        ) : (
          <ol className="audit-list">
            {payouts.map((p) => (
              <li key={p.id}>
                <span>
                  <strong>
                    {p.workerName} · {formatINR(p.amount)} → pay {formatINR(p.net)} to {p.upi}
                  </strong>
                  <small>
                    Payout fee {formatINR(p.fee + (p.gst ?? 0))} · {p.status} ·{" "}
                    <Time iso={p.requestedAt} mode="date" />
                    {p.note ? ` · ${p.status === "Requested" ? `Latest note / failure reason: ${p.note}` : p.note}` : ""}
                  </small>
                </span>
                {auto &&
                  (p.status === "Requested" || (p.status === "Processing" && !p.gatewayId)) && (
                    <span className="applicant-actions">
                      <Button
                        size="sm"
                        onClick={() =>
                          void run(
                            () => api(`/admin/payouts/${p.id}/send`, { body: {}, admin: true }),
                            "Sent through RazorpayX",
                          )
                        }
                      >
                        Send via RazorpayX
                      </Button>
                    </span>
                  )}
                {p.status === "Requested" && (
                  <span className="applicant-actions">
                    <Button
                      size="sm"
                      variant={auto ? "outline" : "default"}
                      onClick={() => {
                        const note = askNote("Bank / UPI reference (UTR) of the transfer");
                        if (note.length < 3) return;
                        void run(
                          () =>
                            api(`/admin/payouts/${p.id}/decide`, {
                              body: { decision: "paid", note },
                              admin: true,
                            }),
                          "Marked as paid",
                        );
                      }}
                    >
                      I paid it
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const note = askNote("Reason for the worker");
                        if (note.length >= 3)
                          void run(
                            () =>
                              api(`/admin/payouts/${p.id}/decide`, {
                                body: { decision: "reject", note },
                                admin: true,
                              }),
                            "Rejected, money back in wallet",
                          );
                      }}
                    >
                      Reject
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="admin-card">
        <h2>Account deletion requests</h2>
        {deletions.length === 0 ? (
          <EmptyState title="None." text="Worker deletion requests wait here for your check." />
        ) : (
          <ol className="audit-list">
            {deletions.map((d) => (
              <li key={d.id}>
                <span>
                  <strong>{d.name}</strong>
                  <small>
                    {d.email} · {d.status} · <Time iso={d.requestedAt} mode="date" />
                    {d.note ? ` · ${d.note}` : ""}
                  </small>
                </span>
                {d.status === "Pending review" && (
                  <span className="applicant-actions">
                    <Button
                      size="sm"
                      onClick={() =>
                        void run(
                          () =>
                            api(`/admin/deletions/${d.id}/decide`, {
                              body: { decision: "approve" },
                              admin: true,
                            }),
                          "Account deleted",
                        )
                      }
                    >
                      No issue, delete
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const note = askNote("Why not? (the worker will see this)");
                        if (note.length >= 3)
                          void run(
                            () =>
                              api(`/admin/deletions/${d.id}/decide`, {
                                body: { decision: "reject", note },
                                admin: true,
                              }),
                            "Rejected",
                          );
                      }}
                    >
                      Not now
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
