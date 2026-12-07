import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, apiEnabled } from "@/lib/api";

type DeletedAccount = {
  id: string; name: string; email: string; phone?: string; role?: "customer" | "worker";
  deletedAt?: string; purgeAt?: string; status: string; daysRemaining: number;
};
export function AdminDeletedAccounts() {
  const [rows, setRows] = useState<DeletedAccount[]>([]);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("All");
  const [status, setStatus] = useState("pending deletion");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    try { const r = await api<{ accounts: DeletedAccount[] }>("/admin/deleted-accounts", { admin: true }); setRows(r.accounts); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not load deleted accounts"); }
  }, []);
  useEffect(() => { if (apiEnabled) void load(); }, [load]);
  const filtered = useMemo(() => rows.filter((r) =>
    `${r.name} ${r.phone ?? ""} ${r.id} ${r.role ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()) &&
    (role === "All" || r.role === role) && (status === "All" || r.status === status)), [rows, query, role, status]);
  const restore = async (row: DeletedAccount) => {
    if (!window.confirm(`Restore the account for ${row.name} (${row.id})?`)) return;
    setBusy(row.id);
    try { await api(`/admin/deleted-accounts/${encodeURIComponent(row.id)}/restore`, { method: "POST", body: {}, admin: true }); toast.success("Account restored"); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not restore account"); }
    finally { setBusy(""); }
  };
  return <section className="admin-card grid gap-4">
    <div className="admin-toolbar">
      <label className="search-field"><Input aria-label="Search by name, phone or user ID" placeholder="Search name, phone or user ID" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
      <select className="settings-select" aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)}><option>All</option><option value="customer">Customer</option><option value="worker">Worker</option></select>
      <select className="settings-select" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="All">All statuses</option><option value="pending deletion">Pending deletion</option><option value="restored">Restored</option><option value="purged">Purged</option></select>
    </div>
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="p-3 text-left">Name</th><th className="p-3 text-left">Phone</th><th className="p-3 text-left">Role</th><th className="p-3 text-left">Deleted date</th><th className="p-3 text-left">Purge date</th><th className="p-3 text-left">Days left</th><th className="p-3 text-left">Status</th><th className="p-3 text-left">Action</th></tr></thead>
    <tbody>{filtered.map((r) => <tr key={r.id} className="border-t border-border"><td className="p-3">{r.name}<small className="block text-muted-foreground">{r.id}</small></td><td className="p-3">{r.phone || "—"}</td><td className="p-3">{r.role ?? "—"}</td><td className="p-3">{r.deletedAt ? new Date(r.deletedAt).toLocaleString("en-IN") : "—"}</td><td className="p-3">{r.purgeAt ? new Date(r.purgeAt).toLocaleString("en-IN") : "—"}</td><td className="p-3">{r.daysRemaining}</td><td className="p-3">{r.status}</td><td className="p-3">{r.status === "pending deletion" && <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => void restore(r)}>{busy === r.id ? "Restoring…" : "Restore"}</Button>}</td></tr>)}</tbody></table></div>
    {!filtered.length && <p className="text-sm text-muted-foreground">No deleted accounts match these filters.</p>}
  </section>;
}
