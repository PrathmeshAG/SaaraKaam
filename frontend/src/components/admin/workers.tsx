import { AdminDataTable } from "@/components/admin/data-table";
import { BadgeCheck, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { IdChecks } from "@/components/admin/id-checks";
import { AdminEditWorkerProfile } from "@/components/admin/edit-worker-profile";
import { WorkerSupportButton } from "@/components/admin/worker-support";
import { StatusChip } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { ForgiveFailedJob } from "@/components/admin/forgive-failed-job";
import { type Worker, type WorkerStatus, tradeOf, visitCharge, visitParts } from "@/lib/workers";
import { formatINR } from "@/lib/sabkaam";

/** Visit charge breakdown for staff. */
function VisitBreakdown({ worker }: { worker: Worker }) {
  const parts = visitParts(worker);
  const failed = worker.failedJobs ?? 0;
  const tried = worker.jobsDone + failed;
  const success = tried > 0 ? Math.round((worker.jobsDone / tried) * 100) : 100;
  return (
    <details>
      <summary className="cursor-pointer font-medium">{formatINR(visitCharge(worker))}</summary>
      <dl className="mt-2 grid gap-0.5 text-xs text-muted-foreground">
        <div>Base {formatINR(parts.base)}</div>
        <div>Experience +{formatINR(parts.experience)}</div>
        <div>Rating +{formatINR(parts.rating)}</div>
        {parts.reliability < 0 && (
          <div className="font-medium text-destructive">
            Reliability {formatINR(parts.reliability).replace("-", "−")}: success rate {success}% ({worker.jobsDone} done,{" "}
            {failed} failed)
          </div>
        )}
        {parts.reliability === 0 && failed > 0 && (
          <div>
            {failed} failed {failed === 1 ? "job" : "jobs"}, success rate {success}%: no deduction
          </div>
        )}
      </dl>
    </details>
  );
}

const STATUSES: ("All" | WorkerStatus)[] = [
  "All",
  "Pending review",
  "Live",
  "Rejected",
  "Suspended",
];

export function AdminWorkers() {
  const { state, dispatch } = useDemoState();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const rows = (state.adminLive ? state.adminWorkers : []).filter(
    (w) =>
      `${w.name} ${w.city} ${w.area} ${tradeOf(w.trade)?.label ?? w.trade}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (status === "All" || w.status === status),
  );
  const moderate = (id: string, name: string, next: WorkerStatus, reason = "") => {
    dispatch({ type: "moderateWorker", id, status: next, reason, at: nowIso() });
    toast.success(`${name}: ${next}`);
  };
  return (
    <>
      <IdChecks />
      <section className="admin-card">
        <div className="admin-toolbar">
          <label className="search-field">
            <Search size={16} />
            <Input
              aria-label="Search workmen"
              placeholder="Search name, trade or city"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter by status"
            className="settings-select"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === "All" ? "All statuses" : s}
              </option>
            ))}
          </select>
        </div>
        <AdminDataTable label="Workers">
          <table className="data-table">
            <thead>
              <tr>
                <th>Workman</th>
                <th>Trade</th>
                <th>Where</th>
                <th>Jobs · rating</th>
                <th>Visit charge</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((w) => (
                <tr key={w.id}>
                  <td>
                    <strong>{w.name}</strong>
                    {w.verified && (
                      <BadgeCheck
                        size={14}
                        className="ml-1 inline text-emerald-600"
                        aria-label="Verified"
                      />
                    )}
                    {w.ownerId === "you" && <span className="you-tag">you</span>}
                  </td>
                  <td>{tradeOf(w.trade)?.label ?? w.trade}</td>
                  <td>
                    {w.area}, {w.city}
                  </td>
                  <td>
                    {w.jobsDone} · {w.rating.toFixed(1)}
                  </td>
                  <td>
                    <VisitBreakdown worker={w} />
                  </td>
                  <td>
                    <StatusChip status={w.status} />
                  </td>
                  <td className="row-actions">
                    <div className="worker-actions">
                    {w.source === "user" && w.ownerId !== "you" && <AdminEditWorkerProfile worker={w} />}
                    {w.source === "user" && w.ownerId !== "you" && (
                      <WorkerSupportButton workerId={w.id} name={w.name} />
                    )}
                    <ForgiveFailedJob worker={w} />
                    {w.status === "Pending review" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="act-success"
                          onClick={() => moderate(w.id, w.name, "Live")}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="act-danger"
                          onClick={() =>
                            moderate(
                              w.id,
                              w.name,
                              "Rejected",
                              "Please add a clear photo and correct details, then resubmit.",
                            )
                          }
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {w.status === "Live" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className={w.verified ? "act-neutral" : "act-success"}
                          onClick={() => {
                            dispatch({
                              type: "setWorkerVerified",
                              id: w.id,
                              verified: !w.verified,
                              at: nowIso(),
                            });
                            toast.success(w.verified ? "Verification removed" : "Marked verified");
                          }}
                        >
                          {w.verified ? "Unverify" : "Verify"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="act-danger"
                          onClick={() =>
                            moderate(
                              w.id,
                              w.name,
                              "Suspended",
                              "Paused after a report. Contact support.",
                            )
                          }
                        >
                          Suspend
                        </Button>
                      </>
                    )}
                    {(w.status === "Suspended" || w.status === "Rejected") && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="act-success"
                        onClick={() => moderate(w.id, w.name, "Live")}
                      >
                        Restore
                      </Button>
                    )}
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="table-empty">
                    No workmen match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </AdminDataTable>
      </section>
    </>
  );
}
