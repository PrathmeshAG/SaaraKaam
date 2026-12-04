import { AdminDataTable } from "@/components/admin/data-table";
import { useState } from "react";
import { toast } from "sonner";
import { Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminWho } from "@/lib/admin-auth";
import { useDemoState } from "@/lib/demo-state";
import type { AdminRole } from "@/lib/store";

const ROLE_TEXT: Record<AdminRole, string> = {
  owner: "Owner: everything, including who is on the team",
  admin: "Admin: users, bookings, disputes, settings and all reviews",
  reviewer: "Reviewer: workers, ID checks, listings, reports, support and categories",
};

export function AdminTeam() {
  const { state, dispatch } = useDemoState();
  const who = useAdminWho();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<AdminRole>("reviewer");
  const isOwner = who?.role === "owner";
  if (!state.adminLive)
    return (
      <section className="admin-card">
        <h2>Team</h2>
        <p className="muted-text">
          Staff accounts need the server. Connect the app to the backend and sign in with Google to
          manage the team.
        </p>
      </section>
    );
  return (
    <>
      <section className="admin-card">
        <h2>Who can use the admin area</h2>
        <p className="muted-text">
          Everyone signs in with their own Google account, and every action they take is written to
          the activity log with their name.
        </p>
        <AdminDataTable label="Team members">
          <table className="data-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Role</th>
                <th>Last sign-in</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {state.adminTeam.map((a) => (
                <tr key={a.email}>
                  <td>
                    <strong>{a.name}</strong>
                    <small className="block">{a.email}</small>
                  </td>
                  <td>
                    {a.role}
                    {!a.active && <small className="block">Removed</small>}
                  </td>
                  <td>{a.lastLoginAt ? <Time iso={a.lastLoginAt} mode="ago" /> : "Never"}</td>
                  <td>
                    {isOwner && a.addedBy !== "ADMIN_EMAILS" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          dispatch({ type: "setStaffActive", email: a.email, active: !a.active });
                          toast.success(a.active ? `${a.name} removed` : `${a.name} added back`);
                        }}
                      >
                        {a.active ? "Remove" : "Add back"}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminDataTable>
      </section>
      {isOwner ? (
        <section className="admin-card">
          <h2>Add a team member</h2>
          <form
            className="grid gap-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const clean = email.trim().toLowerCase();
              if (!/^\S+@\S+\.\S+$/.test(clean))
                return void toast.error("Enter their Google email");
              dispatch({ type: "addStaff", email: clean, name: name.trim(), role });
              toast.success("Added. They can sign in with Google now.");
              setEmail("");
              setName("");
            }}
          >
            <label className="grid gap-1 text-sm font-medium">
              Google email
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Name
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Role
              <select
                className="settings-select"
                value={role}
                onChange={(e) => setRole(e.target.value as AdminRole)}
              >
                {(Object.keys(ROLE_TEXT) as AdminRole[]).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <small className="text-muted-foreground">{ROLE_TEXT[role]}</small>
            </label>
            <Button type="submit">Add</Button>
          </form>
        </section>
      ) : (
        <p className="muted-text">Only an owner can add or remove team members.</p>
      )}
    </>
  );
}
