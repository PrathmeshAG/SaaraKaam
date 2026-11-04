import { Building2, Phone } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nowIso, useDemoState } from "@/lib/demo-state";

/** Every business that posts jobs, with its jobs. Staff can take a job down from here. */
export function AdminBusinesses() {
  const { state, dispatch } = useDemoState();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.adminBusinesses
      .map((b) => ({
        b,
        jobs: state.listings.filter((l) => l.ownerId === b.id && l.kind === "Job"),
      }))
      .filter(({ b }) =>
        `${b.name} ${b.city} ${b.locality} ${b.category} ${b.hrName}`.toLowerCase().includes(q),
      )
      .sort((a, z) => z.jobs.length - a.jobs.length);
  }, [state.adminBusinesses, state.listings, query]);

  return (
    <div className="admin-card-stack">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value.slice(0, 80))}
          placeholder="Search business, city or HR name"
          className="max-w-sm"
          aria-label="Search businesses"
        />
        <span className="text-sm text-muted-foreground">{rows.length} businesses</span>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          No business has been created yet. Businesses appear here as soon as someone saves a
          business profile.
        </p>
      ) : (
        <ul className="grid gap-3">
          {rows.map(({ b, jobs }) => (
            <li key={b.id} className="rounded-2xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold">
                    <Building2 size={16} /> {b.name || "Unnamed business"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {[b.category, b.locality, b.city].filter(Boolean).join(" · ")}
                  </p>
                  {(b.hrName || b.hrPhone) && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs">
                      <Phone size={12} /> {b.hrName} {b.hrPhone && `· ${b.hrPhone}`}
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setOpen(open === b.id ? null : b.id)}
                >
                  {jobs.length} {jobs.length === 1 ? "job" : "jobs"} {open === b.id ? "▲" : "▼"}
                </Button>
              </div>
              {open === b.id && (
                <ul className="mt-3 grid gap-2 border-t pt-3">
                  {jobs.length === 0 && (
                    <li className="text-sm text-muted-foreground">No jobs posted yet.</li>
                  )}
                  {jobs.map((j) => (
                    <li
                      key={j.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span className="min-w-0">
                        <strong>{j.title}</strong>{" "}
                        <span className="text-xs text-muted-foreground">· {j.status}</span>
                      </span>
                      {j.status === "Live" && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            dispatch({
                              type: "moderateListing",
                              id: j.id,
                              status: "Rejected",
                              reason: "Taken down by staff.",
                              at: nowIso(),
                            });
                            toast.success(`“${j.title}” taken down`);
                          }}
                        >
                          Take down
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
