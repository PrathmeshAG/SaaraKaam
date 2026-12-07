import { describe, expect, it } from "vitest";
import type { Ticket } from "@/lib/store";
import {
  SUPPORT_REPLY_TARGET_MS,
  supportReplyTargetLabel,
  supportReplyTargetLongLabel,
  formatSupportWait,
  isPrioritySupportTicket,
  isSupportTicketOverdue,
  sortSupportTickets,
  supportPlanLabel,
} from "./support-priority";

const ticket = (id: string, supportPlan: Ticket["supportPlan"], at: string, status: Ticket["status"] = "Received"): Ticket => ({
  id, subject: id, message: "Help", at, status,
  ...(supportPlan ? { supportPlan } : {}),
});

describe("support priority queue", () => {
  it("sorts unanswered tickets by Ustaad, Karigar, Mistri, Free and oldest first within a tier", () => {
    const rows = [
      ticket("free", "free", "2026-12-01T08:00:00.000Z"),
      ticket("mistri-new", "mistri", "2026-12-01T10:00:00.000Z"),
      ticket("ustaad-new", "ustaad", "2026-12-01T10:00:00.000Z"),
      ticket("karigar", "karigar", "2026-12-01T09:00:00.000Z"),
      ticket("ustaad-old", "ustaad", "2026-12-01T08:00:00.000Z"),
      ticket("legacy", undefined, "2026-12-01T07:00:00.000Z"),
      ticket("answered", "ustaad", "2026-12-01T06:00:00.000Z", "Answered"),
    ];
    expect(sortSupportTickets(rows).map((row) => row.id)).toEqual([
      "ustaad-old", "ustaad-new", "karigar", "mistri-new", "legacy", "free", "answered",
    ]);
    expect(supportPlanLabel(undefined)).toBe("Standard");
    expect(supportPlanLabel("mistri")).toBe("Basic");
    expect(supportPlanLabel("karigar")).toBe("Pro");
    expect(supportPlanLabel("ustaad")).toBe("Premium");
  });

  it("marks only Ustaad and Karigar as priority support", () => {
    expect(isPrioritySupportTicket(ticket("u", "ustaad", "2026-12-01T10:00:00.000Z"))).toBe(true);
    expect(isPrioritySupportTicket(ticket("k", "karigar", "2026-12-01T10:00:00.000Z"))).toBe(true);
    expect(isPrioritySupportTicket(ticket("m", "mistri", "2026-12-01T10:00:00.000Z"))).toBe(false);
    expect(isPrioritySupportTicket(ticket("f", "free", "2026-12-01T10:00:00.000Z"))).toBe(false);
  });

  it("uses the single two-hour SLA for overdue highlighting and waiting time", () => {
    const at = "2026-12-01T08:00:00.000Z";
    const now = Date.parse(at) + SUPPORT_REPLY_TARGET_MS;
    expect(isSupportTicketOverdue(ticket("late", "ustaad", at), now)).toBe(true);
    expect(isSupportTicketOverdue(ticket("done", "ustaad", at, "Answered"), now)).toBe(false);
    expect(formatSupportWait(at, now)).toBe("2h");
    expect(supportReplyTargetLabel()).toBe("2h");
    expect(supportReplyTargetLongLabel()).toBe("2 hours");
  });
});
