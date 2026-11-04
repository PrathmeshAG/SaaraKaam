// "Recommended for you": a transparent scoring model. Every signal is a number between 0 and 1 and the weights add up
// to 1, so it is easy to explain and to tune. The same function signature lets a trained model replace it later:
// once there are enough real bookings, learn the weights (or a ranking model) from "who got booked and rated well".
import { adjustedRating, type Worker } from "./workers";

export type RecommendContext = {
  city: string;
  area: string;
  /** Workers this person booked before. */
  bookedWorkerIds: string[];
  /** Trades this person booked before. */
  bookedTrades: string[];
  now?: number;
};
const W = { quality: 0.3, history: 0.25, nearby: 0.15, speed: 0.1, today: 0.1, fresh: 0.1 };

export function recommendScore(w: Worker, c: RecommendContext): number {
  const quality = Math.min(1, adjustedRating(w) / 5);
  const history = c.bookedWorkerIds.includes(w.id) ? 1 : c.bookedTrades.includes(w.trade) ? 0.5 : 0;
  const nearby =
    w.city === c.city ? (w.area === c.area || w.serviceAreas.includes(c.area) ? 1 : 0.6) : 0;
  const speed = 1 - Math.min(1, w.responseMins / 60);
  const today = w.availableToday ? 1 : 0;
  // New workers get a small boost so they can collect their first reviews (explore a little, exploit mostly).
  const ageDays = ((c.now ?? Date.now()) - Date.parse(w.createdAt || "2026-01-01")) / 86_400_000;
  const fresh = w.reviews < 5 && ageDays < 30 ? 1 : 0;
  return (
    W.quality * quality +
    W.history * history +
    W.nearby * nearby +
    W.speed * speed +
    W.today * today +
    W.fresh * fresh
  );
}

export function recommendWorkers(workers: Worker[], c: RecommendContext, limit = 6): Worker[] {
  return workers
    .filter((w) => w.accepting && w.city === c.city)
    .map((w) => ({ w, s: recommendScore(w, c) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.w);
}
