import { useEffect, useState } from "react";
import { api, apiEnabled } from "./api";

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
