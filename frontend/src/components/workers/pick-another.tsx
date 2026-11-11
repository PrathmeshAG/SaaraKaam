import { ArrowRight, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WorkRequest } from "@/lib/workers";
import { useNow } from "@/lib/use-now";

/** How long the card stays after a request is lost to another worker. */
export const PICK_ANOTHER_SECONDS = 25;

/** The most recent request this worker lost to a faster worker, if it happened in the last 25 seconds. */
export function recentlyTaken(requests: WorkRequest[], now: number): WorkRequest | undefined {
  if (!now) return undefined;
  return requests
    .filter(
      (r) =>
        r.status === "Expired" &&
        r.closedReason === "taken" &&
        r.updatedAt &&
        now - Date.parse(r.updatedAt) < PICK_ANOTHER_SECONDS * 1000,
    )
    .sort((a, b) => Date.parse(b.updatedAt ?? "") - Date.parse(a.updatedAt ?? ""))[0];
}

/**
 * Shown to a worker who pressed Accept a moment too late: another worker got the booking (first to accept wins).
 * It counts down 25 seconds and points to the other requests that are still waiting, so no time is lost.
 */
export function PickAnother({ requests }: { requests: WorkRequest[] }) {
  const now = useNow(500);
  const taken = recentlyTaken(requests, now);
  if (!taken) return null;
  const left = Math.max(
    0,
    Math.ceil(PICK_ANOTHER_SECONDS - (now - Date.parse(taken.updatedAt ?? "")) / 1000),
  );
  const waiting = requests.filter((r) => r.status === "New").slice(0, 3);
  return (
    <section
      className="mb-4 rounded-xl border-2 border-amber-300 bg-amber-50 p-4 text-amber-950"
      role="alert"
      aria-live="assertive"
    >
      <div className="flex items-center justify-between gap-3">
        <strong className="flex items-center gap-2">
          <Zap size={16} /> Another worker was faster on a request in {taken.area}.
        </strong>
        <span
          className="rounded-full bg-amber-200 px-3 py-1 text-sm font-bold tabular-nums"
          aria-label={`${left} seconds left`}
        >
          {left}s
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-200" aria-hidden="true">
        <div
          className="h-full bg-amber-500 transition-[width] duration-500"
          style={{ width: `${(left / PICK_ANOTHER_SECONDS) * 100}%` }}
        />
      </div>
      {waiting.length > 0 ? (
        <>
          <p className="mt-3 text-sm">
            Pick another one now. The first worker to accept gets the booking.
          </p>
          <ul className="mt-2 grid gap-2">
            {waiting.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-white p-2.5 text-sm"
              >
                <span>
                  <strong>{r.area}</strong> · {r.time}
                </span>
                <Button
                  size="sm"
                  onClick={() =>
                    document
                      .getElementById(`req-${r.id}`)
                      ?.scrollIntoView({ behavior: "smooth", block: "center" })
                  }
                >
                  Open <ArrowRight size={14} />
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-sm">
          No other request is waiting right now. You will get an alert the moment a new one comes.
        </p>
      )}
    </section>
  );
}
