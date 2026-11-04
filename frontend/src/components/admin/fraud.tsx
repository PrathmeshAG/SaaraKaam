// Staff: people the rule-based fraud checks flagged. High scores are blocked from booking and withdrawing.
import { toast } from "sonner";
import { EmptyState, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/lib/api";
import { useExtra } from "@/lib/sync-extras";

type Flag = {
  id: string;
  name: string;
  score: number;
  level: "medium" | "high";
  reasons: string[];
  at: string;
  status: "Open" | "Cleared";
  clearedBy: string;
};

export function AdminFraud() {
  const flags = useExtra<{ fraud: Flag[] }>("admin:fraud")?.fraud ?? [];
  const clear = async (f: Flag) => {
    try {
      await api(`/admin/fraud/${f.id}/clear`, { body: {}, admin: true });
      toast.success(`${f.name} cleared`);
      window.dispatchEvent(new Event("sabkaam:admin-token"));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed");
    }
  };
  return (
    <section className="admin-card">
      <h2>Fraud checks</h2>
      <p className="text-sm text-muted-foreground">
        Rules look at booking speed, cancellations, repeated “met but rejected” with one worker,
        shared phone numbers and blocked chat leaks. 70 or more points blocks booking and withdrawal
        until you clear the person.
      </p>
      {flags.length === 0 ? (
        <EmptyState title="Nobody is flagged." text="Flags appear here when a rule fires." />
      ) : (
        <div className="grid gap-3">
          {flags.map((f) => (
            <article key={f.id} className="rounded-xl border border-border p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  {f.name} · {f.score} points ·{" "}
                  <span className={f.level === "high" ? "text-red-700" : "text-amber-700"}>
                    {f.level === "high" ? "High (blocked)" : "Medium"}
                  </span>
                </strong>
                <small>
                  <Time iso={f.at} mode="ago" />
                </small>
              </div>
              <ul className="mt-2 list-disc pl-5">
                {f.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              {f.status === "Open" ? (
                <Button size="sm" variant="outline" className="mt-2" onClick={() => void clear(f)}>
                  Looks fine, clear
                </Button>
              ) : (
                <p className="mt-2 text-muted-foreground">Cleared by {f.clearedBy}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
