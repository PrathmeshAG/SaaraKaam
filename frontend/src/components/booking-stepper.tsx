import { Check } from "lucide-react";
import type { CSSProperties } from "react";

/** Short labels for the five stages a booking goes through. */
export const BOOKING_STEPS = ["Request sent", "Workman accepts", "You pay", "Visit & work", "Confirm & rate"] as const;

/**
 * Maps the detailed stage number used by the booking screen (0 request sent … last = rated) onto the five short steps.
 * Visiting, the price (visit-first jobs) and the work are one step now: they were three rows and made the list long.
 */
export function compactStage(stage: number, workAt: number, completed: boolean, rated: boolean): number {
  if (stage <= 2) return stage;
  if (stage <= workAt) return 3;
  return completed && rated ? BOOKING_STEPS.length : 4;
}

/**
 * Five steps in a row. The dotted line between two steps fills in, one step after another, when the screen opens: the first
 * dot appears, its dotted line draws to the next dot, that dot appears, and so on up to where the booking is now.
 * With "reduce motion" on, everything is simply shown at once.
 */
export function BookingStepper({ stage, steps = BOOKING_STEPS }: { stage: number; steps?: readonly string[] }) {
  return (
    <ol className="bstep" aria-label="Booking progress">
      {steps.map((label, i) => {
        const done = stage > i;
        const current = stage === i;
        const style = { "--i": i } as CSSProperties;
        return (
          <li
            key={label}
            className={`bstep-item${done ? " is-done" : ""}${current ? " is-current" : ""}`}
            style={style}
            aria-current={current ? "step" : undefined}
          >
            {i < steps.length - 1 && (
              <span className="bstep-line" aria-hidden="true">
                <span className="bstep-fill" />
              </span>
            )}
            <span className="bstep-dot">{done ? <Check size={13} strokeWidth={3} /> : <span className="bstep-core" />}</span>
            <span className="bstep-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
