import { Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog, StatusChip, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { type AdminUser, type UserRole, type UserStatus, YOU_ID } from "@/lib/admin-data";
import { nowIso, useDemoState } from "@/lib/demo-state";

const ROLES: UserRole[] = ["Job seeker", "Employer", "Service provider", "Business"];
const STATUSES: ("All" | UserStatus)[] = ["All", "Active", "Pending", "Suspended"];

export function AdminUsers() {
  const { state, dispatch } = useDemoState();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [role, setRole] = useState<"All" | UserRole>("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<AdminUser | null>(null);
  const liveUsers = state.adminLive ? state.users : [];
  const selected = liveUsers.find((u) => u.id === selectedId) ?? null;
  const rows = liveUsers.filter(
    (u) =>
      `${u.name} ${u.city} ${u.role}`.toLowerCase().includes(query.trim().toLowerCase()) &&
      (status === "All" || u.status === status) &&
      (role === "All" || u.role === role),
  );
  const setUserStatus = (user: AdminUser, next: UserStatus) => {
    dispatch({ type: "setUserStatus", id: user.id, status: next, at: nowIso() });
    toast.success(`${user.name} is now ${next.toLowerCase()}`);
  };

  return (
    <section className="admin-card">
      <div className="admin-toolbar">
        <label className="search-field">
          <Search size={16} />
          <Input
            aria-label="Search people"
            placeholder="Search by name, city or role"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          aria-label="Filter by status"
          className="settings-select"
          value={status}
          onChange={(event) => setStatus(event.target.value as typeof status)}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === "All" ? "All statuses" : s}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by role"
          className="settings-select"
          value={role}
          onChange={(event) => setRole(event.target.value as typeof role)}
        >
          <option value="All">All roles</option>
          {ROLES.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </div>
      <p className="table-count">
        {rows.length} of {liveUsers.length} people
      </p>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>City</th>
              <th>Joined</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((user) => (
              <tr key={user.id}>
                <td>
                  <strong>{user.name}</strong>
                  {user.verified && (
                    <span className="verified-mark">
                      <ShieldCheck size={12} /> demo-verified
                    </span>
                  )}
                  {user.id === YOU_ID && <span className="you-tag">you</span>}
                </td>
                <td>{user.role}</td>
                <td>{user.city}</td>
                <td>
                  <Time iso={user.joined} mode="date" />
                </td>
                <td>
                  <StatusChip status={user.status} />
                </td>
                <td className="row-actions">
                  <Button size="sm" variant="outline" onClick={() => setSelectedId(user.id)}>
                    Review
                  </Button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="table-empty">
                  No people match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Sheet open={Boolean(selected)} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent className="admin-sheet">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle>{selected.name}</SheetTitle>
                <SheetDescription>
                  {selected.role} · {selected.city}
                </SheetDescription>
              </SheetHeader>
              <div className="sheet-body">
                <div className="sheet-row">
                  <span>Status</span>
                  <StatusChip status={selected.status} />
                </div>
                <div className="sheet-row">
                  <span>Joined</span>
                  <strong>
                    <Time iso={selected.joined} mode="date" />
                  </strong>
                </div>
                <div className="sheet-row">
                  <span>Listings</span>
                  <strong>{(state.adminLive ? state.listings : []).filter((l) => l.ownerId === selected.id).length}</strong>
                </div>
                {selected.note && <p className="sheet-note">{selected.note}</p>}
                <label className="field-label" htmlFor="user-role">
                  Role
                </label>
                <select
                  id="user-role"
                  className="full-select"
                  value={selected.role}
                  onChange={(event) =>
                    dispatch({
                      type: "setUserRole",
                      id: selected.id,
                      role: event.target.value as UserRole,
                      at: nowIso(),
                    })
                  }
                >
                  {ROLES.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
                <div className="sheet-actions">
                  <Button
                    variant="outline"
                    onClick={() => {
                      dispatch({
                        type: "setUserVerified",
                        id: selected.id,
                        verified: !selected.verified,
                        at: nowIso(),
                      });
                      toast(
                        selected.verified ? "Demo verification removed" : "Marked as demo-verified",
                      );
                    }}
                  >
                    {selected.verified ? "Remove demo verification" : "Mark as demo-verified"}
                  </Button>
                  {selected.status === "Pending" && (
                    <Button onClick={() => setUserStatus(selected, "Active")}>
                      Approve person
                    </Button>
                  )}
                  {selected.status === "Suspended" ? (
                    <Button onClick={() => setUserStatus(selected, "Active")}>Reactivate</Button>
                  ) : (
                    <Button variant="destructive" onClick={() => setConfirm(selected)}>
                      Suspend
                    </Button>
                  )}
                </div>
                {selected.id === YOU_ID && (
                  <p className="sheet-note">
                    Suspending this account pauses applying, posting and booking in the app. Try it,
                    then check Find work.
                  </p>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Suspend ${confirm?.name ?? ""}?`}
        description="Their live listings are removed from the app and they can’t apply, post or book until reactivated."
        confirmLabel="Suspend"
        destructive
        onConfirm={() => confirm && setUserStatus(confirm, "Suspended")}
      />
    </section>
  );
}
