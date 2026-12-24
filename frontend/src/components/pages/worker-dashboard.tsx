import { SosButton } from "@/components/safety/sos-button";
import { apiEnabled } from "@/lib/api";
import { workerProfileParam } from "@/lib/worker-seo";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  BellRing,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  Download,
  Home,
  MapPin,
  MessageCircle,
  MessageSquareText,
  MoreHorizontal,
  Phone,
  Send,
  Share2,
  Smartphone,
  Star,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageFrame, SectionHeading } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ProofGallery, Timeline } from "@/components/workers/lifecycle";
import { ProTab, ScheduleTab } from "@/components/workers/worker-tools";
import { IdCheckCard } from "@/components/workers/id-check";
import { MapLinks, WorkerAvatar } from "@/components/workers/worker-ui";
import { whatsappUrl } from "@/lib/contact";
import { NOT_HOME_FROM_MIN, formatDay, isWorkerLateCancel, notHomeOpensAt } from "@/lib/schedule";
import { Input } from "@/components/ui/input";
import { nowIso, useDemoState } from "@/lib/demo-state";
import {
  type PushState,
  askForPush,
  isIos,
  pushState,
  showTestAlert,
} from "@/lib/push";
import { installApp, useInstallApp } from "@/lib/install";
import { WalletCard } from "@/components/workers/wallet-card";
import "./worker-earnings.css";
import "./worker-dashboard-home.css";
import { formatINR, isDemoPhone } from "@/lib/sabkaam";
import { leadsLeft, workerEarnings } from "@/lib/store";
import { formatCountdown, useNow } from "@/lib/use-now";
import { type WorkRequest, type Worker, canWorkerCancelBooking, planTier, profileChecks, profilePercent, tradeOf } from "@/lib/workers";
import { useCategories } from "@/lib/use-categories";
import { PickAnother } from "@/components/workers/pick-another";
import { WorkerRulesTab } from "@/components/workers/worker-rules";
import { WorkerSettingsSections } from "./worker-settings-sections";
import { WORKER_PLANS } from "@/lib/payments";
import { type WalletInfo, useExtra } from "@/lib/sync-extras";
import { ConfirmDialog, EmptyState, StatusChip, Time } from "./shared";

export const WORKER_TABS = [
  "home",
  "jobs",
  "time",
  "pro",
  "settings",
  "rules",
  "profile",
  "earnings",
] as const;
export type WorkerTab = (typeof WORKER_TABS)[number];

const LEGACY_WORKER_TAB_REDIRECTS: Record<string, WorkerTab> = {
  requests: "home",
  completed: "jobs",
  alerts: "settings",
  rules: "rules",
};

export function normalizeWorkerTab(value: unknown): WorkerTab | undefined {
  if (typeof value !== "string") return undefined;
  if (WORKER_TABS.includes(value as WorkerTab)) return value as WorkerTab;
  return LEGACY_WORKER_TAB_REDIRECTS[value];
}

/** Bookings that are finished one way or another. */
const DONE_STATUSES: string[] = ["Completed", "Declined", "Expired", "Cancelled"];
const UPCOMING_STATUSES: string[] = [
  "Accepted",
  "Quote sent",
  "In progress",
  "Awaiting confirmation",
];
const TAB_LABEL: Record<WorkerTab, string> = {
  home: "Home",
  jobs: "Jobs",
  time: "My time & area",
  pro: "Plans",
  settings: "Settings",
  rules: "Rules & payments",
  profile: "My profile",
  earnings: "Earnings",
};

function ProfileChecklist({ me, pendingOnly = false }: { me: Worker; pendingOnly?: boolean }) {
  const checks = profileChecks(me);
  const completed = checks.filter((item) => item.done).length;
  const visibleChecks = pendingOnly ? checks.filter((item) => !item.done) : checks;

  return (
    <>
      {pendingOnly && <p className="worker-dash-check-summary">{completed} of {checks.length} done</p>}
      <div className="worker-dash-progress" role="progressbar" aria-valuenow={profilePercent(me)} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${profilePercent(me)}%` }} />
      </div>
      <ul className="worker-dash-checklist worker-dash-checklist-polish">
        {visibleChecks.map((item) => (
          <li key={item.key} className={item.done ? "is-done" : "is-pending"}>
            <span className="worker-dash-check-icon" aria-hidden="true">{item.done ? <Check size={13} /> : <span className="worker-dash-check-empty" />}</span>
            <span><strong>{item.label}</strong>{!item.done && <small>{item.hint}</small>}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function WorkerDashboardPage({ tab: tabParam }: { tab: WorkerTab }) {
  const { state, me, dispatch } = useDemoState();
  const navigate = useNavigate();
  const wallet = useExtra<WalletInfo>("wallet");
  const [visitPaymentsPage, setVisitPaymentsPage] = useState(1);
  const [finishedJobsPage, setFinishedJobsPage] = useState(1);
  const setTab = (tab: WorkerTab) => navigate({ to: "/worker", search: { tab }, replace: true });
  // The summary cards sit above the tabs, so after switching the person must be taken down to the content.
  const openFromCard = (tab: WorkerTab, target = ".worker-dash-tabs") => {
    setTab(tab);
    window.setTimeout(() => document.querySelector(target)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  const { categories } = useCategories();
  if (!me)
    return (
      <PageFrame
        eyebrow="For workmen"
        title="Get bookings from people near you."
        description="Plumbers, electricians, carpenters, painters, photographers and more. Free to join."
      >
        <EmptyState
          image="worker-handshake"
          title="You have not set up a workman profile."
          text="You can still book workers as a customer. One account does both."
          action={
            <Button asChild>
              <Link to="/worker/setup">
                Become a worker <ArrowRight size={15} />
              </Link>
            </Button>
          }
        />
      </PageFrame>
    );

  const category = categories.find((item) => item.slug === me.trade);
  const trade = tradeOf(category?.pricingLike ?? me.trade) ?? (category ? { label: category.name } : undefined);
  const requests = state.workRequests.filter((r) => r.workerId === me.id);
  const freshRequests = requests.filter((r) => r.status === "New");
  const activeRequests = requests.filter((r) => !DONE_STATUSES.includes(r.status));
  const upcomingJobs = requests.filter((r) => UPCOMING_STATUSES.includes(r.status));
  const finishedJobs = requests
    .filter((r) => DONE_STATUSES.includes(r.status))
    .sort((a, b) => Date.parse(b.doneAt || b.createdAt) - Date.parse(a.doneAt || a.createdAt));
  const finishedJobsPageCount = Math.max(1, Math.ceil(finishedJobs.length / 10));
  const currentFinishedJobsPage = Math.min(finishedJobsPage, finishedJobsPageCount);
  const visibleFinishedJobs = finishedJobs.slice((currentFinishedJobsPage - 1) * 10, currentFinishedJobsPage * 10);
  const earnings = workerEarnings(state);
  const credits = leadsLeft(state, me);
  const activePlan = planTier(me) > 0 ? WORKER_PLANS.find((p) => p.id === me.plan) : undefined;
  const heldVisitCharges = requests
    .filter((r) => r.visitedAt !== "" && ["Accepted", "Quote sent", "In progress", "Awaiting confirmation", "Disputed"].includes(r.status))
    .reduce((sum, r) => sum + (r.advancePaid || 0), 0);

  return (
    <PageFrame
      eyebrow="Workman mode"
      title={`Hello, ${me.name.split(" ")[0]}`}
      description={`${trade?.label} · ${me.area}, ${me.city}`}
      action={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className={tabParam === "home" ? "worker-dash-home-public-profile" : undefined}>
            <Link to="/workers/$workerId" params={{ workerId: workerProfileParam(me) }}>View {tabParam === "home" ? "Public Profile" : "public profile"}</Link>
          </Button>
          <Button asChild className={tabParam === "home" ? "worker-dash-home-edit-profile" : undefined}>
            <Link to="/worker/setup">Edit {tabParam === "home" ? "Profile" : "profile"}</Link>
          </Button>
        </div>
      }
    >
      <div className={`worker-dash-page ${tabParam === "home" ? "worker-dash-home-view" : ""}`}>
        {me.status !== "Live" && (
          <div className="inline-alert" role="status">
            Your profile is <StatusChip status={me.status} />.{" "}
            {me.status === "Pending review"
              ? "The team checks new profiles within a day. Customers cannot see it yet."
              : me.reason || "Edit your profile and submit again."}
          </div>
        )}
        {(me.noShows ?? 0) > 0 && (
          <div className="worker-dash-home-alert mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 notranslate" role="alert" translate="no">
            <strong className="block">You have missed {me.noShows} booked visit{me.noShows === 1 ? "" : "s"}.</strong>
            If you do not reach the customer within one hour of the booked time, the booking is cancelled, the customer gets a full refund, and you lose 1 customer. Three missed bookings pause your profile until Support reviews it. Only an admin can reactivate your profile. Message the customer in chat if you will be late.
          </div>
        )}
        <div className="worker-dash-home-verification mb-4"><IdCheckCard verified={me.verified} name={me.name} /></div>
        {credits < 1 && (
          <div role="alert" className="worker-dash-home-alert mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900">
            <span><strong className="block">You have 0 customers left. You are hidden from customers.</strong><small>Every day without a plan, new customers book someone else. Get a plan now to be listed again.</small></span>
            <Button size="sm" variant="destructive" onClick={() => setTab("pro")}>Get a plan</Button>
          </div>
        )}

        <section className="worker-dash-header worker-dash-home-summary">
          <div className="worker-dash-identity">
            <WorkerAvatar worker={me} size={68} />
            <div className="worker-dash-person notranslate" translate="no">
              <h2>{me.name} {me.verified && <BadgeCheck size={17} className="text-emerald-600" />}</h2>
              <p>{trade?.label} · {me.area}, {me.city}</p>
              <span className="worker-dash-rating">
                <Star size={14} fill="currentColor" />
                {me.reviews ? `${me.rating.toFixed(1)} (${me.reviews} reviews)` : "New workman"}
              </span>
            </div>
          </div>
          <div className="worker-dash-status">
            <div>
              <strong>{me.accepting ? "Online: you're receiving bookings" : "Offline"}</strong>
              <small>{me.accepting ? "Customers can find and book you." : "Switch online when you are ready for new bookings."}</small>
            </div>
            <Switch
              checked={me.accepting}
              onCheckedChange={(v) => {
                dispatch({ type: "setWorkerAccepting", id: me.id, accepting: v });
                toast(v ? "You are listed again" : "You are hidden from search", {
                  description: v ? "Customers can book you." : "Existing bookings are not affected.",
                });
              }}
              aria-label="Online and offline"
            />
          </div>
          <div className="worker-dash-plan-strip">
            <span className="worker-dash-plan-badge notranslate" translate="no">{activePlan?.name ?? "Free"}</span>
            <span><strong>{credits}</strong> customer{credits === 1 ? "" : "s"} left</span>
            <Button size="sm" onClick={() => setTab("pro")}>Upgrade <ArrowRight size={14} /></Button>
          </div>
        </section>

        <section className="worker-dash-stats worker-dash-home-kpis" aria-label="Worker overview">
          <button type="button" onClick={() => openFromCard("home", "#worker-booking-requests")} className="worker-dash-kpi">
            <span className="worker-dash-kpi-icon"><BellRing size={18} /></span><strong>{freshRequests.length}</strong><span>New Requests</span><small>Review new leads <ArrowRight size={12} /></small>
          </button>
          <button type="button" onClick={() => openFromCard("jobs")} className="worker-dash-kpi">
            <span className="worker-dash-kpi-icon"><CalendarDays size={18} /></span><strong>{upcomingJobs.length}</strong><span>Upcoming Jobs</span><small>View your schedule <ArrowRight size={12} /></small>
          </button>
          <button type="button" onClick={() => openFromCard("earnings")} className="worker-dash-kpi">
            <span className="worker-dash-kpi-icon"><Wallet size={18} /></span><strong>{formatINR(earnings.total)}</strong><span>Earnings / Visit Charges</span><small>Open earnings <ArrowRight size={12} /></small>
          </button>
          <button type="button" onClick={() => openFromCard("profile")} className="worker-dash-kpi">
            <span className="worker-dash-kpi-icon"><Star size={18} /></span><strong>{profilePercent(me)}%</strong><span>Profile Strength</span><small>Improve your profile <ArrowRight size={12} /></small>
          </button>
        </section>

        <nav className="worker-dash-tabs" aria-label="Worker sections">
          {WORKER_TABS.map((t) => (
            <button key={t} type="button" aria-current={tabParam === t ? "page" : undefined} className={tabParam === t ? "is-active" : ""} onClick={() => setTab(t)}>
              {TAB_LABEL[t]}{t === "home" && freshRequests.length > 0 && <span>{freshRequests.length}</span>}
            </button>
          ))}
        </nav>

        {tabParam === "home" && (
          <div className="worker-dash-columns worker-dash-home-columns">
            <div className="worker-dash-main-column worker-dash-home-main">
              <section id="worker-booking-requests" className="worker-dash-card worker-dash-home-panel notranslate" translate="no">
                <div className="worker-dash-section-heading"><div><h2>Booking Requests</h2><p>New requests waiting for your response</p></div><button type="button" onClick={() => setTab("time")}>Go to availability settings <ArrowRight size={14} /></button><span>{freshRequests.length}</span></div>
                {freshRequests.length ? <div className="grid gap-3"><PickAnother requests={requests} />{freshRequests.map((r) => <RequestCard key={r.id} r={r} />)}</div> : (
                  <div className="worker-dash-empty">
                    <h3>No new booking requests yet</h3>
                    <p>Switch online and complete your profile to help customers find you.</p>
                  </div>
                )}
              </section>
              <section className="worker-dash-card worker-dash-home-panel">
                <div className="worker-dash-section-heading"><div><h2>Upcoming Jobs</h2><p>Your accepted and in-progress bookings</p></div><button type="button" onClick={() => setTab("jobs")}>View All <ArrowRight size={14} /></button></div>
                {upcomingJobs.length ? <div className="grid gap-3">{upcomingJobs.map((r) => <RequestCard key={r.id} r={r} />)}</div> : <p className="worker-dash-muted">Your accepted jobs will appear here.</p>}
              </section>
              <section className="worker-dash-card worker-dash-home-panel worker-dash-home-wallet">
                <div className="worker-dash-section-heading"><div><h2>Wallet &amp; Earnings</h2><p>Visit charges and available balance</p></div><Wallet size={19} /></div>
                {wallet ? <>
                  <strong className="worker-dash-wallet-balance">{formatINR(wallet.balance)}</strong>
                  <div className="worker-dash-wallet-held"><span>Held visit charges</span><strong>{formatINR(heldVisitCharges)}</strong></div>
                </> : <p className="worker-dash-muted">Wallet details will appear here when available.</p>}
                <div className="worker-dash-home-wallet-actions"><button type="button" className="worker-dash-text-link" onClick={() => setTab("earnings")}>Go to Earnings <ArrowRight size={14} /></button><button type="button" className="worker-dash-text-link" onClick={() => setTab("earnings")}>Withdraw / History <ArrowRight size={14} /></button></div>
              </section>
            </div>
            <aside className="worker-dash-side-column worker-dash-home-side">
              <section className="worker-dash-card worker-dash-home-panel" id="worker-profile-checklist">
                <div className="worker-dash-section-heading"><div><h2>Profile Strength</h2><p>Build trust and stand out to customers</p></div></div>
                <ProfileChecklist me={me} pendingOnly />
                <div className="worker-dash-home-profile-actions"><Button size="sm" variant="outline" onClick={() => navigate({ to: "/worker/setup" })}>Add work photos</Button><Button size="sm" onClick={() => navigate({ to: "/worker/setup" })}>Complete profile <ArrowRight size={14} /></Button></div>
              </section>
              <section className="worker-dash-card worker-dash-home-panel worker-dash-home-plan">
                <div className="worker-dash-section-heading worker-dash-plan-heading"><div><h2>Your Plan</h2><p>{activePlan ? "Your plan is active" : "You are on the free plan"}</p></div><span className="worker-dash-plan-badge worker-dash-plan-badge-polish notranslate" translate="no">{activePlan?.name ?? "Free"}</span></div>
                <strong className="worker-dash-credit-count">{credits} customers left</strong>
                <div className="worker-dash-home-plan-progress" role="progressbar" aria-label="Plan customers remaining" aria-valuemin={0} aria-valuemax={activePlan?.customers ?? 1} aria-valuenow={Math.min(credits, activePlan?.customers ?? 1)}><span style={{ width: `${Math.min(100, (credits / (activePlan?.customers ?? 1)) * 100)}%` }} /></div>
                <p className="worker-dash-muted">{activePlan ? "Keep your profile updated to get more bookings." : "Your first customer is free. Choose a plan when you need more customers."}</p>
                <div className="worker-dash-home-plan-actions"><Button size="sm" onClick={() => setTab("pro")}>{activePlan ? "Manage Plan" : "Explore Plans"} <ArrowRight size={14} /></Button><button type="button" className="worker-dash-text-link" onClick={() => setTab("pro")}>View Benefits <ArrowRight size={14} /></button></div>
              </section>
              <section className="worker-dash-card worker-dash-home-panel worker-dash-home-rules"><div className="worker-dash-section-heading"><div><h2>Quick Rules &amp; Support</h2><p>Need a hand with bookings or payments?</p></div></div><p className="worker-dash-muted">Review booking guidelines, visit rules and payment information.</p><button type="button" className="worker-dash-text-link" onClick={() => setTab("rules")}>Open Rules &amp; Support <ArrowRight size={14} /></button></section>
            </aside>
          </div>
        )}

        {tabParam === "jobs" && (
          <div className="worker-dash-jobs">
            <section className="worker-dash-card">
              <div className="worker-dash-section-heading"><div><h2>Active bookings</h2><p>New requests and jobs in progress</p></div><span>{activeRequests.length}</span></div>
              {activeRequests.length ? <div className="grid gap-3">{activeRequests.map((r) => <RequestCard key={r.id} r={r} />)}</div> : <div className="worker-dash-empty"><h3>No active bookings</h3><p>New requests will appear here when customers book you.</p><Button size="sm" onClick={() => setTab("home")}>Go to Home</Button></div>}
            </section>
            <section className="worker-dash-card">
              <div className="worker-dash-section-heading"><div><h2>Finished bookings</h2><p>Completed, declined, expired and cancelled requests</p></div><span>{finishedJobs.length}</span></div>
              {finishedJobs.length ? (
                <>
                  <div className="worker-finished-grid">{visibleFinishedJobs.map((r) => <RequestCard key={r.id} r={r} compact />)}</div>
                  <div className="worker-earn-pagination" aria-label="Finished bookings pagination">
                    <Button type="button" variant="outline" size="sm" disabled={currentFinishedJobsPage === 1} onClick={() => setFinishedJobsPage(currentFinishedJobsPage - 1)}>Previous</Button>
                    <span aria-live="polite">Page {currentFinishedJobsPage} of {finishedJobsPageCount}</span>
                    <Button type="button" variant="outline" size="sm" disabled={currentFinishedJobsPage === finishedJobsPageCount} onClick={() => setFinishedJobsPage(currentFinishedJobsPage + 1)}>Next</Button>
                  </div>
                </>
              ) : <p className="worker-dash-muted">Nothing finished yet.</p>}
            </section>
          </div>
        )}

        {tabParam === "time" && <ScheduleTab me={me} />}
        {tabParam === "pro" && <ProTab me={me} />}
        {tabParam === "settings" && (
          <div className="worker-dash-settings">
            <WorkerSettingsSections me={me} />
            <section className="worker-dash-card"><AlertsTab /></section>
          </div>
        )}
        {tabParam === "rules" && <section className="worker-dash-card"><WorkerRulesTab /></section>}
        {tabParam === "profile" && (
          <section className="worker-dash-card grid gap-4">
            <SectionHeading title={`Profile completeness · ${profilePercent(me)}%`} />
            <ProfileChecklist me={me} />
            <div>
              <Button asChild><Link to="/worker/setup">Edit profile</Link></Button>
            </div>
          </section>
        )}
        {tabParam === "earnings" && (() => {
          const completedPayments = requests
            .filter((r) => r.status === "Completed")
            .sort((a, b) => Date.parse(b.doneAt || b.createdAt) - Date.parse(a.doneAt || a.createdAt));
          const visitPaymentsPageCount = Math.max(1, Math.ceil(completedPayments.length / 6));
          const currentVisitPaymentsPage = Math.min(visitPaymentsPage, visitPaymentsPageCount);
          const visibleVisitPayments = completedPayments.slice((currentVisitPaymentsPage - 1) * 6, currentVisitPaymentsPage * 6);
          return (
            <section className="worker-dash-card worker-earn-section">
              <div className="worker-earn-heading">
                <div><h2>Earnings &amp; Payouts</h2><p>Worker dashboard / Earnings</p></div>
              </div>
              <WalletCard />
              <section className="worker-earn-payments" aria-label="Visit charge payments">
                <div className="worker-dash-section-heading">
                  <div><h2>Visit charge payments</h2><p>Completed visits · newest first</p></div>
                  <span>{completedPayments.length}</span>
                </div>
                {completedPayments.length === 0 ? (
                  <EmptyState title="No completed jobs yet." text="Accept a request and mark it done to see your earnings here." />
                ) : (
                  <>
                    <div className="activity-list worker-earn-activity-list">
                      {visibleVisitPayments.map((r) => (
                        <article key={r.id} className="earn-row worker-earn-row">
                          <span className="activity-entry-icon activity-booking"><Wallet size={17} /></span>
                          <span className="earn-main"><strong>{r.customer}</strong><small>{r.area} · <Time iso={r.createdAt} mode="date" /></small></span>
                          <strong className="earn-amount" title="Visit charge">{formatINR(r.payout)}</strong>
                          {r.feedback && <small className="earn-feedback">Customer feedback: “{r.feedback}”</small>}
                        </article>
                      ))}
                    </div>
                    <div className="worker-earn-pagination" aria-label="Visit charge payments pagination">
                      <Button type="button" variant="outline" size="sm" disabled={currentVisitPaymentsPage === 1} onClick={() => setVisitPaymentsPage(currentVisitPaymentsPage - 1)}>Previous</Button>
                      <span aria-live="polite">Page {currentVisitPaymentsPage} of {visitPaymentsPageCount}</span>
                      <Button type="button" variant="outline" size="sm" disabled={currentVisitPaymentsPage === visitPaymentsPageCount} onClick={() => setVisitPaymentsPage(currentVisitPaymentsPage + 1)}>Next</Button>
                    </div>
                  </>
                )}
              </section>
              <div className="worker-earn-stats">
                <article className="worker-earn-stat">
                  <span className="worker-earn-stat-icon"><Wallet size={17} /></span>
                  <strong>{formatINR(earnings.total)}</strong>
                  <small>Visit charges received</small>
                </article>
                <article className="worker-earn-stat">
                  <span className="worker-earn-stat-icon"><CalendarDays size={17} /></span>
                  <strong>{formatINR(earnings.pending)}</strong>
                  <small>Visit charges on the way</small>
                </article>
                <article className="worker-earn-stat">
                  <span className="worker-earn-stat-icon"><BriefcaseBusiness size={17} /></span>
                  <strong>{earnings.jobs}</strong>
                  <small>Jobs completed</small>
                </article>
              </div>
              <div className="worker-earn-info-note">
                <span className="worker-earn-info-icon"><Wallet size={17} /></span>
                <p>
                  Only visit charges paid through SaaraKaam are listed here. You collect the work price from the customer directly (cash or UPI), so it is not shown. SaaraKaam takes no commission on it. A visit charge reaches your wallet when the customer confirms the job, or 3 hours after you mark it done if no problem is reported.
                </p>
              </div>
            </section>
          );
        })()}
      </div>

      <nav className="worker-dash-mobile-nav" aria-label="Worker quick navigation">
        <button type="button" className={tabParam === "home" ? "is-active" : ""} onClick={() => setTab("home")}><Home size={19} /><span>Home</span></button>
        <button type="button" className={tabParam === "jobs" ? "is-active" : ""} onClick={() => setTab("jobs")}><BriefcaseBusiness size={19} /><span>Jobs</span></button>
        <button type="button" className={tabParam === "earnings" ? "is-active" : ""} onClick={() => setTab("earnings")}><Wallet size={19} /><span>Earnings</span></button>
        <Link to="/messages"><MessageCircle size={19} /><span>Chat</span></Link>
        <details className="worker-dash-more">
          <summary><MoreHorizontal size={19} /><span>More</span></summary>
          <div className="worker-dash-more-menu">
            <button type="button" onClick={() => setTab("time")}>My time & area</button>
            <button type="button" onClick={() => setTab("pro")}>Plans</button>
            <button type="button" onClick={() => setTab("settings")}>Settings</button>
            <button type="button" onClick={() => setTab("profile")}>My profile</button>
          </div>
        </details>
      </nav>
    </PageFrame>
  );
}

function RequestCard({ r, compact = false }: { r: WorkRequest; compact?: boolean }) {
  const { state, dispatch, busyFor } = useDemoState();
  const [notHomeOpen, setNotHomeOpen] = useState(false);
  const [workerCancelOpen, setWorkerCancelOpen] = useState(false);
  const [workerCancelReason, setWorkerCancelReason] = useState<"" | "sick" | "vehicle" | "wrong-booking" | "other">("");
  const busy = busyFor(r.id);
  const now = useNow(1000);
  const me = state.workers.find((w) => w.id === r.workerId);
  const credits = me ? leadsLeft(state, me) : 0;
  const [code, setCode] = useState("");
  const paid = ["Accepted", "Quote sent", "In progress", "Awaiting confirmation"].includes(
    r.status,
  );
  const visited = r.visitedAt !== "";
  const canWorkerCancel = canWorkerCancelBooking(r);
  const workerCancelLate = now > 0 && isWorkerLateCancel(r, now);
  const payLeft = r.status === "Awaiting payment" && r.payBy && now ? Date.parse(r.payBy) - now : 0;
  const left = r.status === "New" && now ? Date.parse(r.expiresAt) - now : 0;
  const confirmLeft =
    r.status === "Awaiting confirmation" && r.confirmBy && now ? Date.parse(r.confirmBy) - now : 0;
  const demo = isDemoPhone(r.phone);
  const visit = r.kind === "visit";
  const [error, setError] = useState("");
  const act = (response: "accept" | "decline") => {
    dispatch({ type: "respondRequest", id: r.id, response, at: nowIso() });
    toast(
      response === "accept"
        ? `Accepted. The customer has ${state.adminSettings.payWindowMins} minutes to pay.`
        : "Declined.",
    );
  };
  const finish = () => {
    dispatch({
      type: "markDone",
      id: r.id,
      at: nowIso(),
      finalAmount: r.quoteAmount || r.budget,
      receivedAmount: 0,
      note: "",
      photos: [],
    });
    toast.success("Sent to the customer to rate");
  };
  const working = r.status === "In progress" || (r.status === "Accepted" && visited);
  const checkCode = () => {
    if (!/^\d{4}$/.test(code)) return setError("Enter the 4-digit code the customer shows you.");
    // With the server, the code is never sent to the worker's phone, so only the server can check it.
    if (!apiEnabled && code !== r.visitCode)
      return setError("That code does not match. Ask the customer again.");
    setError("");
    dispatch({ type: "verifyVisit", id: r.id, code, at: nowIso() });
    if (!apiEnabled)
      toast.success("Visit confirmed", {
        description: "Your visit charge moves to your wallet when the customer confirms the job, or 3 hours after you mark it done if no problem is reported.",
      });
  };
  return (
    <article id={`req-${r.id}`} className={`rounded-xl border border-border bg-card p-4 notranslate ${compact ? "worker-finished-card" : ""}`} translate="no">
      <div className={compact ? "worker-finished-top" : "flex flex-wrap items-start justify-between gap-2"}>
        <div>
          <h3 className="font-semibold">{r.customer}</h3>
          {!compact && <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <CalendarDays size={13} /> {formatDay(r.date)},{" "}
            {r.time === "ASAP" ? "as soon as possible" : r.time}
          </p>}
          <p className="mt-1 flex flex-wrap gap-1.5">
            {r.urgent && <span className="new-mark">Urgent</span>}
            {r.outstation && <span className="new-mark">Outstation order</span>}
            {visit && <span className="new-mark">Visit first, then price</span>}
            {r.sizeLabel && <span className="skill-chip">{r.sizeLabel}</span>}
          </p>
        </div>
        <div className={compact ? "worker-finished-status" : "text-right"}>
          <StatusChip status={r.status} />
          {r.status === "New" && now > 0 && (
            <p className="mt-1 text-xs font-medium text-amber-700">
              {left > 0 ? `Answer in ${formatCountdown(left)}` : "Expiring…"}
            </p>
          )}
        </div>
      </div>
      {compact ? (
        <p className="worker-finished-meta">
          <span><CalendarDays size={12} /> {formatDay(r.date)}, {r.time === "ASAP" ? "ASAP" : r.time}</span>
          <span>{tradeOf(me?.trade ?? "")?.label ?? "Service"}</span>
          <span><MapPin size={12} /> {paid || r.status === "Completed" ? r.address : [r.area, r.city, r.approxKm ? `approx ${r.approxKm} km away` : ""].filter(Boolean).join(", ")}</span>
        </p>
      ) : (
        <p className="mt-2 flex flex-wrap items-start gap-1.5 text-sm">
          <MapPin size={14} className="mt-0.5 shrink-0" />{" "}
          <>
            {paid || r.status === "Completed"
              ? r.address
              : `${[r.area, r.city, r.approxKm ? `approx ${r.approxKm} km away` : ""].filter(Boolean).join(", ")} (full address after the customer pays)`}
            {r.addressLabel && <span className="ml-2 inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{r.addressLabel === "home" ? "Home" : r.addressLabel === "office" ? "Office" : "Other"}</span>}
            {(paid || r.status === "Completed") && r.addressLabel === "other" && r.addressLabelNote && <span className="ml-2 text-muted-foreground">{r.addressLabelNote}</span>}
          </>
        </p>
      )}
      {r.outstation && r.outstationMinimumAccepted && (r.outstationMinimumOrder ?? 0) > 0 && (
        <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-900" role="status">
          Outstation order for {r.city}. Customer is ready for your minimum order of {formatINR(r.outstationMinimumOrder!)}, which applies instead of a smaller starting price.
        </p>
      )}
      {r.note && <p className="mt-1 rounded-md bg-muted/60 p-2 text-sm">“{r.note}”</p>}
      <dl className={compact ? "worker-finished-charge" : "mt-3 grid grid-cols-1 gap-2 text-center text-xs"}>
        <div className={compact ? "" : "rounded-lg bg-muted/50 p-2"}>
          <dt className={compact ? "" : "text-muted-foreground"}>Visit charge</dt>
          <dd className="font-semibold">{r.advancePaid === 0 ? "Free visit (new workman)" : formatINR(r.advancePaid)}</dd>
        </div>
      </dl>
      {(paid || r.status === "Completed") && (
        <div className="mt-3">
          {r.contactName && (
            <p className="mb-2 rounded-lg bg-sky-50 p-2 text-sm text-sky-900">
              Booked for someone else. Go to the address below and ask for{" "}
              <strong>{r.contactName}</strong>.
            </p>
          )}
          <MapLinks mapsUrl={r.mapsUrl} address={r.address} lat={r.lat} lng={r.lng} showMap />
        </div>
      )}
      {canWorkerCancel && (
        <div className="mt-3">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setWorkerCancelOpen(true)}>
            Can't come? Cancel
          </Button>
          <ConfirmDialog
            open={workerCancelOpen}
            onOpenChange={setWorkerCancelOpen}
            title="Cancel this booking?"
            description={
              <div className="grid gap-3 text-sm">
                <label className="grid gap-1">
                  <span>Reason (optional)</span>
                  <select className="h-10 rounded-md border border-input bg-background px-3" value={workerCancelReason} onChange={(event) => setWorkerCancelReason(event.target.value as typeof workerCancelReason)}>
                    <option value="">Choose a reason</option>
                    <option value="sick">Sick</option>
                    <option value="vehicle">Vehicle problem</option>
                    <option value="wrong-booking">Wrong booking</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                {r.status === "Awaiting payment" ? (
                  <p>Nothing was charged. The customer can pick another worker.</p>
                ) : (
                  <>
                    <p>The customer gets a full refund. This counts as a failed job on your record.</p>
                    {workerCancelLate && <p>Cancelling this close to the visit also costs you one customer.</p>}
                  </>
                )}
              </div>
            }
            confirmLabel="Cancel booking"
            destructive
            loading={busy}
            onConfirm={() => {
              dispatch({ type: "workerCancelBooking", id: r.id, ...(workerCancelReason ? { reason: workerCancelReason } : {}), at: nowIso() });
              toast.success("Booking cancelled. The customer has been notified.");
              setWorkerCancelReason("");
              setWorkerCancelOpen(false);
            }}
          />
        </div>
      )}
      {r.status === "Awaiting payment" && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">
          You accepted. Waiting for the customer to pay.{" "}
          {now > 0 && (payLeft > 0 ? `${formatCountdown(payLeft)} left.` : "Checking…")}
        </p>
      )}
      {r.status === "Accepted" && !visited && (
        <div className="mt-3 grid gap-2 rounded-lg border border-border p-3">
          {!r.leftAt && (
            <Button
              size="sm"
              variant="outline"
              loading={busy}
              onClick={() => {
                dispatch({ type: "leftForVisit", id: r.id, at: nowIso() });
                toast.success("Customer told you are on the way");
              }}
            >
              I have left for the visit
            </Button>
          )}
          {r.leftAt && (
            <small className="text-muted-foreground">Customer knows you are on the way.</small>
          )}
          {r.leftAt && apiEnabled && (
            <>
              {/* Always on screen once the worker has left; it unlocks 15 minutes before the booked time. */}
              <Button
                size="sm"
                variant="ghost"
                disabled={now < notHomeOpensAt(r)}
                onClick={() => setNotHomeOpen(true)}
              >
                I reached but the customer is not at home
              </Button>
              {now < notHomeOpensAt(r) && (
                <small className="text-muted-foreground">
                  This button works from {NOT_HOME_FROM_MIN} minutes before the booked time ({formatDay(r.date)}, {r.time}).
                </small>
              )}
              <ConfirmDialog
                open={notHomeOpen}
                onOpenChange={setNotHomeOpen}
                title="Customer not at home?"
                description="Only report this if you are at the address and could not meet the customer. The SaaraKaam team will call the customer. If they confirm, your visit charge is added to your wallet. If they were home, they are refunded."
                confirmLabel="Send report"
                destructive
                onConfirm={() => {
                  dispatch({ type: "reportNotHome", id: r.id, at: nowIso() });
                  toast.success("Reported. The support team will check with the customer.");
                  setNotHomeOpen(false);
                }}
              />
            </>
          )}
          <strong className="text-sm">When you reach, ask for the 4-digit visit code</strong>
          <p className="text-xs text-muted-foreground">
            Enter it to release your visit charge
            {r.advancePaid === 0 ? " (free visit: it confirms you came)" : ""}. No code, no payment.
          </p>
          <div className="flex gap-2">
            <Input
              inputMode="numeric"
              aria-label="Visit code"
              placeholder="0000"
              maxLength={4}
              className="w-28 text-center tracking-widest"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
            />
            <Button size="sm" onClick={checkCode} disabled={code.length !== 4} loading={busy}>
              Confirm visit
            </Button>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      {r.status === "New" && r.advancePaid === 0 && (
        <p className="mt-3 rounded-md bg-amber-50 p-2 text-xs text-amber-900" role="note">
          This is a free visit (new-worker offer), so no visit charge will be added to your wallet
          for it. The work price you agree with the customer is still yours.
        </p>
      )}
      {r.status === "New" && (
        <div className="mt-3 flex gap-2">
          <Button onClick={() => act("accept")} disabled={credits < 1} loading={busy}>
            {!busy && <Check size={14} />} {busy ? "Please wait…" : "Accept"}
          </Button>
          <Button variant="outline" onClick={() => act("decline")} disabled={busy}>
            <X size={14} /> Decline
          </Button>
          {credits < 1 && (
            <Link to="/worker" search={{ tab: "pro" }} className="self-center text-xs underline">
              No customers left. Add more
            </Link>
          )}
        </div>
      )}
      {["Accepted", "Quote sent", "In progress", "Awaiting confirmation", "Disputed"].includes(r.status) && paid && <SosButton bookingId={r.id} />}
      {["Accepted", "Quote sent", "In progress", "Awaiting confirmation"].includes(r.status) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {demo ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                toast("Sample customer", {
                  description: "Calling is switched off for sample customers.",
                })
              }
            >
              <Phone size={14} /> Call customer
            </Button>
          ) : (
            <Button asChild variant="outline" size="sm">
              <a href={`tel:+91${r.contactPhone || r.phone}`}>
                <Phone size={14} />{" "}
                {r.contactName ? `Call ${r.contactName.split(" ")[0]}` : "Call customer"}
              </a>
            </Button>
          )}
          {!demo && (
            <Button asChild variant="outline" size="sm">
              <a
                href={whatsappUrl(
                  r.contactPhone || r.phone,
                  `Hi ${(r.contactName || r.customer).split(" ")[0]}, I am on my way for your SaaraKaam booking.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageSquareText size={14} /> WhatsApp
              </a>
            </Button>
          )}
        </div>
      )}

      {working && (
        <div className="mt-3 grid gap-2 rounded-lg border border-border p-3">
          <strong className="text-sm">Job finished?</strong>
          <p className="text-xs text-muted-foreground">
            Settle the price directly with the customer. Tap below when the work is done: your visit charge reaches your wallet when the customer
            confirms it, or automatically 3 hours later if no problem is reported.
          </p>
          <div>
            <Button size="sm" loading={busy} onClick={finish}>
              <Check size={14} /> Work is done
            </Button>
          </div>
        </div>
      )}
      {r.status === "Awaiting confirmation" && (
        <div className="mt-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-900">
          Waiting for the customer to rate the work.{" "}
          {now && confirmLeft > 0
            ? `Accepted automatically in ${formatCountdown(confirmLeft)} if they say nothing.`
            : ""}
        </div>
      )}
      {r.status === "Disputed" && (
        <div className="mt-3 rounded-lg border-2 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          <strong>The SaaraKaam team is looking into this.</strong>{" "}
          {r.issueBy === "worker"
            ? "You reported that the customer was not at home. We are checking with the customer and may call you too. Please keep your phone on. We will tell you the decision here."
            : `The customer reported a problem: “${r.issueReason}”. We will contact you, check the details and decide within 2 working days.`}
        </div>
      )}
      {(r.status === "Completed" || r.status === "Awaiting confirmation") && r.doneAt && (
        <div className="mt-3 grid gap-2">
          <ProofGallery title="Before" photos={r.proofBefore} />
          <ProofGallery title="After" photos={r.proofAfter} />
          <p className="text-xs text-muted-foreground">
            {r.daysTaken} day{r.daysTaken > 1 ? "s" : ""} · no commission, settled directly with the
            customer
          </p>
        </div>
      )}
      {r.events.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-muted-foreground">History</summary>
          <div className="mt-2">
            <Timeline events={r.events} />
          </div>
        </details>
      )}
    </article>
  );
}

function AlertsTab() {
  const { me } = useDemoState();
  const [push, setPush] = useState<PushState>("default");
  const { installed, canPrompt } = useInstallApp();
  useEffect(() => {
    setPush(pushState());
  }, []);
  if (!me) return null;
  const sample = `*New SaaraKaam booking*\nAnjali · Dharampeth\nTomorrow 10:00 AM · ₹500\nMap: https://maps.app.goo.gl/…\nReply 1 to ACCEPT or 2 to DECLINE`;

  return (
    <section className="grid gap-3">
      <SectionHeading title="How you hear about a booking, even when the app is closed" />
      <p className="text-sm text-muted-foreground">
        Customers book on the website, but you should not have to keep it open. SaaraKaam tries
        these in order until you answer. The first three cost you nothing.
      </p>
      <ol className="grid gap-3">
        <li className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
                1
              </span>{" "}
              Phone alert{" "}
              <StatusChip
                status={push === "granted" ? "Active" : push === "denied" ? "Rejected" : "Pending"}
                label={
                  push === "granted"
                    ? "On"
                    : push === "denied"
                      ? "Blocked"
                      : push === "unsupported"
                        ? "Not supported"
                        : "Off"
                }
              />
            </h3>
            <span className="text-xs text-muted-foreground">Free · instant</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Add SaaraKaam to your home screen and allow alerts. You get a sound and vibration like
            any app. Works on Android Chrome with the browser closed.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!installed && (
              <Button size="sm" onClick={() => void installApp()}>
                <Download size={14} /> Install app
              </Button>
            )}
            {installed && (
              <span className="inline-flex items-center gap-1 text-sm text-emerald-700">
                <Check size={14} /> Installed
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={push === "unsupported" || push === "denied"}
              onClick={async () => {
                const result = push === "granted" ? "granted" : await askForPush();
                setPush(result);
                if (result === "granted") {
                  const ok = await showTestAlert();
                  toast[ok ? "success" : "error"](
                    ok
                      ? "Test alert sent. Check your notifications."
                      : "Could not show an alert on this device.",
                  );
                } else if (result === "denied")
                  toast.error("Alerts are blocked. Allow them in your browser's site settings.");
              }}
            >
              <BellRing size={14} /> {push === "granted" ? "Send a test alert" : "Allow alerts"}
            </Button>
          </div>
          {!installed && !canPrompt && (
            <p className="mt-2 text-xs text-muted-foreground">
              {isIos()
                ? "On iPhone: tap Share, then “Add to Home Screen”. Alerts need iOS 16.4 or newer."
                : "On Android Chrome: open the ⋮ menu and choose “Add to Home screen” or “Install app”."}
            </p>
          )}
        </li>
        <li className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
                2
              </span>{" "}
              WhatsApp message
            </h3>
            <span className="text-xs text-muted-foreground">
              Free for you · sent to +91 {me.contact.whatsapp || me.contact.phone}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            If you have not opened the alert in 2 minutes, we message your WhatsApp with the booking
            and map link.
          </p>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-emerald-50 p-3 text-xs text-emerald-950">
            {sample}
          </pre>
        </li>
        <li className="rounded-xl border border-border bg-card p-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
              3
            </span>{" "}
            The customer can nudge you
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            After paying, the customer sees a “Send details on WhatsApp” button. It opens their
            WhatsApp with the job, address and map link already typed for you. No server needed.
          </p>
        </li>
        <li className="rounded-xl border border-border bg-card p-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-muted text-xs">4</span>{" "}
            SMS and a call from our team{" "}
            <span className="text-xs font-normal text-muted-foreground">
              backup, after 5–10 minutes
            </span>
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Only if you still have not answered. SMS costs the platform a few paise each, so it is
            the last step. If you never reply, the customer is refunded and offered someone else.
          </p>
        </li>
      </ol>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Smartphone size={13} /> These alerts begin when SaaraKaam goes live with its server. Phone
        alert permission and the install button already work today.
      </p>
    </section>
  );
}
