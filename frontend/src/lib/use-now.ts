import { useEffect, useState } from "react";

/** The current time, refreshed every `ms`. Starts at 0 on the server so server and browser HTML match. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}
export const formatCountdown = (msLeft: number) => {
  const total = Math.max(0, Math.ceil(msLeft / 1000));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  // Long waits (a worker's next working day, the 24-hour confirm window) read as hours and minutes.
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  if (hours >= 1) return `${hours}h ${String(mins).padStart(2, "0")}m`;
  return `${mins}:${secs}`;
};
