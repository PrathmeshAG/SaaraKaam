import { ResumeEditor, ResumeSummary, useResume, useResumeFile } from "./resume-card";
import { MAX_JOB_KM, jobDistanceKm } from "@/lib/geo";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  Filter,
  Heart,
  MapPin,
  MessageCircle,
  Search,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Art } from "@/components/art";
import { AnimatedCheck } from "@/components/motion";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { shopSlug } from "@/lib/shops";
import { apiEnabled } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import {
  AVAILABILITY_OPTIONS,
  type JobType,
  monthlyPay,
  matchesQuery,
  normalizeIndianMobile,
} from "@/lib/sabkaam";
import { InterviewCard, JobWhere } from "@/components/jobs/job-extras";
import { cleanText, digitsOnly, expectedPayProblem } from "@/lib/contact";
import { ComingSoonPage, ConfirmDialog, EmptyState, JobCard, ReportButton, StatusChip } from "./shared";

const TYPES: ("All work" | JobType)[] = ["All work", "Full-time", "Part-time", "Temporary"];
const SORTS = ["Closest to you", "Newest first", "Highest pay"] as const;

export function JobsPage({
  initialQuery = "",
  initialType = "All work",
  initialCategory = "",
}: {
  initialQuery?: string;
  initialType?: string;
  initialCategory?: string;
}) {
  const { state, jobs, businessFlowAccess } = useDemoState();
  const [query, setQuery] = useState(initialQuery);
  const [type, setType] = useState<string>(
    TYPES.includes(initialType as JobType) ? initialType : "All work",
  );
  const [category, setCategory] = useState(initialCategory);
  const [chosenLocation, setLocation] = useState<string | null>(null);
  // The sample board is in Bengaluru; with real data show everything until the person picks a place.
  const location = chosenLocation ?? (apiEnabled ? "Everywhere" : "Bengaluru");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("Closest to you");
  const [savedOnly, setSavedOnly] = useState(false);
  const [hideApplied, setHideApplied] = useState(false);
  const appliedIds = state.applications.filter((a) => a.status !== "Withdrawn").map((a) => a.jobId);

  const matches = useMemo(() => {
    const list = jobs.filter((job) => {
      const text =
        `${job.title} ${job.employer} ${job.location} ${job.skills.join(" ")} ${job.category}`.toLowerCase();
      return (
        matchesQuery(text, query) &&
        (type === "All work" || job.type === type) &&
        (!category || job.category === category) &&
        (location === "Everywhere" ||
          job.location.toLowerCase().includes(location.toLowerCase())) &&
        (!savedOnly || state.savedJobs.includes(job.id)) &&
        (!hideApplied || !appliedIds.includes(job.id))
      );
    });
    const near = (loc: string) =>
      loc.toLowerCase().includes(state.profile.locality.toLowerCase()) ? 0 : 1;
    // Active paid promotions stay above standard listings; the chosen sort still orders each tier.
    const promoted = (job: (typeof list)[number]) => job.promotionTier ?? 0;
    if (sort === "Highest pay")
      return [...list].sort((a, b) => promoted(b) - promoted(a) || monthlyPay(b.salary) - monthlyPay(a.salary));
    if (sort === "Closest to you")
      return [...list].sort((a, b) => promoted(b) - promoted(a) || near(a.location) - near(b.location));
    return [...list].sort((a, b) => promoted(b) - promoted(a));
  }, [
    jobs,
    query,
    type,
    category,
    location,
    sort,
    savedOnly,
    hideApplied,
    state.savedJobs,
    state.profile.locality,
    appliedIds.join(","),
  ]);

  const activeFilters = (savedOnly ? 1 : 0) + (hideApplied ? 1 : 0) + (category ? 1 : 0);
  const reset = () => {
    setQuery("");
    setType("All work");
    setCategory("");
    setLocation("Everywhere");
    setSavedOnly(false);
    setHideApplied(false);
  };

  if (!businessFlowAccess) {
    return (
      <ComingSoonPage
        title="Find work is coming soon"
        description="Job listings and applications are currently available only to approved SaaraKaam accounts."
      />
    );
  }

  return (
    <PageFrame
      eyebrow="Opportunities around you"
      title="Find work"
      description="Real opportunities, close to home."
    >
      <DemoNotice live={null}>
        This preview uses sample opportunities. In the live app, approved business listings appear here.
      </DemoNotice>
      <section className="mb-4 flex flex-col gap-3 rounded-2xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="max-w-xl">
          <span className="text-xs font-semibold uppercase tracking-wide text-primary">Your next step</span>
          <h2 className="mt-1 text-lg font-semibold">Find a role that fits your skills.</h2>
          <p className="mt-1 text-sm text-muted-foreground">Check the pay, shift and location before applying. Keep your resume ready.</p>
        </div>
        <Button asChild variant="outline" className="shrink-0"><Link to="/activity">Track my applications <ArrowRight size={14} /></Link></Button>
      </section>
      <div className="search-controls">
        <label className="search-field">
          <Search size={18} />
          <Input
            aria-label="Search jobs, skills, or businesses"
            placeholder="Job title, skill, or business"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="select-control">
          <MapPin size={16} />
          <select
            aria-label="Filter by location"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
          >
            <option>Bengaluru</option>
            <option>Hyderabad</option>
            <option>Pune</option>
            <option>Everywhere</option>
          </select>
          <ChevronDown size={15} />
        </label>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className="filter-toggle">
              <Filter size={15} /> Filters
              {activeFilters > 0 && <span className="filter-count">{activeFilters}</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="filter-popover">
            <p className="popover-title">Narrow it down</p>
            <label className="check-row">
              <input
                type="checkbox"
                checked={savedOnly}
                onChange={(event) => setSavedOnly(event.target.checked)}
              />{" "}
              Saved jobs only
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={hideApplied}
                onChange={(event) => setHideApplied(event.target.checked)}
              />{" "}
              Hide jobs I’ve applied to
            </label>
            {category && (
              <button type="button" className="check-row clear-row" onClick={() => setCategory("")}>
                Category: {category} · clear
              </button>
            )}
          </PopoverContent>
        </Popover>
      </div>
      <div className="filter-tabs" role="group" aria-label="Job type">
        {TYPES.map((option) => (
          <Button
            key={option}
            variant={type === option ? "default" : "outline"}
            size="sm"
            aria-pressed={type === option}
            onClick={() => setType(option)}
          >
            {option}
          </Button>
        ))}
      </div>
      <div className="results-bar">
        <div>
          <strong>
            {matches.length} {matches.length === 1 ? "opportunity" : "opportunities"}
          </strong>
          <span> · refreshed today</span>
        </div>
        <label className="sort-button">
          <ArrowDown size={14} />
          <span className="sr-only">Sort by</span>
          <select
            aria-label="Sort jobs"
            value={sort}
            onChange={(event) => setSort(event.target.value as (typeof SORTS)[number])}
          >
            {SORTS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      </div>
      {matches.length ? (
        <div className="results-list">
          {matches.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      ) : (
        <EmptyState
          title="No exact match found."
          text="Try a different search, location or type of work."
          action={<Button onClick={reset}>See all opportunities</Button>}
        />
      )}
      {!apiEnabled && (
        <div className="results-footnote">Showing example listings for the SaaraKaam prototype.</div>
      )}
    </PageFrame>
  );
}

const APPLY_KEY = "sk-apply-defaults";
type ApplyDefaults = { phone: string; availability: string; expectedPay: string };
function readApplyDefaults(): ApplyDefaults {
  const empty = { phone: "", availability: "", expectedPay: "" };
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(APPLY_KEY);
    if (!raw) return empty;
    const v = JSON.parse(raw) as Partial<ApplyDefaults>;
    return {
      phone: typeof v.phone === "string" ? v.phone.replace(/\D/g, "").slice(0, 10) : "",
      availability: typeof v.availability === "string" ? v.availability : "",
      expectedPay: typeof v.expectedPay === "string" ? v.expectedPay.slice(0, 40) : "",
    };
  } catch {
    return empty;
  }
}
function writeApplyDefaults(v: ApplyDefaults) {
  try {
    window.localStorage.setItem(APPLY_KEY, JSON.stringify(v));
  } catch {
    /* storage can be blocked; nothing is lost except the shortcut */
  }
}

export function JobDetailPage({ jobId }: { jobId: string }) {
  const { state, dispatch, getJob, applyToJob, openConversation, blocked, busyFor, businessFlowAccess } =
    useDemoState();
  const navigate = useNavigate();
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  // Remember what the person typed last time, so applying to the next job is one tap.
  const saved0 = readApplyDefaults();
  const [phone, setPhone] = useState(state.profile.phone || saved0.phone);
  const [availability, setAvailability] = useState<string>(
    (AVAILABILITY_OPTIONS as readonly string[]).includes(saved0.availability)
      ? saved0.availability
      : (AVAILABILITY_OPTIONS[0] as string),
  );
  const [expectedPay, setExpectedPay] = useState(saved0.expectedPay);
  const [fieldError, setFieldError] = useState("");
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const { file: resumeFile } = useResumeFile();
  if (!businessFlowAccess) {
    return (
      <ComingSoonPage
        title="Job details are coming soon"
        description="Job listings and applications are currently available only to approved SaaraKaam accounts."
      />
    );
  }
  const job = getJob(jobId);
  const km = job ? jobDistanceKm(state.profile.city, job.location) : null;
  const tooFar = km !== null && km > MAX_JOB_KM;
  if (!job)
    return (
      <PageFrame title="Opportunity not found">
        <EmptyState
          title="We couldn’t find that opportunity."
          text="It may no longer be available."
          action={
            <Button asChild>
              <Link to="/jobs">Back to jobs</Link>
            </Button>
          }
        />
      </PageFrame>
    );

  const application = state.applications.find(
    (a) => a.jobId === job.id && a.status !== "Withdrawn",
  );
  const record = state.listings.find((l) => l.id === job.id);
  const unavailable = record && record.status !== "Live";
  const saved = state.savedJobs.includes(job.id);
  const canWithdraw =
    application && !["Not selected", "Interview scheduled"].includes(application.status);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (note.length > 300) {
      setNoteError("Keep your note under 300 characters.");
      return;
    }
    setNoteError("");
    if (!resumeFile) {
      setFieldError("Upload your resume (PDF or Word) first. It is needed to apply.");
      return;
    }
    if (tooFar) {
      setFieldError(`This job is ${km} km away. You can apply within ${MAX_JOB_KM} km.`);
      return;
    }
    const clean = normalizeIndianMobile(phone);
    if (!clean) {
      setFieldError("Enter your 10-digit mobile number so the shop can reach you.");
      return;
    }
    const payProblem = expectedPayProblem(expectedPay);
    if (payProblem) {
      setFieldError(payProblem);
      return;
    }
    setFieldError("");
    writeApplyDefaults({ phone: clean, availability, expectedPay: cleanText(expectedPay, 40) });
    if (!state.profile.phone) dispatch({ type: "updateProfile", patch: { phone: clean } });
    applyToJob(job, cleanText(note, 300), {
      phone: clean,
      availability,
      expectedPay: cleanText(expectedPay, 40),
    });
  };
  const message = () => {
    const id = openConversation(
      job.employer,
      "Employer",
      job.title,
      state.listings.find((l) => l.id === job.id)?.ownerId,
      "job",
    );
    navigate({ to: "/messages", search: { c: id } });
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied");
    } catch {
      toast("Copy the address from your browser bar");
    }
  };

  return (
    <PageFrame
      eyebrow="Work opportunity"
      title={job.title}
      description={`${job.employer} · ${job.location}`}
      action={
        <Button asChild variant="outline">
          <Link to="/jobs">
            <ArrowLeft size={15} /> All jobs
          </Link>
        </Button>
      }
    >
      <DemoNotice live={null}>Applications are saved in this browser as demo data only.</DemoNotice>
      {unavailable && (
        <div className="inline-alert" role="status">
          This listing is {record.status.toLowerCase()} and not shown in Find work.
          {record.reason && ` ${record.reason}`}
        </div>
      )}
      <div className="detail-grid">
        <div className="detail-main">
          <section className="detail-intro">
            <span className={`item-art large-art ${job.tone}`}>
              <Art name={job.art} />
            </span>
            <div>
              <span className="detail-kicker">
                {job.type} <span className="inline-dot">·</span> {job.posted}
              </span>
              <h2>{job.title}</h2>
              <p>
                {job.employer}{" "}
                {job.ownerListing ? (
                  <span className="verified-mark">your post</span>
                ) : (
                  <span className="verified-mark">
                    <BadgeCheck size={14} /> illustrative profile
                  </span>
                )}
              </p>
            </div>
          </section>
          <section className="detail-section">
            <h3>About the work</h3>
            <p>{job.description}</p>
            <div className="detail-facts">
              <span>
                <Clock3 size={16} />
                <strong>{job.extras?.shift ?? "Flexible hours"}</strong>
                <small>{job.extras ? "Working hours" : "Discuss with employer"}</small>
              </span>
              <span>
                <MapPin size={16} />
                <strong>{job.location.split(",")[0]}</strong>
                <small>Local opportunity</small>
              </span>
              <span>
                <Wallet size={16} />
                <strong>{job.salary}</strong>
                <small>Estimated pay</small>
              </span>
            </div>
          </section>
          {application?.interview && <InterviewCard application={application} job={job} />}
          <JobWhere
            job={job}
            unlocked={Boolean(application?.interview) || Boolean(job.ownerListing)}
          />
          <section className="detail-section">
            <h3>Skills that help</h3>
            <div className="skill-row">
              {job.skills.length ? (
                job.skills.map((skill) => (
                  <span key={skill} className="skill-chip">
                    {skill}
                  </span>
                ))
              ) : (
                <span className="muted-text">No specific skills listed.</span>
              )}
            </div>
          </section>
          <section className="detail-section employer-profile">
            <div className="business-avatar">{job.employer.slice(0, 1)}</div>
            <div>
              <h3>{job.employer}</h3>
              <p>
                Local business{" "}
                <span className="verified-mark">
                  <BadgeCheck size={13} /> illustrative only
                </span>
              </p>
              <Link
                to="/shops/$shopId"
                params={{ shopId: shopSlug(job.employer) }}
                className="text-link"
              >
                See shop photos, timing and reviews <ArrowRight size={14} />
              </Link>
            </div>
          </section>
          <div className="detail-tools">
            <Button variant="outline" size="sm" onClick={message} disabled={job.ownerListing}>
              <MessageCircle size={14} /> Message employer
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-pressed={saved}
              onClick={() => {
                dispatch({ type: "toggleSaved", id: job.id });
                toast(saved ? "Removed from saved jobs" : "Saved to your activity");
              }}
            >
              <Heart size={14} fill={saved ? "currentColor" : "none"} /> {saved ? "Saved" : "Save"}
            </Button>
            <Button variant="outline" size="sm" onClick={copyLink}>
              <Copy size={14} /> Copy link
            </Button>
            {!job.ownerListing && (
              <ReportButton targetType="Listing" targetId={job.id} targetName={job.title} />
            )}
          </div>
        </div>
        <aside className="apply-panel">
          <span className="panel-kicker">Pay & details</span>
          <div className="salary-large">{job.salary}</div>
          <p>Pay as listed. The shop confirms the final offer at the interview.</p>
          <div className="apply-panel-line" />
          <div className="apply-mini-detail">
            <MapPin size={15} />
            <span>{job.location}</span>
          </div>
          <div className="apply-mini-detail">
            <CalendarDays size={15} />
            <span>Posted {job.posted}</span>
          </div>
          {job.ownerListing ? (
            <div className="application-note">
              <strong>This is your post.</strong>
              <p>You can’t apply to your own work. Manage it from Activity.</p>
              <Button asChild variant="outline">
                <Link to="/activity">
                  Open activity <ArrowRight size={14} />
                </Link>
              </Button>
            </div>
          ) : application ? (
            <div className="application-success">
              <AnimatedCheck size={44} />
              <strong>Application sent</strong>
              <StatusChip status={application.status} />
              <p>Track every step on your Activity page.</p>
              <Button asChild variant="outline">
                <Link to="/activity">
                  View activity <ArrowRight size={14} />
                </Link>
              </Button>
              {canWithdraw && (
                <button
                  type="button"
                  className="subtle-button"
                  onClick={() => setConfirmWithdraw(true)}
                >
                  Withdraw application
                </button>
              )}
            </div>
          ) : (
            <form className="apply-form" onSubmit={submit} noValidate>
              <ApplyResume />
              <label htmlFor="apply-phone">Your mobile number</label>
              <Input
                id="apply-phone"
                inputMode="numeric"
                autoComplete="tel-national"
                value={phone}
                onChange={(e) => setPhone(digitsOnly(e.target.value))}
                aria-invalid={Boolean(fieldError)}
              />
              {fieldError && (
                <p className="form-error" role="alert">
                  {fieldError}
                </p>
              )}
              <label htmlFor="apply-avail">When can you start?</label>
              <select
                id="apply-avail"
                className="full-select"
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
              >
                {AVAILABILITY_OPTIONS.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
              <label htmlFor="apply-pay">
                Expected pay <span>optional</span>
              </label>
              <Input
                id="apply-pay"
                value={expectedPay}
                maxLength={30}
                onChange={(e) => setExpectedPay(e.target.value)}
                placeholder="e.g. ₹12,000 / month"
              />
              <label htmlFor="application-note">
                A note to the employer <span>optional</span>
              </label>
              <Textarea
                id="application-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Tell them a little about yourself…"
                rows={3}
                aria-invalid={Boolean(noteError)}
              />
              <div className="char-count" aria-live="polite">
                {note.length}/300
              </div>
              {noteError && (
                <p className="form-error" role="alert">
                  {noteError}
                </p>
              )}
              <Button
                type="submit"
                className="w-full"
                disabled={Boolean(unavailable) || blocked || !resumeFile || tooFar}
                loading={busyFor(job.id)}
              >
                Apply for this work <ArrowRight size={15} />
              </Button>
              <small>
                {blocked
                  ? "Applying is paused while your demo account is suspended."
                  : "Your profile and note are part of this local demo only."}
              </small>
            </form>
          )}
        </aside>
      </div>
      <ConfirmDialog
        open={confirmWithdraw}
        onOpenChange={setConfirmWithdraw}
        title="Withdraw this application?"
        description={`${job.employer} will no longer see your application. You can apply again later.`}
        confirmLabel="Withdraw"
        destructive
        onConfirm={() => {
          if (application) {
            dispatch({ type: "withdrawApplication", id: application.id });
            toast("Application withdrawn");
          }
        }}
      />
    </PageFrame>
  );
}

function ApplyResume() {
  const { file, upload } = useResumeFile();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { resume } = useResume();
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3 rounded-lg border border-border p-3">
      <strong className="text-sm">
        Your resume <span className="text-red-600">(required)</span>
      </strong>
      {file ? (
        <p className="mt-1 text-sm">
          {file.name} · {Math.max(1, Math.round(file.size / 1000))} KB
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          Upload a PDF or Word file, up to 500 KB. You cannot apply without it.
        </p>
      )}
      <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
        {busy ? "Uploading…" : file ? "Replace file" : "Choose PDF / Word file"}
        <input
          type="file"
          className="sr-only"
          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          disabled={busy}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            setError("");
            try {
              await upload(f);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not upload.");
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <details open={open || undefined} className="mt-2">
        <summary className="cursor-pointer text-xs text-muted-foreground">
          {resume ? "Edit the short profile that goes with it" : "Add a short profile (optional)"}
        </summary>
        <div className="mt-2">
          {resume && <ResumeSummary r={resume} />}
          <ResumeEditor compact onSaved={() => setOpen(false)} />
        </div>
      </details>
    </div>
  );
}
