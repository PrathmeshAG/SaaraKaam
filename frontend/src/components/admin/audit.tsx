import { useMemo, useState } from "react";
import { EmptyState, Time } from "@/components/pages/shared";
import { useDemoState } from "@/lib/demo-state";

/** Everything staff did, newest first. Every staff member sees the same list. */
export function AdminAudit() {
  const { state } = useDemoState();
  const [who, setWho] = useState("All");
  const people = useMemo(() => ["All", ...new Set(state.audit.map((a) => a.actor))], [state.audit]);
  const rows = state.audit.filter((a) => who === "All" || a.actor === who);
  return (
    <section className="admin-card">
      <div className="admin-toolbar">
        <h2>Activity log</h2>
        <select
          aria-label="Filter by person"
          className="settings-select"
          value={who}
          onChange={(e) => setWho(e.target.value)}
        >
          {people.map((p) => (
            <option key={p} value={p}>
              {p === "All" ? "Everyone" : p}
            </option>
          ))}
        </select>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title="Nothing yet."
          text="Approvals, refunds and other staff actions show here."
        />
      ) : (
        <ol className="audit-list">
          {rows.map((entry) => (
            <li key={entry.id}>
              <span>
                <strong>{entry.action}</strong>
                <small>
                  {entry.actor} · <Time iso={entry.at} mode="date" />
                </small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
