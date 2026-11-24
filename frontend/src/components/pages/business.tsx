import { apiEnabled } from "@/lib/api";
import { FreeJobCard, JobPlanCard } from "@/components/plan-cards";
import { Illustration } from "@/components/illustration";
import { api } from "@/lib/api";
import { ResumeSummary } from "./resume-card";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  MessageCircle,
  Plus,
  Search,
  Sparkles,
  Store,
  TrendingUp,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CountUp } from "@/components/motion";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { ProofPicker } from "@/components/workers/lifecycle";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDemoState } from "@/lib/demo-state";
import { areasOf, isSafeMapsUrl, isValidCityName, normalizeCityName, suggestCityName } from "@/lib/geo";
import { cleanText, digitsOnly } from "@/lib/contact";
import {
  type Interview,
  formatINR,
  normalizeIndianMobile,
  sampleApplicants,
  slugify,
} from "@/lib/sabkaam";
import { emptyBusiness, enabledCategoryNames } from "@/lib/store";
import { StatusChip } from "./shared";
import { planQuote } from "@/lib/payments";

const TABS = ["Overview", "Openings & applicants", "Plans & billing", "Business profile"] as const;
type Tab = (typeof TABS)[number];

/** First screen of "Business": one clear step. Nothing else is shown until the profile exists. */
export function BusinessPage() {
  const { state } = useDemoState();
  const [creating, setCreating] = useState(false);
  if (state.business.ready) return <BusinessWorkspace key="ready" />;
  if (creating) return <BusinessWorkspace key="setup" setup />;
  return (
    <PageFrame eyebrow="SaaraKaam for business" title="Hire local people, fast." description="">
      <Illustration name="shop-owner-counter" className="business-hero-image mb-4 w-full" />
      <section className="bz-hero" aria-label="Create your business profile">
        <div className="bz-orbit" aria-hidden="true">
          <span className="bz-ico i1">
            <Store size={22} />
          </span>
          <span className="bz-ico i2">
            <Users size={22} />
          </span>
          <span className="bz-ico i3">
            <BriefcaseBusiness size={22} />
          </span>
          <span className="bz-ico i4">
            <TrendingUp size={22} />
          </span>
          <span className="bz-ico i5">
            <BadgeCheck size={22} />
          </span>
          <span className="bz-core">
            <Sparkles size={34} />
          </span>
        </div>
        <h2>Create your business profile</h2>
        <p>
          Two minutes. Add your shop or company once, then post jobs, get applicants and shortlist
          the right people near you.
        </p>
        <ul className="bz-points">
          <li>
            <BadgeCheck size={15} /> Your shop page for local job seekers
          </li>
          <li>
            <BadgeCheck size={15} /> Post jobs only after your profile is ready
          </li>
          <li>
            <BadgeCheck size={15} /> Applicants, interviews and shortlists in one place
          </li>
        </ul>
        <Button size="lg" className="bz-cta" onClick={() => setCreating(true)}>
          Create your business profile <ArrowRight size={18} />
        </Button>
      </section>
    </PageFrame>
  );
}

function BusinessWorkspace({ setup = false }: { setup?: boolean }) {
  const { state, dispatch, jobs, openConversation } = useDemoState();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>(setup ? "Business profile" : "Overview");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState(setup ? emptyBusiness() : state.business);
  const [nameError, setNameError] = useState("");
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [invite, setInvite] = useState<{ key: string; name: string; job: string } | null>(null);
  const [iv, setIv] = useState({ date: "", time: "11:00", message: "" });
  const [ivErr, setIvErr] = useState("");
  const [businessVerification, setBusinessVerification] = useState<{
    proofType: string;
    status: "Submitted" | "Approved" | "Rejected";
    note: string;
    submittedAt: string;
  } | null>(null);
  const [proofType, setProofType] = useState<
    "GSTIN" | "Shop licence" | "Udyam" | "Trade licence" | "Other"
  >("GSTIN");
  const [proofLast4, setProofLast4] = useState("");
  const [legalName, setLegalName] = useState(form.name);
  const [verificationBusy, setVerificationBusy] = useState(false);
  useEffect(() => {
    if (!state.serverLive) return;
    void api<{ verification: typeof businessVerification }>("/me/business-verification")
      .then((result) => setBusinessVerification(result.verification))
      .catch(() => undefined);
  }, [state.serverLive]);
  useEffect(() => setLegalName(form.name), [form.name]);
  const submitBusinessVerification = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^[0-9A-Za-z]{4}$/.test(proofLast4)) {
      toast.error("Enter the last 4 characters only.");
      return;
    }
    setVerificationBusy(true);
    try {
      const result = await api<{ verification: NonNullable<typeof businessVerification> }>(
        "/me/business-verification",
        {
          body: { proofType, proofLast4, legalName },
        },
      );
      setBusinessVerification(result.verification);
      setProofLast4("");
      toast.success("Business verification submitted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not submit verification");
    } finally {
      setVerificationBusy(false);
    }
  };
  const today = new Date().toISOString().slice(0, 10);

  // The sample business shows three seeded openings plus anything the demo user has posted that is live.
  const openings = useMemo(() => jobs.filter((j) => j.ownerListing), [jobs]);
  const rows = openings.filter((job) =>
    `${job.title} ${job.location}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const applicantsOf = (id: string) =>
    state.serverLive ? (state.jobApplicants[id] ?? []) : sampleApplicants(id);
  const totalApplicants = openings.reduce((sum, job) => sum + applicantsOf(job.id).length, 0);
  const shortlisted = Object.values(state.applicantDecisions).filter(
    (d) => d === "Shortlisted",
  ).length;

  const saveProfile = (event: React.FormEvent) => {
    event.preventDefault();
    const city = normalizeCityName(form.city);
    const suggestion = suggestCityName(city);
    if (suggestion && window.confirm(`Did you mean "${suggestion}" instead of "${city}"? Choose Cancel to keep your entered city.`)) {
      setForm((current) => ({ ...current, city: suggestion }));
      toast.info(`City changed to ${suggestion}. Review and save again.`);
      return;
    }
    if (form.name.trim().length < 2) {
      setNameError("Enter a business name.");
      return;
    }
    const e: Record<string, string> = {};
    if (!isValidCityName(form.city)) e["city"] = "Enter a valid city or town name (letters only).";
    if (form.address.trim() && form.address.trim().length < 10)
      e["address"] = "Enter the full address.";
    if (form.mapsUrl.trim() && !isSafeMapsUrl(form.mapsUrl))
      e["mapsUrl"] = "Paste a Google Maps link.";
    if (form.hrPhone.trim() && !normalizeIndianMobile(form.hrPhone))
      e["hrPhone"] = "Enter a valid 10-digit mobile number.";
    setFieldErr(e);
    if (Object.keys(e).length) return;
    setNameError("");
    dispatch({
      type: "updateBusiness",
      patch: {
        ...form,
        city,
        locality: cleanText(form.locality, 80),
        name: cleanText(form.name, 80),
        about: cleanText(form.about, 500),
        address: cleanText(form.address, 200),
        hrName: cleanText(form.hrName, 60),
        hours: cleanText(form.hours, 60),
        photos: form.photos.filter((p) => p.startsWith("data:image/")).slice(0, 4),
        hrPhone: normalizeIndianMobile(form.hrPhone) ?? "",
        mapsUrl: form.mapsUrl.trim(),
        ready: true,
      },
    });
    toast.success(setup ? "Business profile created" : "Business profile saved", {
      description: setup ? "Now you can post your first job." : undefined,
    });
  };

  return (
    <PageFrame
      eyebrow="SaaraKaam for business"
      title={setup ? "Create your business profile" : "Your business, connected."}
      description={
        setup
          ? "Tell local people who you are. You can change all of this later."
          : "Find the right local people to help your business grow."
      }
    >
      {!setup && !state.serverLive && (
        <DemoNotice live={null}>
          Applicants shown here are sample people for the demo. Your decisions are saved in this
          browser.
        </DemoNotice>
      )}
      {!setup && (
        <>
          <div className="business-banner">
            <span className="business-avatar big">{state.business.name.charAt(0)}</span>
            <div>
              <span className="eyebrow">Your business</span>
              <h2>{state.business.name}</h2>
              <p>
                {state.business.category} · {state.business.locality}, {state.business.city}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link to="/shops/$shopId" params={{ shopId: slugify(state.business.name) }}>
                  View shop page
                </Link>
              </Button>
              <Button variant="outline" onClick={() => setTab("Business profile")}>
                Edit business profile
              </Button>
            </div>
          </div>
          <div className="business-stats">
            <span>
              <small>Active openings</small>
              <strong>
                <CountUp value={openings.length} />
              </strong>
              <span className="stat-foot">Your listings</span>
            </span>
            <span>
              <small>Applicants</small>
              <strong>
                <CountUp value={totalApplicants} />
              </strong>
              <span className="stat-foot">{state.serverLive ? "Real people" : "Demo people"}</span>
            </span>
            <span>
              <small>Shortlisted</small>
              <strong>
                <CountUp value={shortlisted} />
              </strong>
              <span className="stat-foot">Your decisions</span>
            </span>
            <span>
              <small>Declined</small>
              <strong>
                <CountUp
                  value={
                    Object.values(state.applicantDecisions).filter((d) => d === "Declined").length
                  }
                />
              </strong>
              <span className="stat-foot">Your decisions</span>
            </span>
          </div>
          <div className="filter-tabs business-tabs" role="tablist" aria-label="Business sections">
            {TABS.map((item) => (
              <Button
                key={item}
                role="tab"
                aria-selected={tab === item}
                variant={tab === item ? "default" : "outline"}
                size="sm"
                onClick={() => setTab(item)}
              >
                {item}
              </Button>
            ))}
          </div>
        </>
      )}
      <section className="business-workspace">
        <div className="business-section-head">
          <div>
            <h2>{setup ? "About your business" : tab}</h2>
            <p>
              {setup
                ? "Name, where you are and how to reach HR."
                : tab === "Overview"
                  ? "See how your listings are doing."
                  : tab === "Business profile"
                    ? "How local people see your business."
                    : tab === "Plans & billing"
                      ? "Track your free post and paid job-post credits."
                      : apiEnabled
                        ? "See who applied and decide who to shortlist."
                        : "Review sample applicants and decide who to shortlist."}
            </p>
          </div>
          {!setup && (
            <Button asChild>
              <Link to="/post-job">
                <Plus size={15} /> Post a job
              </Link>
            </Button>
          )}
        </div>
        {tab === "Plans & billing" ? (
          <div className="grid gap-4">
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <h3 className="font-semibold">Plans for hiring</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Your first job post is free. Paid plans are one-time job-post credit packages, not
                recurring subscriptions. Credits are valid for 30 days. Each plan sets the
                application limit per job. Prices include GST.
              </p>
            </div>
            {state.serverLive && state.jobPostCredits && (
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">Your active job-post package</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {state.jobPostCredits.remaining} of {state.jobPostCredits.total} job-post credits remaining.
                      Valid until {new Date(state.jobPostCredits.expiresAt).toLocaleDateString("en-IN")}.
                    </p>
                  </div>
                  <span className="rounded-full bg-background px-3 py-1 text-sm font-medium">
                    {state.adminSettings.jobPlans.find((p) => p.id === state.jobPostCredits?.planId)?.name ?? "Paid package"}
                  </span>
                </div>
              </div>
            )}
            <div className="plan-grid is-four">
              <FreeJobCard
                smallest={state.adminSettings.jobPlans[0]!}
                status={
                  state.serverLive
                    ? state.freeFirstPostUsed
                      ? "Your free job post has been used."
                      : "Your free job post is ready to use."
                    : openings.length === 0
                      ? "Your free job post is ready to use."
                      : "Your free job post has been used."
                }
              />
              {state.adminSettings.jobPlans.map((p) => (
                <JobPlanCard
                  key={p.id}
                  plan={p}
                  action={
                    <Button
                      asChild
                      className="w-full"
                      variant={p.highlight ? "default" : "outline"}
                    >
                      <Link to="/post-job">
                        Choose when posting <ArrowRight size={14} />
                      </Link>
                    </Button>
                  }
                />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Businesses whose ID is checked by our team get a “Verified business” tag on every job.
            </p>
          </div>
        ) : tab === "Business profile" ? (
          <>
            {!setup && state.serverLive && (
              <section className="mb-4 rounded-xl border border-border bg-card p-4">
                <div className="flex items-start gap-3">
                  <BadgeCheck size={20} className="mt-0.5 text-primary" />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold">Business verification</h3>
                    {businessVerification?.status === "Approved" ? (
                      <p className="mt-1 text-sm text-emerald-700">
                        Your business is verified. Eligible job posts can go live after content
                        checks.
                      </p>
                    ) : businessVerification?.status === "Submitted" ? (
                      <p className="mt-1 text-sm text-muted-foreground">
                        Verification is under review. Your first job post remains free; it may stay
                        pending until the business is approved.
                      </p>
                    ) : (
                      <>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Submit your business proof for a manual review. Enter only the last 4
                          characters; do not upload or type the full document number here.
                        </p>
                        {businessVerification?.status === "Rejected" &&
                          businessVerification.note && (
                            <p className="mt-2 text-sm text-destructive">
                              Review note: {businessVerification.note}
                            </p>
                          )}
                        <form
                          className="mt-3 grid gap-2 sm:grid-cols-2"
                          onSubmit={submitBusinessVerification}
                        >
                          <label className="grid gap-1 text-sm">
                            Proof type
                            <select
                              className="full-select"
                              value={proofType}
                              onChange={(e) => setProofType(e.target.value as typeof proofType)}
                            >
                              <option>GSTIN</option>
                              <option>Shop licence</option>
                              <option>Udyam</option>
                              <option>Trade licence</option>
                              <option>Other</option>
                            </select>
                          </label>
                          <label className="grid gap-1 text-sm">
                            Last 4 characters
                            <Input
                              value={proofLast4}
                              maxLength={4}
                              onChange={(e) =>
                                setProofLast4(
                                  e.target.value.replace(/[^0-9A-Za-z]/g, "").slice(0, 4),
                                )
                              }
                              placeholder="XXXX"
                              autoComplete="off"
                            />
                          </label>
                          <label className="grid gap-1 text-sm sm:col-span-2">
                            Legal / registered name
                            <Input
                              value={legalName}
                              maxLength={100}
                              onChange={(e) => setLegalName(e.target.value)}
                            />
                          </label>
                          <Button
                            type="submit"
                            disabled={verificationBusy || proofLast4.length !== 4}
                            className="sm:col-span-2"
                          >
                            {verificationBusy ? "Submitting…" : "Submit for verification"}
                          </Button>
                        </form>
                      </>
                    )}
                  </div>
                </div>
              </section>
            )}
            <form className="business-form" onSubmit={saveProfile} noValidate>
              <label>
                <span>Business name</span>
                <Input
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  aria-invalid={Boolean(nameError)}
                />
                {nameError && (
                  <em className="form-error" role="alert">
                    {nameError}
                  </em>
                )}
              </label>
              <label>
                <span>Category</span>
                <select
                  className="full-select"
                  value={form.category}
                  onChange={(event) => setForm({ ...form, category: event.target.value })}
                >
                  {enabledCategoryNames(state).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>City</span>
                <input
                  className="full-select"
                  value={form.city}
                  placeholder="Enter any city in India"
                  onChange={(event) =>
                    setForm({
                      ...form,
                      city: event.target.value,
                      locality: areasOf(event.target.value)[0] ?? "",
                    })
                  }
                  list="sk-city-list"
                  autoComplete="address-level2"
                  required
                />
                {fieldErr["city"] && <em className="form-error" role="alert">{fieldErr["city"]}</em>}
              </label>
              <label>
                <span>Area</span>
                <input
                  className="full-select"
                  value={form.locality}
                  onChange={(event) => setForm({ ...form, locality: event.target.value })}
                  list="sk-area-list"
                  autoComplete="off"
                />
              </label>
              <label className="business-form-wide">
                <span>Shop address</span>
                <Input
                  value={form.address}
                  maxLength={200}
                  onChange={(event) => setForm({ ...form, address: event.target.value })}
                  placeholder="Shop no., street, landmark, pincode"
                />
                {fieldErr["address"] && (
                  <em className="form-error" role="alert">
                    {fieldErr["address"]}
                  </em>
                )}
              </label>
              <label className="business-form-wide">
                <span>Google Maps link</span>
                <Input
                  value={form.mapsUrl}
                  maxLength={300}
                  onChange={(event) => setForm({ ...form, mapsUrl: event.target.value })}
                  placeholder="https://maps.app.goo.gl/…"
                />
                {fieldErr["mapsUrl"] && (
                  <em className="form-error" role="alert">
                    {fieldErr["mapsUrl"]}
                  </em>
                )}
              </label>
              <label>
                <span>HR / contact person</span>
                <Input
                  value={form.hrName}
                  maxLength={60}
                  onChange={(event) => setForm({ ...form, hrName: event.target.value })}
                />
              </label>
              <label>
                <span>HR mobile number</span>
                <Input
                  inputMode="numeric"
                  value={form.hrPhone}
                  onChange={(event) =>
                    setForm({ ...form, hrPhone: digitsOnly(event.target.value) })
                  }
                />
                {fieldErr["hrPhone"] && (
                  <em className="form-error" role="alert">
                    {fieldErr["hrPhone"]}
                  </em>
                )}
              </label>
              <label>
                <span>Opening hours</span>
                <Input
                  value={form.hours}
                  maxLength={60}
                  onChange={(event) => setForm({ ...form, hours: event.target.value })}
                  placeholder="10 AM – 9 PM, Mon – Sat"
                />
              </label>
              <div className="business-form-wide">
                <span className="mb-1 block text-sm font-medium">Shop photos (up to 4)</span>
                <ProofPicker
                  value={form.photos}
                  onChange={(photos) => setForm({ ...form, photos })}
                  label="Add photo"
                />
              </div>
              <label className="business-form-wide">
                <span>About the business</span>
                <Textarea
                  rows={3}
                  value={form.about}
                  onChange={(event) => setForm({ ...form, about: event.target.value })}
                />
              </label>
              <div className="business-form-wide">
                <Button type="submit">{setup ? "Create profile" : "Save business profile"}</Button>
              </div>
            </form>
          </>
        ) : (
          <>
            <label className="search-field business-search">
              <Search size={16} />
              <Input
                aria-label="Search business listings"
                placeholder="Search your listings"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <div className="business-table" role="table" aria-label="Openings">
              <div className="business-table-head" role="row">
                <span>Opening</span>
                <span>Type</span>
                <span>Applicants</span>
                <span>Status</span>
                <span />
              </div>
              {rows.length === 0 && <p className="table-empty">No openings match “{query}”.</p>}
              {rows.map((job) => {
                const people = applicantsOf(job.id);
                const isOpen = open === job.id;
                return (
                  <div key={job.id} className="business-row-group">
                    <div className="business-table-row" role="row">
                      <span>
                        <strong>{job.title}</strong>
                        <small>{job.location}</small>
                      </span>
                      <span>{job.type}</span>
                      <span>{people.length} people</span>
                      <StatusChip status="Live" label="Active · demo" />
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`${isOpen ? "Hide" : "Review"} applicants for ${job.title}`}
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : job.id)}
                      >
                        {isOpen ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                      </Button>
                    </div>
                    {isOpen && (
                      <div className="applicant-list">
                        {people.map((p) => {
                          const decision = state.applicantDecisions[p.id];
                          return (
                            <div key={p.id} className="applicant-row">
                              <span className="conversation-avatar">{p.name.charAt(0)}</span>
                              <span>
                                <strong>{p.name}</strong>
                                <small>
                                  {p.headline} · {p.experience} · {p.skills.join(", ")}
                                </small>
                                {(p as { resumeFile?: string }).resumeFile && (
                                  <button
                                    type="button"
                                    className="block text-xs underline"
                                    onClick={() => void downloadResume(p.id)}
                                  >
                                    Download resume ({(p as { resumeFile?: string }).resumeFile})
                                  </button>
                                )}
                                {Boolean((p as { resume?: unknown }).resume) && (
                                  <details>
                                    <summary className="cursor-pointer text-xs underline">
                                      Resume
                                    </summary>
                                    <ResumeSummary
                                      r={
                                        (p as unknown as { resume: import("@/lib/resume").Resume })
                                          .resume
                                      }
                                    />
                                  </details>
                                )}
                              </span>
                              {decision && <StatusChip status={decision} />}
                              <span className="applicant-actions">
                                <Button
                                  size="sm"
                                  variant={decision === "Shortlisted" ? "default" : "outline"}
                                  onClick={() => {
                                    dispatch({
                                      type: "decideApplicant",
                                      key: p.id,
                                      decision: decision === "Shortlisted" ? null : "Shortlisted",
                                    });
                                    toast(
                                      decision === "Shortlisted"
                                        ? "Shortlist removed"
                                        : `${p.name} shortlisted`,
                                    );
                                  }}
                                >
                                  {decision === "Shortlisted" ? "Undo" : "Shortlist"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant={state.interviewInvites[p.id] ? "default" : "outline"}
                                  onClick={() => {
                                    if (
                                      !state.business.address ||
                                      !normalizeIndianMobile(state.business.hrPhone)
                                    ) {
                                      toast.error("Add your shop address and HR number first", {
                                        description: "Candidates need them to reach you.",
                                      });
                                      setTab("Business profile");
                                      return;
                                    }
                                    setIv({ date: "", time: "11:00", message: "" });
                                    setIvErr("");
                                    setInvite({ key: p.id, name: p.name, job: job.title });
                                  }}
                                >
                                  <CalendarClock size={13} />
                                  {state.interviewInvites[p.id]
                                    ? `Invited · ${state.interviewInvites[p.id]?.response}`
                                    : "Invite"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    dispatch({
                                      type: "decideApplicant",
                                      key: p.id,
                                      decision: decision === "Declined" ? null : "Declined",
                                    })
                                  }
                                >
                                  {decision === "Declined" ? "Undo" : "Decline"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Message ${p.name}`}
                                  onClick={() => {
                                    const id = openConversation(
                                      p.name,
                                      "Applicant",
                                      job.title,
                                      p.userId,
                                    );
                                    navigate({ to: "/messages", search: { c: id } });
                                  }}
                                >
                                  <MessageCircle size={14} />
                                </Button>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="results-footnote">
              No actual applicants, revenue or business activity are represented.
            </p>
          </>
        )}
      </section>
      <Dialog open={Boolean(invite)} onOpenChange={(o) => !o && setInvite(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite {invite?.name} for an interview</DialogTitle>
            <DialogDescription>
              {invite?.job}. They get your shop address, Maps link and HR number.
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!invite) return;
              if (!iv.date || iv.date < today) {
                setIvErr("Choose today or a future date.");
                return;
              }
              if (!/^\d{2}:\d{2}$/.test(iv.time)) {
                setIvErr("Choose a time.");
                return;
              }
              const b = state.business;
              const interview: Interview = {
                date: iv.date,
                time: iv.time,
                address: b.address,
                mapsUrl: b.mapsUrl,
                hrName: b.hrName,
                hrPhone: b.hrPhone,
                bring: ["Aadhaar card"],
                message: cleanText(iv.message, 200),
                response: "Pending",
              };
              dispatch({
                type: "inviteApplicant",
                key: invite.key,
                name: invite.name,
                interview,
                at: new Date().toISOString(),
              });
              toast.success(`Invite sent to ${invite.name}`);
              setInvite(null);
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm font-medium">
                Date
                <Input
                  type="date"
                  min={today}
                  value={iv.date}
                  onChange={(e) => setIv({ ...iv, date: e.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Time
                <Input
                  type="time"
                  value={iv.time}
                  onChange={(e) => setIv({ ...iv, time: e.target.value })}
                />
              </label>
            </div>
            <label className="grid gap-1 text-sm font-medium">
              Message <span className="font-normal text-muted-foreground">optional</span>
              <Textarea
                rows={2}
                maxLength={200}
                value={iv.message}
                onChange={(e) => setIv({ ...iv, message: e.target.value })}
                placeholder="Ask for Rahul at the counter"
              />
            </label>
            {ivErr && (
              <p className="form-error" role="alert">
                {ivErr}
              </p>
            )}
            <Button type="submit">Send invite</Button>
          </form>
        </DialogContent>
      </Dialog>
    </PageFrame>
  );
}

/** Fetches the applicant's resume file (only the employer and the applicant are allowed) and saves it. */
async function downloadResume(applicationId: string) {
  try {
    const r = await api<{ name: string; mime: string; data: string }>(
      `/applications/${applicationId}/resume`,
    );
    const bin = atob(r.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: r.mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = r.name;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not download the resume");
  }
}
