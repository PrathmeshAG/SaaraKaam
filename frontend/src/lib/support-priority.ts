import type { Ticket } from "@/lib/store";

/** Single source of truth for the support reply SLA: two hours from ticket creation. */
export const SUPPORT_REPLY_TARGET_MS = 2 * 60 * 60 * 1000;

export function supportReplyTargetLabel(): string {
  const minutes = SUPPORT_REPLY_TARGET_MS / 60_000;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

/** Long-form copy for plan descriptions, derived from the shared support SLA constant. */
export function supportReplyTargetLongLabel(): string {
  const totalMinutes = SUPPORT_REPLY_TARGET_MS / 60_000;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts = [
    hours ? hours + " hour" + (hours === 1 ? "" : "s") : "",
    minutes ? minutes + " minute" + (minutes === 1 ? "" : "s") : "",
  ].filter(Boolean);
  return parts.join(" ");
}

export type SupportPlanTier = "ustaad" | "karigar" | "mistri" | "free";
type TicketLike = Pick<Ticket, "at" | "status" | "supportPlan">;

const PLAN_RANK: Record<SupportPlanTier, number> = {
  free: 0,
  mistri: 1,
  karigar: 2,
  ustaad: 3,
};

export function supportPlanLabel(plan?: SupportPlanTier): string {
  if (!plan) return "Standard";
  return plan === "ustaad" ? "Ustaad" : plan === "karigar" ? "Karigar" : plan === "mistri" ? "Mistri" : "Free";
}

export function supportPlanBadgeClass(plan?: SupportPlanTier): string {
  if (plan === "ustaad") return "border-amber-300 bg-amber-50 text-amber-900";
  if (plan === "karigar") return "border-violet-300 bg-violet-50 text-violet-900";
  if (plan === "mistri") return "border-sky-300 bg-sky-50 text-sky-900";
  return "border-border bg-muted text-muted-foreground";
}

export function isPrioritySupportTicket(ticket: TicketLike): boolean {
  return ticket.supportPlan === "ustaad" || ticket.supportPlan === "karigar";
}

/** Old tickets without a plan snapshot are treated as Standard (the lowest queue tier). */
export function sortSupportTickets<T extends TicketLike>(tickets: T[]): T[] {
  return [...tickets].sort((a, b) => {
    const unanswered = Number(a.status === "Answered") - Number(b.status === "Answered");
    if (unanswered !== 0) return unanswered;
    const tier = (PLAN_RANK[b.supportPlan ?? "free"] ?? 0) - (PLAN_RANK[a.supportPlan ?? "free"] ?? 0);
    if (tier !== 0) return tier;
    return Date.parse(a.at) - Date.parse(b.at);
  });
}

export function isSupportTicketOverdue(ticket: TicketLike, now = Date.now()): boolean {
  return ticket.status === "Received" && now - Date.parse(ticket.at) >= SUPPORT_REPLY_TARGET_MS;
}

export function formatSupportWait(at: string, now = Date.now()): string {
  const elapsed = Date.parse(at);
  if (!Number.isFinite(elapsed)) return "—";
  const minutes = Math.max(0, Math.floor((now - elapsed) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  if (hours < 24) return remaining ? `${hours}h ${remaining}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const leftHours = hours % 24;
  return leftHours ? `${days}d ${leftHours}h` : `${days}d`;
}
