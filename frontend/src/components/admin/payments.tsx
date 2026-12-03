import { AdminDataTable } from "@/components/admin/data-table";
import { refCode } from "@/lib/sabkaam";
import { Download } from "lucide-react";
import { StatusChip, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { useDemoState } from "@/lib/demo-state";
import { formatINR } from "@/lib/sabkaam";

export function AdminPayments() {
  const { state } = useDemoState();
  const rows = state.adminLive ? state.adminPayments : [];
  const paid = rows
    .filter((p) => p.status === "Paid" && p.kind !== "refund")
    .reduce((s, p) => s + p.amount, 0);
  const refunded = rows.filter((p) => p.kind === "refund").reduce((s, p) => s + p.amount, 0);
  const gst = rows
    .filter((p) => p.status === "Paid" && p.kind !== "refund")
    .reduce((s, p) => s + p.gst, 0);
  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      "time,kind,label,amount,gst,method,status,order,payment",
      ...rows.map((p) =>
        [p.at, p.kind, p.label, p.amount, p.gst, p.method, p.status, p.orderId, p.paymentId]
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
    <section className="admin-card">
      <div className="admin-stat-grid compact-stats">
        <span>
          <small>Collected</small>
          <strong>{formatINR(paid)}</strong>
        </span>
        <span>
          <small>Refunded</small>
          <strong>{formatINR(refunded)}</strong>
        </span>
        <span>
          <small>GST in collected</small>
          <strong>{formatINR(gst)}</strong>
        </span>
      </div>
      <div className="admin-toolbar">
        <p className="text-sm text-muted-foreground">
          Showing live payment records only. No sample transactions are included.
        </p>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={!rows.length}>
          <Download size={14} /> Export CSV
        </Button>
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
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="table-empty">
                  No payments yet. Make a test booking or post a job to see them here.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </AdminDataTable>
    </section>
  );
}
