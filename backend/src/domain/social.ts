// Rules for chat, reviews, reports, tickets and categories. Pure: no database in here.
import { cleanText, findContactLeak, LEAK_MESSAGE } from "../shared/contact.js";

export type Msg = { id: string; from: string; text: string; at: string };
export type ConversationDoc = {
  id: string;
  /** The two people, sorted. `members` is what the database searches on. */
  members: [string, string];
  /** What each person is called to the other, same order as members. */
  names: [string, string];
  /** The role label the *other* person is shown with, same order as members. */
  roles: [string, string];
  topic: string;
  /** "job" for a chat between an employer and a job seeker. Worker and customer chats have none. */
  kind?: "job";
  unread: [number, number];
  lastAt: string;
  /** The most recent messages. Older ones are not kept in the list. */
  recent: Msg[];
};
export const MAX_RECENT = 40;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
/** The same two people and topic always give the same id, so nobody ends up with two threads. */
export const conversationId = (a: string, b: string, topic: string) => {
  const [x, y] = [a, b].sort() as [string, string];
  return `c_${x}__${y}__${slug(topic) || "chat"}`;
};

export function cleanMessage(text: string): string | { error: string; leak?: boolean } {
  const t = cleanText(text, 1000);
  if (t.length === 0) return { error: "Write a message first." };
  if (findContactLeak(t)) return { error: LEAK_MESSAGE, leak: true };
  return t;
}

export function appendMessage(c: ConversationDoc, from: string, text: string, id: string, at: string): ConversationDoc {
  const idx = c.members.indexOf(from) as 0 | 1;
  const other = (idx === 0 ? 1 : 0) as 0 | 1;
  const unread: [number, number] = [...c.unread];
  unread[other] += 1;
  return { ...c, unread, lastAt: at, recent: [...c.recent, { id, from, text, at }].slice(-MAX_RECENT) };
}

/** Small in-memory limiter: at most `max` events per person in the window. */
export class RateLimit {
  private hits = new Map<string, number[]>();
  constructor(private readonly max: number, private readonly windowMs: number) {}
  allow(key: string, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter((t) => t > now - this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    this.hits.set(key, [...recent, now]);
    if (this.hits.size > 5000) this.hits.delete(this.hits.keys().next().value as string);
    return true;
  }
}

export type ReportDoc = {
  id: string; reporterId: string; reporter: string;
  targetType: "Listing" | "User" | "Message" | "Booking" | "Worker";
  targetId: string; targetName: string; reason: string; details: string;
  severity: "Low" | "Medium" | "High";
  status: "Open" | "Investigating" | "Resolved" | "Dismissed";
  createdAt: string; resolution: string; notes: string[];
};
export type TicketDoc = {
  id: string; userId: string; subject: string; message: string; at: string;
  status: "Received" | "Answered"; answer: string; answeredAt: string;
  /** Paid support entitlement at the time the ticket was created. */
  priority?: "Standard" | "Priority" | "Urgent";
  /** Worker plan entitlement captured when this support request was created. */
  supportPlan?: "ustaad" | "karigar" | "mistri" | "free";
};
export type ReviewDoc = { id: string; shopId: string; userId: string; name: string; rating: number; text: string; at: string };
export type CategoryDoc = { id: string; name: string; enabled: boolean; source: "core" | "community"; slug?: string; icon?: string; image?: string; createdAt?: string; deletedAt?: string };
export type SuggestionDoc = {
  id: string; name: string; nameLower: string; parent: string; requestedBy: string; requesterId?: string; from: string;
  status: "Pending" | "Approved" | "Merged" | "Rejected"; mergedInto: string; createdAt: string;
};
