// Chat, shop reviews, reports, support requests and categories on the server.
import type { CategoryEntry, CategorySuggestion, Report } from "@/lib/admin-data";
import { api } from "@/lib/api";
import type { ClientModule } from "@/lib/modules";
import type { AppState, Conversation, ShopReview, Ticket } from "@/lib/store";

/** Must match the server's conversationId(): the same two people and topic always give the same id. */
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 30);
export const conversationId = (a: string, b: string, topic: string) => {
  const [x, y] = [a, b].sort() as [string, string];
  return `c_${x}__${y}__${slug(topic) || "chat"}`;
};

type SocialSnapshot = { conversations: Conversation[]; reports: Report[]; tickets: Ticket[] };
type SocialAdmin = {
  reports: (Report & { reporterId?: string })[];
  tickets: Ticket[];
  suggestions: CategorySuggestion[];
  categories: CategoryEntry[];
};
type PublicData = { reviews: ShopReview[]; categories: CategoryEntry[] };

const post = (path: string, body: unknown = {}) => api(path, { method: "POST", body });
const adminPost = (path: string, body: unknown = {}) =>
  api(path, { method: "POST", body, admin: true });

/** Keeps this person's own fresh review on screen until the public list catches up. */
const mergeReviews = (state: AppState, server: ShopReview[]): ShopReview[] => {
  const me = state.profile.name;
  const mine = state.shopReviews.filter((r) => r.name === me);
  const rest = server.filter((r) => !mine.some((m) => m.shopId === r.shopId && m.name === r.name));
  return [...mine, ...rest];
};

export const socialModule: ClientModule = {
  name: "social",

  apply(state, x) {
    const s = x as SocialSnapshot;
    const known = new Set(s.conversations.map((c) => c.id));
    return {
      ...state,
      conversations: [...s.conversations, ...state.conversations.filter((c) => !known.has(c.id))],
      reports: state.adminLive ? state.reports : s.reports,
      tickets: s.tickets,
    };
  },

  applyAdmin(state, data) {
    const d = data as SocialAdmin;
    return {
      ...state,
      reports: d.reports.map(({ reporterId: _r, ...r }) => r),
      adminTickets: d.tickets,
      suggestions: d.suggestions,
      categories: d.categories,
    };
  },

  async load() {
    return api<PublicData>("/social/public");
  },
  applyLoad(state, data) {
    const d = data as PublicData;
    return {
      ...state,
      shopReviews: mergeReviews(state, d.reviews),
      categories: state.adminLive || d.categories.length === 0 ? state.categories : d.categories,
    };
  },

  send(a, ctx) {
    const run = async (job: () => Promise<unknown>, alsoLocal = false) => {
      await job();
      return !alsoLocal;
    };
    const live = (convId: string) =>
      ctx.state.conversations.find((c) => c.id === convId)?.withUserId !== undefined;
    switch (a.type) {
      case "startConversation":
        if (!a.withUserId) return undefined;
        return run(
          () => post("/conversations", { withUserId: a.withUserId, role: a.role, topic: a.topic, kind: a.kind ?? "booking" }),
          true,
        );
      case "sendMessage":
        if (!live(a.convId)) return undefined;
        return run(
          () => post(`/conversations/${a.convId}/messages`, { id: a.id, text: a.text }),
          true,
        );
      case "readConversation":
        if (!live(a.id)) return undefined;
        return run(() => post(`/conversations/${a.id}/read`), true);
      case "reviewShop":
        return run(
          () => post(`/shops/${a.shopId}/review`, { rating: a.rating, text: a.text }),
          true,
        );
      case "fileReport":
        return run(
          () =>
            post("/reports", {
              id: a.id,
              targetType: a.targetType,
              targetId: a.targetId,
              targetName: a.targetName,
              reason: a.reason,
              details: a.details,
              severity: a.severity,
            }),
          true,
        );
      case "submitTicket":
        return run(
          () => post("/tickets", { id: a.id, subject: a.subject, message: a.message }),
          true,
        );
      default:
    }
    if (!ctx.admin) return undefined;
    switch (a.type) {
      case "updateReport":
        return run(() =>
          adminPost(`/admin/reports/${a.id}`, {
            status: a.status,
            resolution: a.resolution,
            note: a.note,
          }),
        );
      case "answerTicket":
        return run(() => adminPost(`/admin/tickets/${a.id}/answer`, { answer: a.answer }));
      case "addCategory":
        return run(() => adminPost("/admin/categories", { id: a.id, name: a.name }));
      case "renameCategory":
        return run(() => adminPost(`/admin/categories/${a.id}`, { name: a.name }));
      case "setCategoryEnabled":
        return run(() => adminPost(`/admin/categories/${a.id}`, { enabled: a.enabled }));
      case "resolveSuggestion":
        return run(() =>
          adminPost(`/admin/suggestions/${a.id}`, { decision: a.decision, mergeInto: a.mergeInto }),
        );
      default:
        return undefined;
    }
  },
};
