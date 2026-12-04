import { useEffect, useState } from "react";
import { api, apiEnabled } from "./api";

const IST_TIME_ZONE = "Asia/Kolkata";

/** datetime-local values are interpreted as wall-clock time in India, independent of the browser timezone. */
export function istDateTimeInputToIso(value: string): string {
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2})$/.exec(value);
  if (!match) throw new Error("Enter a valid offer end date and time in IST.");
  const [, y, mo, d, h, mi] = match;
  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h) - 5, Number(mi) - 30)).toISOString();
}

export function isoToIstDateTimeInput(value: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return part("year") + "-" + part("month") + "-" + part("day") + "T" + part("hour") + ":" + part("minute");
}

export function formatWorkerPlanOfferEnd(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIME_ZONE, dateStyle: "medium", timeStyle: "short",
  }).format(new Date(value)) + " IST";
}

export type WorkerPlanPrice = {
  id: "mistri" | "karigar" | "ustaad";
  name: string;
  price: number;
  offerActive: boolean;
  actualPrice?: number;
  offerEndsAt?: string | null;
};
type PublicResponse = { plans: WorkerPlanPrice[] };

export function useWorkerPlanPricing() {
  const [plans, setPlans] = useState<WorkerPlanPrice[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reload = async () => {
    setLoading(true);
    setError("");
    try {
      if (!apiEnabled) throw new Error("Live pricing is unavailable. Please try again later.");
      const data = await api<PublicResponse>("/worker-plans/pricing", { timeoutMs: 12000 });
      if (!Array.isArray(data.plans) || data.plans.length !== 3) throw new Error("Pricing could not be verified. Please try again.");
      setPlans(data.plans);
    } catch (e) {
      setPlans(null);
      setError(e instanceof Error ? e.message : "Pricing could not be loaded.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void reload(); }, []);
  return { plans, loading, error, reload };
}
