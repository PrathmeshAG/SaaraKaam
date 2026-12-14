import { apiEnabled } from "@/lib/api";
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
import { parseFacebook, parseInstagram, whatsappUrl } from "@/lib/contact";
import { NOT_HOME_FROM_MIN, formatDay, notHomeOpensAt } from "@/lib/schedule";
import { Input } from "@/components/ui/input";
import { nowIso, useDemoState } from "@/lib/demo-state";
import {
  type PushState,
  askForPush,
  isIos,
  isStandalone,
  pushState,
  showTestAlert,
} from "@/lib/push";
import { WalletCard } from "@/components/workers/wallet-card";
import { formatINR, isDemoPhone } from "@/lib/sabkaam";
import { leadsLeft, workerEarnings } from "@/lib/store";
import { formatCountdown, useNow } from "@/lib/use-now";
import { type WorkRequest, type Worker, canShowSocial, planTier, profileChecks, profilePercent, tradeOf } from "@/lib/workers";
import { useCategories } from "@/lib/use-categories";
import { PickAnother } from "@/components/workers/pick-another";
import { WorkerRulesTab } from "@/components/workers/worker-rules";
import { WORKER_PLANS } from "@/lib/payments";
import { type WalletInfo, useExtra } from "@/lib/sync-extras";
import { ConfirmDialog, EmptyState, StatusChip, Time } from "./shared";

export const WORKER_TABS = [
  "home",
  "jobs",
  "time",
  "pro",
  "settings",
  "profile",
  "earnings",
] as const;
export type WorkerTab = (typeof WORKER_TABS)[number];

const LEGACY_WORKER_TAB_REDIRECTS: Record<string, WorkerTab> = {
  requests: "home",
  completed: "jobs",
  alerts: "settings",
  rules: "settings",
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
  profile: "My profile",
  earnings: "Earnings",
};

function ProfileChecklist({ me, pendingOnly = false, onSocialClick }: { me: Worker; pendingOnly?: boolean; onSocialClick?: () => void }) {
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
            {item.key === "social" && onSocialClick ? (
              <button type="button" className="worker-dash-social-action grid gap-1 bg-transparent p-0 text-left text-inherit" onClick={onSocialClick}>
                <strong>{item.label}</strong>{!item.done && <small>{item.hint}</small>}
              </button>
            ) : <span><strong>{item.label}</strong>{!item.done && <small>{item.hint}</small>}</span>}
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
  const setTab = (tab: WorkerTab) => navigate({ to: "/worker", search: { tab }, replace: true });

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
  const finishedJobs = requests.filter((r) => DONE_STATUSES.includes(r.status));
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
          <Button asChild variant="outline">
            <Link to="/workers/$workerId" params={{ workerId: me.id }}>View public profile</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/worker/setup">Edit profile</Link>
          </Button>
        </div>
      }
    >
      <div className="worker-dash-page">
        {me.status !== "Live" && (
          <div className="inline-alert" role="status">
            Your profile is <StatusChip status={me.status} />.{" "}
            {me.status === "Pending review"
              ? "The team checks new profiles within a day. Customers cannot see it yet."
              : me.reason || "Edit your profile and submit again."}
          </div>
        )}
        {(me.noShows ?? 0) > 0 && (
          <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 notranslate" role="alert" translate="no">
            <strong className="block">You have missed {me.noShows} booked visit{me.noShows === 1 ? "" : "s"}.</strong>
            If you do not reach the customer within one hour of the booked time, the booking is cancelled, the customer gets a full refund, and you lose 1 customer. Three missed bookings pause your profile until Support reviews it. Only an admin can reactivate your profile. Message the customer in chat if you will be late.
          </div>
        )}
        {me.status === "Live" && !me.verified && state.serverLive && !state.verification && (
          <div className="mb-4"><IdCheckCard verified={false} name={me.name} /></div>
        )}
        {credits < 1 && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900">
            <span><strong className="block">You have 0 customers left. You are hidden from customers.</strong><small>Every day without a plan, new customers book someone else. Get a plan now to be listed again.</small></span>
            <Button size="sm" variant="destructive" onClick={() => setTab("pro")}>Get a plan</Button>
          </div>
        )}

        <section className="worker-dash-header">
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

        <section className="worker-dash-stats" aria-label="Worker overview">
          <button type="button" onClick={() => setTab("home")}>
            <strong>{freshRequests.length}</strong><span>New requests</span>
          </button>
          <button type="button" onClick={() => setTab("jobs")}>
            <strong>{upcomingJobs.length}</strong><span>Upcoming jobs</span>
          </button>
          <button type="button" onClick={() => setTab("earnings")}>
            <strong>{formatINR(earnings.total)}</strong><span>Visit charges</span>
          </button>
          <button type="button" onClick={() => setTab("profile")}>
            <strong>{profilePercent(me)}%</strong><span>Profile strength</span>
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
              <section className="worker-dash-card notranslate" translate="no">
                <div className="worker-dash-section-heading"><div><h2>Booking requests</h2><p>New requests waiting for your response</p></div><span>{freshRequests.length}</span></div>
                {freshRequests.length ? <div className="grid gap-3"><PickAnother requests={requests} />{freshRequests.map((r) => <RequestCard key={r.id} r={r} />)}</div> : (
                  <div className="worker-dash-empty">
                    <h3>No new booking requests yet</h3>
                    <p>Switch online and complete your profile to help customers find you.</p>
                  </div>
                )}
              </section>
              <section className="worker-dash-card">
                <div className="worker-dash-section-heading"><div><h2>Upcoming jobs</h2><p>Your accepted and in-progress bookings</p></div><button type="button" onClick={() => setTab("jobs")}>View all <ArrowRight size={14} /></button></div>
                {upcomingJobs.length ? <div className="grid gap-3">{upcomingJobs.map((r) => <RequestCard key={r.id} r={r} />)}</div> : <p className="worker-dash-muted">Your accepted jobs will appear here.</p>}
              </section>
              <section className="worker-dash-card">
                <div className="worker-dash-section-heading"><div><h2>Wallet</h2><p>Visit charges in your wallet</p></div><Wallet size={19} /></div>
                {wallet ? <>
                  <strong className="worker-dash-wallet-balance">{formatINR(wallet.balance)}</strong>
                  <div className="worker-dash-wallet-held"><span>Held visit charges</span><strong>{formatINR(heldVisitCharges)}</strong></div>
                </> : <p className="worker-dash-muted">Wallet details will appear here when available.</p>}
                <button type="button" className="worker-dash-text-link" onClick={() => setTab("earnings")}>Go to Earnings <ArrowRight size={14} /></button>
              </section>
            </div>
            <aside className="worker-dash-side-column worker-dash-home-side">
              <section className="worker-dash-card" id="worker-profile-checklist">
                <div className="worker-dash-section-heading"><div><h2>Profile strength</h2></div></div>
                <ProfileChecklist me={me} pendingOnly onSocialClick={() => setTab("settings")} />
                <Button size="sm" variant="outline" onClick={() => navigate({ to: "/worker/setup" })}>Complete profile</Button>
              </section>
              <section className="worker-dash-card">
                <div className="worker-dash-section-heading worker-dash-plan-heading"><div><h2>Your plan</h2><p>{activePlan ? "Your plan is active" : "You are on the free plan"}</p></div><span className="worker-dash-plan-badge worker-dash-plan-badge-polish notranslate" translate="no">{activePlan?.name ?? "Free"}</span></div>
                <strong className="worker-dash-credit-count">{credits} customers left</strong>
                <p className="worker-dash-muted">{activePlan ? "Keep your profile updated to get more bookings." : "Your first customer is free. Choose a plan when you need more customers."}</p>
                <Button size="sm" onClick={() => setTab("pro")}>{activePlan ? "Manage plan" : "Explore plans"} <ArrowRight size={14} /></Button>
              </section>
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
              {finishedJobs.length ? <div className="grid gap-3">{finishedJobs.map((r) => <RequestCard key={r.id} r={r} />)}</div> : <p className="worker-dash-muted">Nothing finished yet.</p>}
            </section>
          </div>
        )}

        {tabParam === "time" && <ScheduleTab me={me} />}
        {tabParam === "pro" && <ProTab me={me} />}
        {tabParam === "settings" && (
          <div className="worker-dash-settings">
            <section className="worker-dash-card"><WorkerContactSettings me={me} /></section>
            <section className="worker-dash-card"><AlertsTab /></section>
            <section className="worker-dash-card"><WorkerRulesTab /></section>
          </div>
        )}
        {tabParam === "profile" && (
          <section className="worker-dash-card grid gap-4">
            <SectionHeading title="Your saved work profile" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <h3 className="mb-2 text-sm font-semibold">Personal details</h3>
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-xs text-muted-foreground">Name</dt><dd className="font-medium">{me.name}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Date of birth (private)</dt><dd className="font-medium">{me.dateOfBirth || "Not added"}</dd></div>
                </dl>
              </div>
              <div className="rounded-lg border border-border p-3">
                <h3 className="mb-2 text-sm font-semibold">Work details</h3>
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-xs text-muted-foreground">Category</dt><dd className="font-medium">{trade?.label ?? category?.name ?? me.trade}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Experience</dt><dd className="font-medium">{me.experienceYears} years</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Job types</dt><dd className="font-medium">{me.skills.length ? me.skills.join(", ") : "Not added"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">About you and your work</dt><dd className="whitespace-pre-wrap font-medium">{me.bio || "Not added"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Languages</dt><dd className="font-medium">{me.languages.join(", ") || "Not added"}</dd></div>
                </dl>
              </div>
              <div className="rounded-lg border border-border p-3">
                <h3 className="mb-2 text-sm font-semibold">Location & travel</h3>
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-xs text-muted-foreground">City and area</dt><dd className="font-medium">{me.area}, {me.city}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Service areas</dt><dd className="font-medium">{me.serviceAreas.length ? me.serviceAreas.join(", ") : `All of ${me.city}`}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Travel mode</dt><dd className="font-medium">{me.travel.mode}{me.travel.mode === "nearby" ? ` · up to ${me.travel.maxTripKm} km` : ""}</dd></div>
                  {me.travel.mode !== "local" && <div><dt className="text-xs text-muted-foreground">Minimum outstation order</dt><dd className="font-medium">{formatINR(me.travel.minOutstationOrder)}</dd></div>}
                  {me.travel.outstationNote && <div><dt className="text-xs text-muted-foreground">Travel note</dt><dd className="font-medium">{me.travel.outstationNote}</dd></div>}
                </dl>
              </div>
              <div className="rounded-lg border border-border p-3">
                <h3 className="mb-2 text-sm font-semibold">Price & availability</h3>
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-xs text-muted-foreground">Starting price</dt><dd className="font-medium">{formatINR(me.price)}</dd></div>
                  {me.dayRate > 0 && <div><dt className="text-xs text-muted-foreground">Day rate</dt><dd className="font-medium">{formatINR(me.dayRate)}</dd></div>}
                  {typeof me.visitFee === "number" && me.visitFee > 0 && <div><dt className="text-xs text-muted-foreground">Visit fee</dt><dd className="font-medium">{formatINR(me.visitFee)}</dd></div>}
                  {(me.priceTiers ?? []).map((tier) => <div key={tier.label}><dt className="text-xs text-muted-foreground">{tier.label}</dt><dd className="font-medium">From {formatINR(tier.from)}</dd></div>)}
                  <div><dt className="text-xs text-muted-foreground">Working days & hours</dt><dd className="font-medium">{me.workingDays} · {me.hours}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Taking bookings</dt><dd className="font-medium">{me.accepting ? "Online" : "Offline"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Urgent work</dt><dd className="font-medium">{me.acceptsUrgent ? "Accepted" : "Not accepted"}</dd></div>
                </dl>
              </div>
              <div className="rounded-lg border border-border p-3">
                <h3 className="mb-2 text-sm font-semibold">Contact & preferences</h3>
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-xs text-muted-foreground">Phone</dt><dd className="font-medium">{me.contact.phone || "Not added"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">WhatsApp</dt><dd className="font-medium">{me.contact.whatsapp || "Not added"}</dd></div>
                  {me.contact.instagram && <div><dt className="text-xs text-muted-foreground">Instagram</dt><dd className="font-medium">{me.contact.instagram}</dd></div>}
                  {me.contact.facebook && <div><dt className="text-xs text-muted-foreground">Facebook</dt><dd className="font-medium">{me.contact.facebook}</dd></div>}
                  <div><dt className="text-xs text-muted-foreground">Notifications</dt><dd className="font-medium">{Object.entries(me.notify).filter(([, enabled]) => enabled).map(([key]) => key).join(", ") || "Off"}</dd></div>
                </dl>
              </div>
              <div className="rounded-lg border border-border p-3">
                <h3 className="mb-2 text-sm font-semibold">Photos & introduction</h3>
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-xs text-muted-foreground">Profile photo</dt><dd className="font-medium">{me.photo ? "Added" : "Not added"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Work photos</dt><dd className="font-medium">{me.portfolio.length} added</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Voice introduction</dt><dd className="font-medium">{me.voiceIntro ? "Added" : "Not added"}</dd></div>
                </dl>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild><Link to="/worker/setup">Edit profile</Link></Button>
              <Button variant="outline" onClick={async () => {
                const url = `${window.location.origin}/workers/${me.id}`;
                try {
                  if (navigator.share) await navigator.share({ title: `${me.name} on SaaraKaam`, url });
                  else { await navigator.clipboard.writeText(url); toast.success("Profile link copied", { description: "Share it on WhatsApp or Instagram to get bookings." }); }
                } catch { /* share sheet closed */ }
              }}><Share2 size={14} /> Share my profile</Button>
            </div>
            <IdCheckCard verified={me.verified} name={me.name} />
            <SectionHeading title="Profile completeness" />
            <ProfileChecklist me={me} onSocialClick={() => setTab("settings")} />
          </section>
        )}
        {tabParam === "earnings" && (
          <section className="worker-dash-card worker-earn-section">
            <div className="worker-earn-heading">
              <SectionHeading title="Earnings" />
            </div>
            <WalletCard />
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
            {requests.filter((r) => r.status === "Completed").length === 0 ? <EmptyState title="No completed jobs yet." text="Accept a request and mark it done to see your earnings here." /> : (
              <div className="activity-list worker-earn-activity-list">{requests.filter((r) => r.status === "Completed").map((r) => (
                <article key={r.id} className="earn-row worker-earn-row">
                  <span className="activity-entry-icon activity-booking"><Wallet size={17} /></span>
                  <span className="earn-main"><strong>{r.customer}</strong><small>{r.area} · <Time iso={r.createdAt} mode="date" /></small></span>
                  <strong className="earn-amount" title="Visit charge">{formatINR(r.payout)}</strong>
                  {r.feedback && <small className="earn-feedback">Customer feedback: “{r.feedback}”</small>}
                </article>
              ))}</div>
            )}
          </section>
        )}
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

function RequestCard({ r }: { r: WorkRequest }) {
  const { state, dispatch, busyFor } = useDemoState();
  const [notHomeOpen, setNotHomeOpen] = useState(false);
  const busy = busyFor(r.id);
  const now = useNow(1000);
  const me = state.workers.find((w) => w.id === r.workerId);
  const credits = me ? leadsLeft(state, me) : 0;
  const [code, setCode] = useState("");
  const paid = ["Accepted", "Quote sent", "In progress", "Awaiting confirmation"].includes(
    r.status,
  );
  const visited = r.visitedAt !== "";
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
    <article id={`req-${r.id}`} className="rounded-xl border border-border bg-card p-4 notranslate" translate="no">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{r.customer}</h3>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <CalendarDays size={13} /> {formatDay(r.date)},{" "}
            {r.time === "ASAP" ? "as soon as possible" : r.time}
          </p>
          <p className="mt-1 flex flex-wrap gap-1.5">
            {r.urgent && <span className="new-mark">Urgent</span>}
            {visit && <span className="new-mark">Visit first, then price</span>}
            {r.sizeLabel && <span className="skill-chip">{r.sizeLabel}</span>}
          </p>
        </div>
        <div className="text-right">
          <StatusChip status={r.status} />
          {r.status === "New" && now > 0 && (
            <p className="mt-1 text-xs font-medium text-amber-700">
              {left > 0 ? `Answer in ${formatCountdown(left)}` : "Expiring…"}
            </p>
          )}
        </div>
      </div>
      <p className="mt-2 flex flex-wrap items-start gap-1.5 text-sm">
        <MapPin size={14} className="mt-0.5 shrink-0" />{" "}
        <>
          {paid || r.status === "Completed"
            ? r.address
            : `${r.area}, ${r.city} (full address after the customer pays)`}
          {r.addressLabel && <span className="ml-2 inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{r.addressLabel === "home" ? "Home" : r.addressLabel === "office" ? "Office" : "Other"}</span>}
          {(paid || r.status === "Completed") && r.addressLabel === "other" && r.addressLabelNote && <span className="ml-2 text-muted-foreground">{r.addressLabelNote}</span>}
        </>
      </p>
      {r.note && <p className="mt-1 rounded-md bg-muted/60 p-2 text-sm">“{r.note}”</p>}
      <dl className="mt-3 grid grid-cols-1 gap-2 text-center text-xs">
        <div className="rounded-lg bg-muted/50 p-2">
          <dt className="text-muted-foreground">Visit charge</dt>
          <dd className="font-semibold">
            {r.advancePaid === 0 ? "Free visit (new workman)" : formatINR(r.advancePaid)}
          </dd>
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


function WorkerContactSettings({ me }: { me: Worker }) {
  const { saveWorker } = useDemoState();
  const [allowCall, setAllowCall] = useState(me.contact?.allowCall ?? true);
  const [allowWhatsapp, setAllowWhatsapp] = useState(me.contact?.allowWhatsapp ?? true);
  const [instagram, setInstagram] = useState(me.contact?.instagram ?? "");
  const [facebook, setFacebook] = useState(me.contact?.facebook ?? "");
  const [saving, setSaving] = useState(false);
  const pro = canShowSocial({ proUntil: me.proUntil, plan: me.plan, planLeft: me.planLeft });

  useEffect(() => {
    setAllowCall(me.contact?.allowCall ?? true);
    setAllowWhatsapp(me.contact?.allowWhatsapp ?? true);
    setInstagram(me.contact?.instagram ?? "");
    setFacebook(me.contact?.facebook ?? "");
  }, [me.id, me.contact?.allowCall, me.contact?.allowWhatsapp, me.contact?.instagram, me.contact?.facebook]);

  const save = async () => {
    const nextInstagram = pro ? (parseInstagram(instagram) ?? "") : (me.contact?.instagram ?? "");
    const nextFacebook = pro ? (parseFacebook(facebook) ?? "") : (me.contact?.facebook ?? "");
    if (pro && instagram.trim() && !nextInstagram) return toast.error("Use your Instagram username or profile link.");
    if (pro && facebook.trim() && !nextFacebook) return toast.error("Use your Facebook page name or link.");
    setSaving(true);
    try {
      await saveWorker({
        ...me,
        contact: {
          ...me.contact,
          allowCall,
          allowWhatsapp,
          instagram: nextInstagram,
          facebook: nextFacebook,
        },
      });
      toast.success("Contact settings saved");
    } catch (error) {
      toast.error("Could not save contact settings", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4">
      <div>
        <h2 className="text-base font-semibold">Contact preferences</h2>
        <p className="mt-1 text-sm text-muted-foreground">Choose how customers can reach you after they pay. In-app chat stays available.</p>
      </div>
      <div className="grid gap-2">
        <label className="flex min-h-[60px] w-full items-center justify-between gap-4 border-b border-border py-3 text-sm">
          <span className="grid min-w-0 gap-1"><strong className="font-semibold">Phone call</strong><small className="text-xs text-muted-foreground">Allow customers to call after a booking.</small></span>
          <Switch checked={allowCall} onCheckedChange={setAllowCall} aria-label="Phone call" />
        </label>
        <label className="flex min-h-[60px] w-full items-center justify-between gap-4 py-3 text-sm">
          <span className="grid min-w-0 gap-1"><strong className="font-semibold">WhatsApp</strong><small className="text-xs text-muted-foreground">Allow customers to message you after a booking.</small></span>
          <Switch checked={allowWhatsapp} onCheckedChange={setAllowWhatsapp} aria-label="WhatsApp" />
        </label>
        <p className="text-xs text-muted-foreground">Your number stays hidden until you accept a booking.</p>
      </div>
      <div className="grid gap-3 border-t border-border pt-4">
        <div>
          <h3 className="text-base font-semibold">Social profiles</h3>
          <p className="mt-1 text-sm text-muted-foreground">Add your Instagram or Facebook so customers can see more of your work.</p>
        </div>
        <label className="grid gap-1 text-sm font-medium">
          Instagram <span className="text-xs font-normal text-muted-foreground">Optional</span>
          <Input value={instagram} maxLength={80} placeholder="@yourname" disabled={!pro}
            onChange={(event) => setInstagram(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Facebook <span className="text-xs font-normal text-muted-foreground">Optional</span>
          <Input value={facebook} maxLength={80} placeholder="facebook.com/yourpage" disabled={!pro}
            onChange={(event) => setFacebook(event.target.value)} />
        </label>
        {!pro && <p className="text-xs text-muted-foreground">Instagram and Facebook links are available on Pro and Premium plans.</p>}
      </div>
      <div className="flex justify-end">
        <Button type="button" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save contact settings"}</Button>
      </div>
    </div>
  );
}

function AlertsTab() {
  const { me } = useDemoState();
  const [push, setPush] = useState<PushState>("default");
  const [installEvent, setInstallEvent] = useState<
    (Event & { prompt: () => Promise<void> }) | null
  >(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setPush(pushState());
    setInstalled(isStandalone());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as Event & { prompt: () => Promise<void> });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", () => setInstalled(true));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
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
            {!installed && installEvent && (
              <Button
                size="sm"
                onClick={async () => {
                  await installEvent.prompt();
                  setInstallEvent(null);
                }}
              >
                <Download size={14} /> Add to home screen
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
          {!installed && !installEvent && (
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
