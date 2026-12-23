import { busyBegin, busyEnd } from "@/lib/busy";
import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  type Action,
  type AppState,
  bookingProblem,
  findJob,
  initialState,
  isBlocked,
  myWorker,
  openReportCount,
  pendingSuggestionCount,
  reducer,
  reviewQueueCount,
  type GovIdInput,
  sanitizeSaved,
  scheduleProblem,
  uid,
  unreadMessageCount,
  unreadNotificationCount,
  visibleJobs,
  visibleWorkers,
  workerQueueCount,
} from "@/lib/store";
import { type ApplicationDetails, type Job } from "@/lib/sabkaam";
import { type Worker } from "@/lib/workers";
import {
  findContactLeak,
  findSplitLeak,
  isChatTemplate,
  LEAK_MESSAGE,
  TEMPLATE_ONLY_MESSAGE,
} from "@/lib/contact";
import { api, apiEnabled, getAdminToken, getToken, setAdminToken, setToken } from "@/lib/api";
import type { AdminData } from "@/lib/admin-sync";
import type { AdminSettings } from "@/lib/admin-data";
import { clientModules } from "@/lib/modules";
import { installErrorReporter } from "@/lib/report-errors";
import { conversationId } from "@/lib/sync-social";
import { errorText, sendToServer, serverMode, type ServerSnapshot } from "@/lib/server-sync";
import { isNetworkError } from "@/lib/api";
import { reportMissed } from "@/lib/missed";
import { shouldHydrateFromStorage } from "@/lib/store";

const STORAGE_KEY = "sab-kaam-prototype-v3";

export function isServerOwnedAction(action: Action): boolean {
  switch (action.type) {
    case "apply": case "withdrawApplication": case "advanceApplication": case "respondInterview":
    case "inviteApplicant": case "decideApplicant": case "publishListing": case "publishJob":
    case "closeListing": case "moderateListing": case "startConversation": case "sendMessage":
    case "readConversation": case "reviewShop": case "fileReport": case "submitTicket":
    case "updateReport": case "answerTicket": case "addCategory": case "renameCategory":
    case "setCategoryEnabled": case "resolveSuggestion": case "submitVerification":
    case "createBooking": case "confirmPayment": case "workerRespondBooking": case "workerCancelBooking": case "respondRequest":
    case "verifyVisit": case "workerQuote": case "respondQuote": case "rejectVisit":
    case "leftForVisit": case "reportNotHome": case "answerNotHome": case "startWork":
    case "markDone": case "raiseIssue": case "rescheduleBooking": case "rateBooking":
    case "saveWorker": case "setWorkerAccepting": case "setWorkerSchedule":
    case "subscribePro": case "buyWorkerPlan": case "buyLeadPack": case "applyReferralCode":
      return true;
    case "setBookingStatus": return action.actor !== "admin" && action.status === "Cancelled";
    case "confirmDone": return action.actor !== "admin" && action.actor !== "auto";
    default: return false;
  }
}
export function sanitizeForMode(data: unknown, live = apiEnabled): Partial<AppState> {
  const saved = sanitizeSaved(data);
  return live ? { ...saved, bookings: [], workRequests: [] } : saved;
}
export const shouldRunDemoAutoAccept = (live = apiEnabled) => !live;

/** How long a simulated worker takes to accept a paid booking. Replaced by the real worker's reply later. */
export const DEMO_REPLY_MS = 7000;
/** Real people's data that only staff load must not stay in the browser's storage. */
function forStorage(s: AppState): AppState {
  if (!s.adminLive) return s;
  const seed = initialState();
  return {
    ...s,
    adminLive: false,
    users: seed.users,
    platformBookings: seed.platformBookings,
    audit: seed.audit,
    adminWorkers: [],
    adminDisputes: [],
    adminFlagged: [],
    adminPayments: [],
    adminTickets: [],
    adminTeam: [],
    adminUsage: null,
    adminGateway: null,
    adminVerifications: [],
    reports: seed.reports,
    suggestions: seed.suggestions,
    categories: seed.categories,
  };
}
export const nowIso = () => new Date().toISOString();

type Outcome = "ok" | "blocked" | "duplicate" | "invalid";
type PublishInput = Omit<Extract<Action, { type: "publishListing" }>, "type" | "id" | "at">;
type BookingFull = Omit<Extract<Action, { type: "createBooking" }>, "type" | "id" | "at">;
type BookingInput = Omit<BookingFull, "kind" | "urgent" | "sizeLabel"> &
  Partial<Pick<BookingFull, "kind" | "urgent" | "sizeLabel">>;
type PublishJobInput = Omit<Extract<Action, { type: "publishJob" }>, "type" | "id" | "at">;
type ConfirmInput = Omit<Extract<Action, { type: "confirmPayment" }>, "type" | "id" | "at">;

export type DemoApi = {
  state: AppState;
  adminSync: { loading: boolean; loaded: boolean; error: string | null };
  dispatch: Dispatch<Action>;
  saveWorker: (worker: Worker, govId?: GovIdInput) => Promise<void>;
  ready: boolean;
  blocked: boolean;
  businessFlowAccess: boolean;
  unreadNotifications: number;
  unreadMessages: number;
  reviewQueue: number;
  openReports: number;
  pendingSuggestions: number;
  pendingWorkers: number;
  jobs: Job[];
  workers: Worker[];
  /** The signed-in person's own worker profile, if they registered one. */
  me: Worker | undefined;
  getJob: (id: string) => Job | undefined;
  applyToJob: (job: Job, note: string, details?: ApplicationDetails) => Outcome;
  publishWork: (input: PublishInput) => { outcome: Outcome; id: string };
  publishJob: (input: PublishJobInput) => { outcome: Outcome; id: string };
  createBooking: (input: BookingInput) => string | null;
  confirmPayment: (id: string, result: ConfirmInput) => void;
  sendMessage: (convId: string, text: string) => boolean;
  /** Pass the other person's account id (when known) to chat with a real person. */
  openConversation: (name: string, role: string, topic: string, withUserId?: string, kind?: "job" | "booking") => string;
  signIn: (who?: { email?: string; name?: string }) => void;
  resetDemo: () => void;
  /** True while an action (for example "respondRequest" on one booking) is still going to the server. */
  isBusy: (type: string, id?: string) => boolean;
  /** Anything is going to the server right now. */
  anyBusy: boolean;
  /** Any action on this booking or request is still going to the server. */
  busyFor: (id: string) => boolean;
};

const DemoStateContext = createContext<DemoApi | null>(null);

const REPLIES: [RegExp, string][] = [
  [
    /price|cost|how much|rate/i,
    "The listed starting price is a guide. I'll confirm the final amount before I begin.",
  ],
  [
    /time|when|available|slot|today|tomorrow/i,
    "That time works for me. I'll keep the slot open for you.",
  ],
  [/thank/i, "You're welcome! Message me any time."],
];
const replyFor = (text: string) =>
  REPLIES.find(([pattern]) => pattern.test(text))?.[1] ??
  "Thanks for your message. I'll get back to you shortly. (Sample reply)";

/** True when the action carries the proof of a Razorpay payment (the booking pay step, a plan, credits or a job post). */
const carriesPayment = (a: Action): boolean => {
  const x = a as unknown as { paymentId?: unknown; payment?: { paymentId?: unknown } };
  return (typeof x.paymentId === "string" && x.paymentId !== "") || (typeof x.payment?.paymentId === "string" && x.payment.paymentId !== "");
};

export function DemoStateProvider({ children }: { children: ReactNode }) {
  const [state, rawDispatch] = useReducer(reducer, undefined, initialState);
  const dispatch = rawDispatch;
  const [ready, setReady] = useState(false);
  const [businessFlowAccess, setBusinessFlowAccess] = useState(false);
  const [adminSync, setAdminSync] = useState<{ loading: boolean; loaded: boolean; error: string | null }>({ loading: false, loaded: false, error: null });
  const [busyKeys, setBusyKeys] = useState<string[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) dispatch({ type: "hydrate", data: sanitizeForMode(JSON.parse(saved)) });
    } catch {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* storage blocked: carry on in memory */
      }
    }
    setReady(true);
  }, []);

  // A failed session refresh must also clear the locally hydrated signed-in UI state.
  useEffect(() => {
    const onSessionExpired = () => rawDispatch({ type: "serverSignOut" });
    window.addEventListener("sabkaam:session-expired", onSessionExpired);
    return () => window.removeEventListener("sabkaam:session-expired", onSessionExpired);
  }, []);

  // Save shortly after the last change (photos make the state big), and once more when the tab closes.
  useEffect(() => {
    if (!ready) return;
    const save = () => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(forStorage(stateRef.current)));
      } catch {
        /* storage full or unavailable: the app keeps working in memory */
      }
    };
    const timer = window.setTimeout(save, 350);
    window.addEventListener("pagehide", save);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, [state, ready]);

  // Another tab of this browser saved newer data (for example the team approved a profile): pick it up,
  // so this tab neither shows old data nor overwrites the newer data when it saves.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue || !shouldHydrateFromStorage(apiEnabled, getToken())) return;
      try {
        dispatch({ type: "hydrate", data: sanitizeForMode(JSON.parse(e.newValue)) });
      } catch {
        /* ignore a half-written value */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Time-based rules: unanswered requests expire and are refunded, ended job listings close.
  useEffect(() => {
    if (!ready) return;
    if (serverMode()) return; // the server closes expired bookings itself
    const tick = () => dispatch({ type: "expireStale", at: nowIso() });
    tick();
    const timer = window.setInterval(tick, 15000);
    return () => window.clearInterval(timer);
  }, [ready]);

  // Stand-in for the real worker: a paid booking is accepted a few seconds later.
  const requestedKey = state.bookings
    .filter((b) => b.status === "Requested")
    .map((b) => b.id)
    .join(",");
  useEffect(() => {
    if (!ready || !requestedKey || !shouldRunDemoAutoAccept()) return;
    const timers = requestedKey.split(",").map((id) =>
      window.setTimeout(() => {
        const booking = stateRef.current.bookings.find((b) => b.id === id);
        if (booking?.status === "Requested")
          dispatch({ type: "workerRespondBooking", id, response: "accept", at: nowIso() });
      }, DEMO_REPLY_MS),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [requestedKey, ready]);

  // ---------- real server (only when VITE_API_URL is set and the person signed in with an OTP) ----------
  const revRef = useRef(0);
  const pulling = useRef(false);
  const sessionExpiryHandled = useRef(false);
  const expireSession = useCallback((error: unknown, requestToken = getToken()) => {
    if ((error as { status?: number })?.status !== 401 || !requestToken || getToken() !== requestToken || sessionExpiryHandled.current) return false;
    sessionExpiryHandled.current = true;
    setToken("");
    setBusinessFlowAccess(false);
    revRef.current = 0;
    rawDispatch({ type: "serverSignOut" });
    toast.error("Session expired, please sign in again");
    void import("@/lib/firebase-auth").then((m) => m.firebaseSignOut()).catch(() => {});
    if (window.location.pathname !== "/welcome") {
      const next = window.location.pathname + window.location.search;
      window.location.assign("/welcome?next=" + encodeURIComponent(next));
    }
    return true;
  }, []);
  const pull = useCallback(async (force = false) => {
    const tokenAtRequest = getToken();
    if (!apiEnabled || !tokenAtRequest || pulling.current) return;
    pulling.current = true;
    try {
      const res = await api<{ changed: boolean; rev: number } & Partial<ServerSnapshot>>(
        `/sync?since=${force || !stateRef.current.serverLive ? 0 : revRef.current}`,
      );
      if (typeof res.businessFlowAccess === "boolean") setBusinessFlowAccess(res.businessFlowAccess);
      if (res.changed) {
        revRef.current = res.rev;
        rawDispatch({ type: "serverSync", snapshot: res as ServerSnapshot });
      }
    } catch (e) {
      expireSession(e, tokenAtRequest);
    } finally {
      pulling.current = false;
    }
  }, [expireSession]);
  const loadWorkers = useCallback(async () => {
    if (!apiEnabled) return;
    const tokenAtRequest = getToken();
    try {
      // Load the same public directory for every account. The page applies its selected browse
      // city locally; filtering by the signed-in account's home city hid workers in other cities.
      const res = await api<{ workers: Worker[] }>("/workers");
      rawDispatch({ type: "serverWorkers", workers: res.workers });
    } catch (e) { expireSession(e, tokenAtRequest); }
  }, [expireSession]);
  const loadModules = useCallback(async () => {
    if (!apiEnabled) return;
    for (const m of clientModules) {
      if (!m.load) continue;
      const tokenAtRequest = getToken();
      try {
        const data = await m.load();
        if (m.name === "jobs") setBusinessFlowAccess(true);
        rawDispatch({ type: "serverLoad", name: m.name, data });
      } catch (e) { expireSession(e, tokenAtRequest); }
    }
  }, [expireSession]);
  const loadSettings = useCallback(async () => {
    if (!apiEnabled) return;
    const tokenAtRequest = getToken();
    try {
      const res = await api<{ settings: AdminSettings }>("/settings");
      rawDispatch({ type: "serverSettings", settings: res.settings });
    } catch (e) { expireSession(e, tokenAtRequest); }
  }, [expireSession]);
  useEffect(() => {
    if (!ready || !apiEnabled) return;
    void loadWorkers();
    void loadSettings();
    void loadModules();
    void pull(true);
    // Faster while a booking is moving (3 s), relaxed when nothing is happening (8 s).
    let stopped = false;
    let tick: number | undefined;
    const LIVE = [
      "Requested",
      "Awaiting payment",
      "Confirmed",
      "Quote sent",
      "In progress",
      "Awaiting confirmation",
    ];
    const loop = () => {
      if (stopped) return;
      const active = stateRef.current.bookings.some((b) => LIVE.includes(b.status));
      tick = window.setTimeout(
        () => {
          if (document.visibilityState === "visible") void pull();
          loop();
        },
        active ? 3000 : 8000,
      );
    };
    loop();
    const onVisible = () => {
      if (document.visibilityState === "visible") void pull();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = 0;
    // The public lists change slowly and the server keeps them in memory, so a few minutes is plenty. Every open tab counts.
    const slow = window.setInterval(() => {
      void loadWorkers();
      void loadSettings();
      void loadModules();
    }, 180000);
    const onToken = () => {
      if (getToken()) sessionExpiryHandled.current = false;
      setBusinessFlowAccess(false);
      revRef.current = 0;
      void pull(true);
      void loadWorkers();
    };
    window.addEventListener("sabkaam:token", onToken);
    return () => {
      stopped = true;
      window.clearTimeout(tick);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
      window.clearInterval(slow);
      window.removeEventListener("sabkaam:token", onToken);
    };
  }, [ready, pull, loadWorkers, loadSettings, loadModules]);

  // Staff signed in with the admin passcode: load the admin data now, and again whenever they press Sync.
  const pullAdmin = useCallback(async () => {
    if (!apiEnabled || getAdminToken() === "") {
      window.dispatchEvent(new Event("sabkaam:admin-synced"));
      return;
    }
    setAdminSync((current) => ({ ...current, loading: !current.loaded, error: null }));
    try {
      const data = await api<AdminData>("/admin/data", { admin: true });
      rawDispatch({ type: "serverAdmin", data });
      setAdminSync({ loading: false, loaded: true, error: null });
    } catch (e) {
      if ((e as { status?: number }).status === 401) setAdminToken("");
      setAdminSync((current) => ({ ...current, loading: false, error: errorText(e) }));
    } finally {
      window.dispatchEvent(new Event("sabkaam:admin-synced"));
    }
  }, []);
  useEffect(() => {
    if (!ready || !apiEnabled) return;
    // Loaded when staff open the admin area, after each of their own actions, and when they press Sync.
    // There is no automatic refresh: it reset forms staff were typing in, and the admin lists are large.
    void pullAdmin();
    window.addEventListener("sabkaam:admin-token", pullAdmin);
    return () => {
      window.removeEventListener("sabkaam:admin-token", pullAdmin);
    };
  }, [ready, pullAdmin]);

  /** Server-owned actions go to the server and come back through the next sync; the rest stay local. */
  const dispatchSmart = useCallback(
    (action: Action) => {
      if (action.type === "signOut" && apiEnabled) {
        setToken("");
        setBusinessFlowAccess(false);
        revRef.current = 0;
        rawDispatch({ type: "serverSignOut" });
        void import("@/lib/firebase-auth").then((m) => m.firebaseSignOut()).catch(() => {});
        return;
      }
      if (apiEnabled && !getToken() && !getAdminToken() && isServerOwnedAction(action)) {
        toast.info("Please sign in first", { description: "Sign in again to continue." });
        if (window.location.pathname !== "/welcome") {
          const next = window.location.pathname + window.location.search;
          window.location.assign("/welcome?next=" + encodeURIComponent(next));
        }
        return;
      }
      if (!serverMode() && getAdminToken() === "") return rawDispatch(action);
      const own = stateRef.current.workers.find((w) => w.ownerId === "u-you")?.id;
      const key = `${action.type}:${(action as { id?: string }).id ?? ""}`;
      setBusyKeys((k) => [...k, key]);
      busyBegin();
      const release = () => {
        busyEnd();
        setBusyKeys((k) => {
          const i = k.indexOf(key);
          return i < 0 ? k : [...k.slice(0, i), ...k.slice(i + 1)];
        });
      };
      // An action that carries a Razorpay payment is safe to send again (the server counts a payment once), so on a weak
      // connection it is retried a few times by itself before the person is told anything.
      const paid = carriesPayment(action);
      const send = async () => {
        for (let i = 0; ; i += 1) {
          try {
            return await sendToServer(action, own, { state: stateRef.current, admin: getAdminToken() !== "" });
          } catch (e) {
            if (!(paid && isNetworkError(e) && i < 3)) throw e;
            await new Promise((r) => setTimeout(r, [2000, 5000, 10000][i]));
          }
        }
      };
      void send()
        .then((handled) => {
          if (!handled) rawDispatch(action);
          return Promise.all([pull(true), pullAdmin()]);
        })
        .catch((e) => {
          if (expireSession(e)) return;
          if (paid && isNetworkError(e)) {
            toast.error("Payment received, but not confirmed yet", {
              description:
                "Your payment went through. A weak internet connection stopped us from confirming it. Do not pay again: it is confirmed automatically within a minute or two. Refresh this page after that.",
              duration: 20000,
            });
            // Check again by itself, so the booking or plan shows up as soon as the connection is back.
            for (const ms of [20_000, 60_000, 150_000]) window.setTimeout(() => void pull(true), ms);
          } else toast.error("That did not go through", { description: errorText(e) });
          void pull(true);
        })
        .finally(release);
    },
    [pull, pullAdmin, expireSession],
  );

  useEffect(() => installErrorReporter(), []);

  const apiValue = useMemo<DemoApi>(() => {
    const dispatch = dispatchSmart;
    const blockedToast = () =>
      toast.error("Your account is suspended", {
        description: "You can browse, but applying, posting and booking are paused.",
      });
    /** Posting, applying, booking and chatting need a signed-in account. Browsing never does. */
    const needLogin = () => {
      if (apiEnabled && !getToken()) {
        toast.info("Please sign in first", { description: "Sign in again to continue." });
        if (window.location.pathname !== "/welcome") {
          const next = window.location.pathname + window.location.search;
          window.location.assign("/welcome?next=" + encodeURIComponent(next));
        }
        return true;
      }
      if (stateRef.current.signedIn) return false;
      toast.info("Please sign in first", { description: "Sign in with Google to continue." });
      if (typeof window !== "undefined") {
        const next = window.location.pathname + window.location.search;
        window.location.assign(`/welcome?next=${encodeURIComponent(next)}`);
      }
      return true;
    };
    const applyToJob: DemoApi["applyToJob"] = (job, note, details) => {
      if (needLogin()) return "blocked";
      const s = stateRef.current;
      if (isBlocked(s)) return (blockedToast(), "blocked");
      if (s.applications.some((a) => a.jobId === job.id && a.status !== "Withdrawn"))
        return "duplicate";
      dispatch({
        type: "apply",
        job,
        note: note.trim(),
        id: uid("app"),
        at: nowIso(),
        ...(details ? { details } : {}),
      });
      toast.success("Application sent", { description: `${job.title} · ${job.employer}` });
      return "ok";
    };
    const publishWork: DemoApi["publishWork"] = (input) => {
      const id = uid("work");
      if (needLogin()) return { outcome: "blocked", id };
      if (isBlocked(stateRef.current)) return (blockedToast(), { outcome: "blocked", id });
      dispatch({ type: "publishListing", id, at: nowIso(), ...input });
      return { outcome: "ok", id };
    };
    const publishJob: DemoApi["publishJob"] = (input) => {
      const id = uid("job");
      if (needLogin()) return { outcome: "blocked", id };
      if (isBlocked(stateRef.current)) return (blockedToast(), { outcome: "blocked", id });
      dispatch({ type: "publishJob", id, at: nowIso(), ...input });
      return { outcome: "ok", id };
    };
    const createBooking: DemoApi["createBooking"] = (input) => {
      if (needLogin()) return null;
      if (isBlocked(stateRef.current)) return (blockedToast(), null);
      const full: BookingFull = { kind: "fixed", urgent: false, sizeLabel: "", ...input };
      const at = nowIso();
      const worker = stateRef.current.workers.find((w) => w.id === full.workerId);
      // An urgent request goes to everyone who can take it, and the server decides who. The worker on this screen is only a
      // starting point, so his own availability must not stop the request or be named to the customer.
      const problem = full.urgent
        ? full.address.trim().length < 5
          ? "Add the address where the work is needed."
          : !apiEnabled && worker && worker.leadCredits < 1
            ? "No one is available right now."
            : null
        : (bookingProblem(stateRef.current, { ...full, at }) ??
          (worker ? scheduleProblem(worker, { ...full, at }) : null));
      // The server only tells a worker who has 0 customers and could otherwise have taken this.
      if (problem && !full.urgent)
        reportMissed({ workerId: full.workerId, city: full.city, area: full.area, date: full.date, time: full.time, urgent: false,
          ...(full.lat && full.lng ? { lat: full.lat, lng: full.lng } : {}) });
      if (problem)
        return (toast.error("This booking cannot be made", { description: problem }), null);
      const id = uid("booking");
      dispatch({ type: "createBooking", id, at, ...full });
      return id;
    };
    const sendMessage: DemoApi["sendMessage"] = (convId, text) => {
      if (!text.trim()) return false;
      if (needLogin()) return false;
      const conv = stateRef.current.conversations.find((c) => c.id === convId);
      const jobChat = conv?.kind === "job";
      if (conv?.withUserId && conv.open !== true && !jobChat && !isChatTemplate(text)) {
        toast.error("Pick a ready-made message", { description: TEMPLATE_ONLY_MESSAGE });
        return false;
      }
      const mine = (conv?.messages ?? []).filter((m) => m.own).map((m) => m.text);
      if (!jobChat && (findContactLeak(text) || findSplitLeak(mine, text))) {
        toast.error("Contact details cannot be shared in chat", { description: LEAK_MESSAGE });
        return false;
      }
      dispatch({ type: "sendMessage", convId, id: uid("m"), text, at: nowIso() });
      // Chats with real people get real replies. Only sample chats get an automatic one.
      if (stateRef.current.conversations.find((c) => c.id === convId)?.withUserId) return true;
      window.setTimeout(
        () =>
          dispatch({
            type: "receiveMessage",
            convId,
            id: uid("m"),
            text: replyFor(text),
            at: nowIso(),
          }),
        1400,
      );
      return true;
    };
    const openConversation: DemoApi["openConversation"] = (name, role, topic, withUserId, kind) => {
      if (needLogin()) return "";
      const s = stateRef.current;
      const real = withUserId && s.serverUserId && withUserId !== s.serverUserId ? withUserId : "";
      if (real) {
        const id = conversationId(s.serverUserId, real, topic);
        if (!s.conversations.some((c) => c.id === id))
          dispatch({ type: "startConversation", id, name, role, topic, withUserId: real, ...(kind ? { kind } : {}) });
        return id;
      }
      const existing = s.conversations.find((c) => c.name === name);
      if (existing) return existing.id;
      const id = uid("conv");
      dispatch({ type: "startConversation", id, name, role, topic, ...(kind ? { kind } : {}) });
      return id;
    };
    return {
      state,
      adminSync,
      dispatch: dispatchSmart,
      saveWorker: async (worker, govId) => {
        const action: Action = { type: "saveWorker", worker, at: nowIso(), ...(govId ? { govId } : {}) };
        if (apiEnabled && !getToken()) {
          toast.info("Please sign in first", { description: "Sign in again to continue." });
          if (window.location.pathname !== "/welcome") {
            const next = window.location.pathname + window.location.search;
            window.location.assign("/welcome?next=" + encodeURIComponent(next));
          }
          return;
        }
        if (!serverMode() && getAdminToken() === "") {
          rawDispatch(action);
          return;
        }
        const own = stateRef.current.workers.find((w) => w.ownerId === "u-you")?.id;
        let handled: boolean;
        try {
          handled = await sendToServer(action, own, {
            state: stateRef.current,
            admin: getAdminToken() !== "",
          });
        } catch (e) {
          expireSession(e);
          throw e;
        }
        if (!handled) rawDispatch(action);
        // Read the authoritative snapshot directly after the write. The background poll
        // can already be in flight; pull(true) would otherwise return early and leave
        // the edit form with stale worker data (including a blank DOB).
        if (handled && serverMode()) {
          const snapshot = await api<{ changed: boolean; rev: number } & Partial<ServerSnapshot>>("/sync?since=0");
          if (snapshot.changed) {
            revRef.current = snapshot.rev;
            rawDispatch({ type: "serverSync", snapshot: snapshot as ServerSnapshot });
          }
          if (worker.jobPrices !== undefined) {
            const expected = JSON.stringify(Object.entries(worker.jobPrices).sort(([a], [b]) => a.localeCompare(b)));
            const persisted = JSON.stringify(Object.entries(snapshot.worker?.jobPrices ?? {}).sort(([a], [b]) => a.localeCompare(b)));
            if (!snapshot.worker || expected !== persisted) {
              const reason = !snapshot.worker ? "the /sync response did not include this worker" : "the /sync response contained missing or outdated jobPrices";
              console.error("[worker-starting-prices] confirmation mismatch", {
                httpStatus: 200,
                reason,
                expected: worker.jobPrices,
                received: snapshot.worker?.jobPrices ?? null,
                revision: snapshot.rev,
              });
              throw new Error(`Starting prices were not confirmed (HTTP 200): ${reason}. Please retry.`);
            }
          }
        }
        await pullAdmin();
      },
      ready,
      blocked: isBlocked(state),
      businessFlowAccess,
      unreadNotifications: unreadNotificationCount(state),
      unreadMessages: unreadMessageCount(state),
      reviewQueue: reviewQueueCount(state),
      openReports: openReportCount(state),
      pendingSuggestions: pendingSuggestionCount(state),
      pendingWorkers: workerQueueCount(state),
      jobs: visibleJobs(state),
      workers: visibleWorkers(state),
      me: myWorker(state),
      getJob: (id) => findJob(state, id),
      applyToJob,
      publishWork,
      publishJob,
      createBooking,
      sendMessage,
      openConversation,
      confirmPayment: (id, result) =>
        dispatch({ type: "confirmPayment", id, at: nowIso(), ...result }),
      signIn: (who) => dispatch({ type: "signIn", ...who }),
      resetDemo: () => {
        dispatch({ type: "reset" });
        toast.success("Demo data reset");
      },
      isBusy: (type, id) =>
        busyKeys.some((k) => (id === undefined ? k.startsWith(`${type}:`) : k === `${type}:${id}`)),
      anyBusy: busyKeys.length > 0,
      busyFor: (id) => busyKeys.some((k) => k.endsWith(`:${id}`)),
    };
  }, [state, ready, dispatchSmart, busyKeys, businessFlowAccess, adminSync]);

  return (
    <DemoStateContext.Provider value={apiValue}>
      {/* Screens copy saved data into form fields when they first appear. Once the saved data has been
          read, start them again so a page refresh never shows empty or default forms. */}
      <Fragment key={ready ? "saved" : "fresh"}>{children}</Fragment>
    </DemoStateContext.Provider>
  );
}

export function useDemoState() {
  const value = useContext(DemoStateContext);
  if (!value) throw new Error("useDemoState must be used within DemoStateProvider");
  return value;
}
