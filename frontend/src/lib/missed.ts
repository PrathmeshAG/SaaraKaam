import { api, apiEnabled, getToken } from "@/lib/api";

export type MissedTry = {
  workerId?: string; trade?: string; city: string; area?: string; lat?: number; lng?: number;
  date?: string; time?: string; urgent: boolean;
};

/** Tells the server a customer tried to book, so workers with 0 customers hear what they missed. Silent on failure. */
export function reportMissed(input: MissedTry): void {
  if (!apiEnabled || !getToken()) return;
  void api("/bookings/missed", { method: "POST", body: input }).catch(() => undefined);
}
