import { useEffect, useRef, useState } from "react";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Animates a number toward `target`. Renders `target` on the server and under reduced motion. */
export function useCountUp(target: number, duration = 900) {
  const [value, setValue] = useState(target);
  const from = useRef(0);
  useEffect(() => {
    if (prefersReducedMotion() || typeof requestAnimationFrame !== "function") {
      setValue(target);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = origin + (target - origin) * eased;
      setValue(next);
      from.current = next;
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

export function CountUp({
  value,
  format = (n: number) => Math.round(n).toLocaleString("en-IN"),
}: {
  value: number;
  format?: ((n: number) => string) | undefined;
}) {
  const shown = useCountUp(value);
  return (
    <span className="count-up" aria-label={format(value)}>
      {format(shown)}
    </span>
  );
}

/** A circle and tick that draw themselves, used for confirmations. */
export function AnimatedCheck({ size = 56 }: { size?: number }) {
  return (
    <svg
      className="animated-check"
      width={size}
      height={size}
      viewBox="0 0 56 56"
      aria-hidden="true"
    >
      <circle className="animated-check-ring" cx="28" cy="28" r="25" fill="none" strokeWidth="3" />
      <path
        className="animated-check-tick"
        d="M16 29l8 8 16-18"
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
