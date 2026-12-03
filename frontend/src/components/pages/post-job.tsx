import { FreeJobCard, JobPlanCard } from "@/components/plan-cards";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Lock, MapPin, Sparkles } from "lucide-react";
import { useState } from "react";
import { api, apiEnabled } from "@/lib/api";
import { YOU_ID } from "@/lib/admin-data";
import { uid } from "@/lib/store";
import { toast } from "sonner";
import { PurchaseCheckout } from "@/components/checkout/purchase-checkout";
import { PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TimeRangeField, rangeProblem } from "@/components/time-range-field";
import { cleanText, containsPhoneNumber, digitsOnly } from "@/lib/contact";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { CITY_NAMES, areasOf, isSafeMapsUrl, mapsSearchUrl } from "@/lib/geo";
import { planQuote, withGst } from "@/lib/payments";
import { type JobType, formatINR, monthlyPay, normalizeIndianMobile } from "@/lib/sabkaam";
import { keywordHit } from "@/lib/store";
import { EmptyState } from "./shared";

const STEPS = ["The job", "Where & who", "Plan & pay"] as const;
const UNITS = ["month", "day", "hour", "shift"] as const;
const PERKS = [
  "Free meal",
  "Incentive",
  "Weekly payout",
  "Festival bonus",
  "Uniform",
  "Training",
  "PF / insurance",
  "Flexible days",
];
const BRING = [
  "Aadhaar card",
  "Passport-size photo",
  "Resume",
  "Driving licence",
  "Previous work proof",
  "Education certificate",
];
const JOB_CATEGORIES = [
  "Retail jobs",
  "Food & restaurants",
  "Delivery",
  "Events",
  "Education",
  "Professional services",
  "Home services",
  "Photography",
];
const MIN_MONTHLY = 8000;

/** Posting a job needs a business profile first: the shop page and address come from it. */
export function PostJobPage() {
  const { state, businessFlowAccess } = useDemoState();
  if (!businessFlowAccess) return (
    <PageFrame eyebrow="Business features paused" title="Job posting is temporarily unavailable" description="Existing job listings remain visible and applications continue normally. New business job posting is currently restricted.">
      <p className="text-sm text-muted-foreground">Existing employers can continue responding to applicants on eligible pre-deployment listings from Business space.</p>
    </PageFrame>
  );
  if (state.business.ready) return <PostJobForm />;
  return (
    <PageFrame
      eyebrow="Post a job"
      title="Create your business profile first"
      description="Candidates want to know who is hiring and where to go."
    >
      <EmptyState
        image="shop-owner-tablet"
        title="Your business profile is missing."
        text="It takes two minutes. After that you can post your first job."
        action={
          <Button asChild size="lg">
            <Link to="/business">
              Create your business profile <ArrowRight size={16} />
            </Link>
          </Button>
        }
      />
    </PageFrame>
  );
}

function PostJobForm() {
  const { state, publishJob, blocked } = useDemoState();
  const [step, setStep] = useState(0);
  const [pay, setPay] = useState(false);
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState<{ id: string; status: string; title: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const biz = state.business;
  const [f, setF] = useState({
    title: "",
    category: biz.category && JOB_CATEGORIES.includes(biz.category) ? biz.category : "Retail jobs",
    jobType: "Full-time" as JobType,
    vacancies: "1",
    payMin: "",
    payMax: "",
    unit: "month" as (typeof UNITS)[number],
    shift: "",
    experience: "Fresher can apply",
    skills: "",
    perks: [] as string[],
    description: "",
    city: biz.city,
    area: biz.locality,
    address: biz.address,
    mapsUrl: biz.mapsUrl,
    hrName: biz.hrName,
    hrPhone: biz.hrPhone,
    interviewDays: "Mon – Sat",
    interviewTime: "11 AM – 5 PM",
    bring: ["Aadhaar card"] as string[],
    planId: "growth",
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  // The business already saved its place and HR contact. For a repeat job, copy the last one's details too.
  const lastJob = [...state.listings]
    .reverse()
    .find((l) => l.source === "user" && l.kind === "Job" && l.job);
  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  const includedCredits =
    state.serverLive && state.jobPostCredits?.remaining && state.jobPostCredits.expiresAt > nowIso()
      ? state.jobPostCredits
      : null;
  const plans = state.adminSettings.jobPlans;
  const plan = plans.find((p) => p.id === (includedCredits?.planId ?? f.planId)) ?? plans[0];
  // The first post is free for each business. Only THIS business's own posts count: other businesses' live jobs are in the same
  // list, and counting them hid the free post from everyone as soon as anyone else had posted.
  const firstListing =
    !state.freeFirstPostUsed &&
    !state.listings.some((l) => l.ownerId === YOU_ID && l.kind === "Job" && l.job);
  const quote = !includedCredits && !firstListing && plan ? planQuote(plan, false, 0) : null;

  const salary = (() => {
    const min = Number(f.payMin);
    const max = Number(f.payMax);
    if (!min) return "";
    const unit = f.unit === "month" ? "mo" : f.unit;
    return max && max > min
      ? `₹${min.toLocaleString("en-IN")}–₹${max.toLocaleString("en-IN")} / ${unit}`
      : `₹${min.toLocaleString("en-IN")} / ${unit}`;
  })();

  if (!state.signedIn)
    return (
      <PageFrame
        eyebrow="For businesses"
        title="Post a job"
        description="Reach local people looking for work today."
      >
        <EmptyState
          image="shop-front-hiring"
          title="Sign in with your mobile number first."
          text="We use it to keep your listing and applicants together."
          action={
            <Button asChild>
              <Link to="/welcome" search={{ next: "/post-job" }}>
                Sign in <ArrowRight size={15} />
              </Link>
            </Button>
          }
        />
      </PageFrame>
    );

  const validate = (i: number) => {
    const e: Record<string, string> = {};
    if (i === 0) {
      if (f.title.trim().length < 4) e["title"] = "Enter the job title, like “Counter staff”.";
      if (!(Number(f.vacancies) >= 1 && Number(f.vacancies) <= 99))
        e["vacancies"] = "Vacancies must be 1 to 99.";
      const min = Number(f.payMin);
      const max = Number(f.payMax);
      if (!min) e["pay"] = "Enter the pay. Jobs with clear pay get more applicants.";
      else if (max && max < min) e["pay"] = "Highest pay must be more than the lowest.";
      else if (f.unit === "month" && min < MIN_MONTHLY)
        e["pay"] = `Monthly pay below ${formatINR(MIN_MONTHLY)} is not allowed on SaaraKaam.`;
      const shiftProblem = rangeProblem(f.shift, true);
      if (shiftProblem) e["shift"] = `Working hours: ${shiftProblem.toLowerCase()}`;
      if (f.description.trim().length < 30)
        e["description"] = "Describe the work in 30+ characters.";
      else if (containsPhoneNumber(f.description))
        e["description"] = "Do not write phone numbers here. Add the HR number in the next step.";
      else {
        const hit = keywordHit(`${f.title} ${f.description}`, state.adminSettings.autoFlagKeywords);
        if (hit)
          e["description"] =
            `“${hit}” is not allowed. Asking candidates for money gets a listing removed.`;
      }
    }
    if (i === 1) {
      if (f.address.trim().length < 10)
        e["address"] = "Enter the full shop address so candidates can find you.";
      if (f.mapsUrl.trim() && !isSafeMapsUrl(f.mapsUrl))
        e["mapsUrl"] = "Paste a Google Maps link (maps.app.goo.gl or google.com/maps).";
      if (f.hrName.trim().length < 2) e["hrName"] = "Enter who candidates should ask for.";
      if (!normalizeIndianMobile(f.hrPhone)) e["hrPhone"] = "Enter a valid 10-digit mobile number.";
      const interviewProblem = rangeProblem(f.interviewTime, false);
      if (interviewProblem) e["interviewTime"] = interviewProblem;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };
  const next = () => validate(step) && setStep(step + 1);

  /**
   * Ask the server to check the whole listing BEFORE the payment opens. Once money has moved, a listing the server then
   * refuses (a field too long, a phone number in the text) leaves the person paid with nothing posted.
   */
  const checkThenPay = async () => {
    if (!apiEnabled || !plan) {
      setPay(true);
      return;
    }
    setChecking(true);
    try {
      await api("/listings/job", {
        body: {
          id: uid("job"),
          title: cleanText(f.title, 80),
          category: f.category,
          description: cleanText(f.description, 1000),
          skills: f.skills.split(",").map((s) => cleanText(s, 30)).filter(Boolean).slice(0, 8),
          city: f.city,
          area: f.area,
          planId: plan.id,
          method: "UPI",
          dryRun: true,
          job: {
            address: cleanText(f.address, 200),
            mapsUrl: f.mapsUrl.trim(),
            hrName: cleanText(f.hrName, 60),
            hrPhone: normalizeIndianMobile(f.hrPhone) ?? "",
            shift: cleanText(f.shift, 80),
            vacancies: Number(f.vacancies),
            perks: f.perks,
            experience: f.experience,
            interviewDays: f.interviewDays,
            interviewTime: f.interviewTime,
            bring: f.bring,
            jobType: f.jobType,
            salary,
          },
        },
      });
      setPay(true);
    } catch (e) {
      toast.error("Fix this before paying", { description: e instanceof Error ? e.message : "The job post could not be checked." });
    } finally {
      setChecking(false);
    }
  };

  const finish = (payment: Parameters<typeof publishJob>[0]["payment"]) => {
    if (!plan) return;
    const res = publishJob({
      title: cleanText(f.title, 80),
      category: f.category,
      description: cleanText(f.description, 1000),
      skills: f.skills
        .split(",")
        .map((s) => cleanText(s, 30))
        .filter(Boolean)
        .slice(0, 8),
      city: f.city,
      area: f.area,
      payment,
      job: {
        address: cleanText(f.address, 200),
        mapsUrl: f.mapsUrl.trim(),
        hrName: cleanText(f.hrName, 60),
        hrPhone: normalizeIndianMobile(f.hrPhone) ?? "",
        shift: cleanText(f.shift, 80),
        vacancies: Number(f.vacancies),
        perks: f.perks,
        experience: f.experience,
        interviewDays: f.interviewDays,
        interviewTime: f.interviewTime,
        bring: f.bring,
        jobType: f.jobType,
        salary,
        planId: plan.id,
        expiresAt: "",
        paymentId: payment?.paymentId ?? "",
      },
    });
    if (res.outcome === "ok") setDone({ id: res.id, status: "submitted", title: f.title });
  };

  if (done)
    return (
      <PageFrame eyebrow="For businesses" title="Your job is submitted." description="">
        <div className="payment-result">
          <Check size={48} className="text-emerald-600" />
          <h2>{done.title}</h2>
          <p>
            {state.serverLive
              ? "Your post is submitted. If business verification or content review is pending, it will stay under review until the team approves it. We will notify you here."
              : state.adminSettings.requireListingReview
                ? "The team checks every job before it goes live. You will get a message here."
                : "It is live now."}
          </p>
          <div className="published-actions">
            <Button asChild>
              <Link to="/business">
                Open applicants <ArrowRight size={15} />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/payments">See receipt</Link>
            </Button>
          </div>
        </div>
      </PageFrame>
    );

  const err = (k: string) =>
    errors[k] ? (
      <p className="form-error" role="alert">
        {errors[k]}
      </p>
    ) : null;
  const monthly = salary ? monthlyPay(salary) : 0;

  return (
    <PageFrame
      eyebrow="For businesses"
      title="Post a job"
      description="Shops, restaurants, delivery and event teams. Candidates see your pay and shift before applying. Your address and HR contact are shared only after you invite someone to interview."
      action={
        <Button asChild variant="outline">
          <Link to="/business">
            <ArrowLeft size={15} /> Business
          </Link>
        </Button>
      }
    >
      <ol className="mb-5 grid grid-cols-3 gap-1.5" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? "step" : undefined}
            className={`rounded-lg border px-2 py-2 text-center text-xs font-medium ${i === step ? "border-primary bg-primary text-primary-foreground" : i < step ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-border text-muted-foreground"}`}
          >
            {i < step ? <Check size={12} className="mr-1 inline" /> : `${i + 1}. `}
            {s}
          </li>
        ))}
      </ol>
      <form
        className="grid max-w-3xl gap-4 rounded-xl border border-border bg-card p-5"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (step < 2) next();
        }}
      >
        {step === 0 && (
          <>
            {lastJob && !f.title && (
              <button
                type="button"
                className="rounded-lg border border-dashed border-primary/40 bg-primary/5 px-3 py-2 text-left text-sm font-medium text-primary"
                onClick={() =>
                  set({
                    title: lastJob.title,
                    category: JOB_CATEGORIES.includes(lastJob.category)
                      ? lastJob.category
                      : f.category,
                    ...(lastJob.job ? { jobType: lastJob.job.jobType } : {}),
                    skills: (lastJob.skills ?? []).join(", "),
                    description: lastJob.description ?? "",
                  })
                }
              >
                Post like my last job ({lastJob.title}) →
              </button>
            )}
            <label className="grid gap-1 text-sm font-medium">
              Job title
              <Input
                value={f.title}
                maxLength={80}
                onChange={(e) => set({ title: e.target.value })}
                placeholder="e.g. Pizza outlet crew"
                aria-invalid={Boolean(errors["title"])}
              />
              {err("title")}
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1 text-sm font-medium">
                Category
                <select
                  className="full-select"
                  value={f.category}
                  onChange={(e) => set({ category: e.target.value })}
                >
                  {JOB_CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Type
                <select
                  className="full-select"
                  value={f.jobType}
                  onChange={(e) => set({ jobType: e.target.value as JobType })}
                >
                  <option>Full-time</option>
                  <option>Part-time</option>
                  <option>Temporary</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Vacancies
                <Input
                  inputMode="numeric"
                  value={f.vacancies}
                  onChange={(e) => set({ vacancies: digitsOnly(e.target.value, 2) })}
                  aria-invalid={Boolean(errors["vacancies"])}
                />
                {err("vacancies")}
              </label>
            </div>
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Pay</legend>
              <div className="grid grid-cols-[1fr_1fr_120px] gap-2">
                <Input
                  inputMode="numeric"
                  aria-label="Lowest pay"
                  placeholder="Lowest ₹"
                  value={f.payMin}
                  onChange={(e) => set({ payMin: digitsOnly(e.target.value, 6) })}
                  aria-invalid={Boolean(errors["pay"])}
                />
                <Input
                  inputMode="numeric"
                  aria-label="Highest pay"
                  placeholder="Highest ₹ (optional)"
                  value={f.payMax}
                  onChange={(e) => set({ payMax: digitsOnly(e.target.value, 6) })}
                />
                <select
                  className="full-select"
                  aria-label="Pay period"
                  value={f.unit}
                  onChange={(e) => set({ unit: e.target.value as (typeof UNITS)[number] })}
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      per {u}
                    </option>
                  ))}
                </select>
              </div>
              {salary && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Shown as {salary}
                  {f.unit !== "month" && monthly ? ` (about ${formatINR(monthly)} a month)` : ""}
                </p>
              )}
              {err("pay")}
            </fieldset>
            <TimeRangeField
              label="Working hours"
              value={f.shift}
              onChange={(shift) => set({ shift })}
              error={errors["shift"]}
              hint="A night shift (like 10 PM to 6 AM) is fine."
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                Experience needed
                <select
                  className="full-select"
                  value={f.experience}
                  onChange={(e) => set({ experience: e.target.value })}
                >
                  {[
                    "Fresher can apply",
                    "6 months experience",
                    "1+ year experience",
                    "2+ years experience",
                  ].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Skills <span className="font-normal text-muted-foreground">comma separated</span>
                <Input
                  value={f.skills}
                  maxLength={120}
                  onChange={(e) => set({ skills: e.target.value })}
                  placeholder="Billing, Customer service"
                />
              </label>
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Benefits</legend>
              <div className="flex flex-wrap gap-1.5">
                {PERKS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={f.perks.includes(p)}
                    onClick={() => set({ perks: toggle(f.perks, p) })}
                    className={`rounded-full border px-3 py-1 text-xs ${f.perks.includes(p) ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1 text-sm font-medium">
              About the work
              <Textarea
                rows={4}
                maxLength={1000}
                value={f.description}
                onChange={(e) => set({ description: e.target.value })}
                aria-invalid={Boolean(errors["description"])}
              />
              {err("description")}
            </label>
          </>
        )}

        {step === 1 && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm font-medium">
                City
                <input
                  className="full-select"
                  value={f.city}
                  onChange={(e) =>
                    set({ city: e.target.value, area: areasOf(e.target.value)[0] ?? "" })
                  }
                  list="sk-city-list"
                  autoComplete="off"
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Area
                <input
                  className="full-select"
                  value={f.area}
                  onChange={(e) => set({ area: e.target.value })}
                  list="sk-area-list"
                  autoComplete="off"
                />
              </label>
            </div>
            <label className="grid gap-1 text-sm font-medium">
              Full shop address
              <Textarea
                rows={2}
                maxLength={200}
                value={f.address}
                onChange={(e) => set({ address: e.target.value })}
                aria-invalid={Boolean(errors["address"])}
                placeholder="Shop no., building, street, landmark, pincode"
              />
              {err("address")}
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Google Maps link{" "}
              <span className="font-normal text-muted-foreground">
                optional, but candidates love it
              </span>
              <Input
                value={f.mapsUrl}
                maxLength={300}
                onChange={(e) => set({ mapsUrl: e.target.value })}
                placeholder="https://maps.app.goo.gl/…"
                aria-invalid={Boolean(errors["mapsUrl"])}
              />
              {err("mapsUrl")}
              <span className="text-xs font-normal text-muted-foreground">
                In Google Maps open your shop, tap Share, copy the link.{" "}
                {f.address.trim().length > 9 && (
                  <a
                    className="underline"
                    href={mapsSearchUrl(`${f.address}, ${f.area}, ${f.city}`)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MapPin size={11} className="mr-0.5 inline" />
                    Check your address on Google Maps
                  </a>
                )}
              </span>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                HR / contact person
                <Input
                  value={f.hrName}
                  maxLength={60}
                  onChange={(e) => set({ hrName: e.target.value })}
                  aria-invalid={Boolean(errors["hrName"])}
                />
                {err("hrName")}
              </label>
              <label className="grid gap-1 text-sm font-medium">
                HR mobile number
                <div className="phone-input">
                  <span>+91</span>
                  <Input
                    inputMode="numeric"
                    value={f.hrPhone}
                    onChange={(e) => set({ hrPhone: digitsOnly(e.target.value) })}
                    aria-invalid={Boolean(errors["hrPhone"])}
                  />
                </div>
                {err("hrPhone")}
              </label>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">
              The number is shown only to candidates you invite for an interview.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                Interview days
                <select
                  className="full-select"
                  value={f.interviewDays}
                  onChange={(e) => set({ interviewDays: e.target.value })}
                >
                  {["Mon – Sat", "Mon – Fri", "Every day", "Weekends only"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <TimeRangeField
                label="Interview time"
                value={f.interviewTime}
                onChange={(interviewTime) => set({ interviewTime })}
                error={errors["interviewTime"]}
              />
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">What should candidates bring?</legend>
              <div className="flex flex-wrap gap-1.5">
                {BRING.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={f.bring.includes(p)}
                    onClick={() => set({ bring: toggle(f.bring, p) })}
                    className={`rounded-full border px-3 py-1 text-xs ${f.bring.includes(p) ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}

        {step === 2 && (
          <>
            {firstListing ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                <strong>Your first job post is FREE</strong>
                <p className="mt-1">
                  One free post for each new business account. No payment or package purchase is
                  needed. Business verification and safety review may be required before it goes
                  live.
                </p>
              </div>
            ) : includedCredits ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                <strong>
                  {includedCredits.remaining} included{" "}
                  {includedCredits.remaining === 1 ? "post" : "posts"} remaining
                </strong>
                <p className="mt-1">
                  Your {plan?.name ?? "local hiring"} package covers this post. Use the remaining
                  credits by {new Date(includedCredits.expiresAt).toLocaleDateString("en-IN")}.
                </p>
              </div>
            ) : null}
            {!includedCredits && (
              <div className="plan-grid is-four" role="radiogroup" aria-label="Plan">
                <FreeJobCard
                  smallest={plans[0]!}
                  status={
                    firstListing
                      ? "Selected: your first job post is free."
                      : "Your free job post has been used."
                  }
                />
                {plans.map((p) => {
                  const active = p.id === f.planId && !firstListing;
                  return (
                    <label key={p.id} className={`plan-pick ${firstListing ? "is-locked" : ""}`}>
                      <input
                        type="radio"
                        name="plan"
                        className="sr-only"
                        checked={active}
                        disabled={firstListing}
                        onChange={() => set({ planId: p.id })}
                      />
                      <JobPlanCard
                        plan={p}
                        active={active}
                        dim={firstListing}
                        action={
                          firstListing ? (
                            <p className="plan-note">Available from your next post.</p>
                          ) : undefined
                        }
                      />
                    </label>
                  );
                })}
              </div>
            )}
            {quote && plan && (
              <div className="price-breakdown">
                <div>
                  <span>{plan.name} plan</span>
                  <strong>{formatINR(withGst(quote.price).total)}</strong>
                </div>
                {quote.discount > 0 && (
                  <div>
                    <span>Launch offer</span>
                    <strong>−{formatINR(withGst(quote.price).total - quote.total)}</strong>
                  </div>
                )}
                <div className="price-total">
                  <span>Total</span>
                  <strong>{formatINR(quote.total)}</strong>
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              If our team rejects a paid job post, one unused package credit is restored. A legacy
              single-post Razorpay purchase may be refunded to the original payment method. Bundle
              refunds are handled without refunding already-used posts.
            </p>
            <Button
              type="button"
              size="lg"
              disabled={blocked || checking || (!includedCredits && !firstListing && !quote)}
              onClick={() => {
                if (!validate(0) || !validate(1)) {
                  toast.error("Please complete the earlier steps");
                  setStep(0);
                  return;
                }
                if (firstListing || includedCredits || (quote && quote.total <= 0)) finish(null);
                else void checkThenPay();
              }}
            >
              <Lock size={15} />{" "}
              {firstListing
                ? "Use your free first job post"
                : includedCredits
                  ? "Use 1 included post and submit"
                  : quote && quote.total > 0
                    ? `Pay ${formatINR(quote.total)} and submit`
                    : "Submit for free"}
            </Button>
          </>
        )}

        <div className="flex justify-between gap-2 border-t border-border pt-4">
          <Button
            type="button"
            variant="ghost"
            disabled={step === 0}
            onClick={() => setStep(step - 1)}
          >
            <ArrowLeft size={14} /> Back
          </Button>
          {step < 2 && (
            <Button type="submit">
              Next <ArrowRight size={14} />
            </Button>
          )}
        </div>
      </form>
      {!firstListing && !includedCredits && quote && plan && (
        <PurchaseCheckout
          purchase={{ kind: "job-listing", planId: plan.id }}
          open={pay}
          onOpenChange={setPay}
          amount={quote.total}
          title={`${plan.name} · ${plan.posts}-post local hiring pack · ${f.title || "New job"}`}
          lines={[
            { label: `${plan.name} · ${plan.posts}-post package`, value: formatINR(withGst(quote.price).total) },
            ...(quote.discount
              ? [{ label: "Launch offer", value: `−${formatINR(withGst(quote.price).total - quote.total)}` }]
              : []),
          ]}
          onSuccess={(r) => {
            finish({
              amount: quote.total,
              gst: quote.gst,
              method: r.method,
              orderId: r.orderId,
              paymentId: r.paymentId,
              ...(r.signature ? { signature: r.signature } : {}),
            });
            toast.success("Payment received");
          }}
        />
      )}
    </PageFrame>
  );
}
