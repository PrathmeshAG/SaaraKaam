import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Camera, Check, ImagePlus, Lock, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageFrame } from "@/components/sabkaam-shell";
import { Illustration } from "@/components/illustration";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LocationPinPicker } from "@/components/location-pin-picker";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { WorkerCard } from "@/components/workers/worker-ui";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { digitsOnly, parseFacebook, parseInstagram } from "@/lib/contact";
import { normalizeCityName } from "@/lib/geo";
import { validPin } from "@/lib/place";
import { compressImage, imageProblem } from "@/lib/image";
import { mediaEnabled, storeMedia } from "@/lib/upload";
import { formatINR, normalizeIndianMobile } from "@/lib/sabkaam";
import { IdFields } from "@/components/workers/id-fields";
import { idProblem, normalizeId } from "@/lib/govid";
import { uid, type IdType } from "@/lib/store";
import {
  DEFAULT_NOTIFY,
  DEFAULT_TRAVEL,
  HOURS_OPTIONS,
  LANGUAGES,
  MAX_VISIT_FEE,
  MIN_VISIT_FEE,
  type TravelMode,
  type TradeKey,
  type Worker,
  WEEKDAY_OPTIONS,
  canShowSocial,
  profileChecks,
  profilePercent,
  visitCharge,
  tradeOf,
  workPhotoLimit,
} from "@/lib/workers";
import { EmptyState } from "./shared";
import { useCategories } from "@/lib/use-categories";
import { categoryJobTypes, searchServiceCategories } from "@/lib/worker-category-options";
import "./worker-setup.css";

const STEPS = [
  "Personal details",
  "Where you work",
  "Price & time",
  "Contact & links",
  "ID & Photos",
  "Review",
] as const;
const TRIPS = [50, 100, 150, 250, 400];
const MODES: { key: TravelMode; title: string; text: string }[] = [
  { key: "local", title: "Only in my city", text: "I do not go to other cities." },
  {
    key: "nearby",
    title: "Nearby cities for bigger jobs",
    text: "Within a distance I choose, above a minimum order.",
  },
  {
    key: "anywhere",
    title: "Anywhere for big orders",
    text: "Any city, if the order is big enough to cover travel.",
  },
];

type Form = Omit<
  Worker,
  | "id"
  | "ownerId"
  | "rating"
  | "reviews"
  | "jobsDone"
  | "leadCredits"
  | "status"
  | "reason"
  | "createdAt"
  | "source"
  | "verified"
  | "responseMins"
  | "dayRate"
  | "voiceIntro"
> & {
  priceText: string;
  visitFeeText: string;
  minOrderText: string;
};

export function workerDobBounds(now = new Date()) {
  const date = (year: number) => {
    const value = new Date(now.getFullYear() - year, now.getMonth(), now.getDate());
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  };
  return { min: date(80), max: date(18) };
}

export function workerDobError(value: string, now = new Date()): string {
  if (!value) return "Enter your date of birth.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Enter a valid date of birth.";
  const [year, month, day] = value.split("-").map(Number);
  const birth = new Date(year, month - 1, day);
  if (birth.getFullYear() !== year || birth.getMonth() !== month - 1 || birth.getDate() !== day)
    return "Enter a valid date of birth.";
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const bounds = workerDobBounds(today);
  if (value > `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}` || value < bounds.min)
    return "Enter a valid date of birth.";
  if (value > bounds.max) return "You must be 18 or older to register";
  return "";
}

export function formFrom(
  worker: Worker | undefined,
  phone: string,
  _city: string,
  _area: string,
  accountName = "",
): Form {
  const trade = worker?.trade ?? "";
  const localRadiusKm = worker?.travel?.localRadiusKm ?? 10;
  return {
    // A new worker starts with the name from their Google / sign-in account, so it is not typed twice.
    name: worker?.name ?? accountName,
    trade,
    headline: worker?.headline ?? "",
    bio: worker?.bio ?? "",
    // New registrations must type/confirm their own area and city; never seed defaults.
    city: worker?.city ?? "",
    area: worker?.area ?? "",
    lat: worker?.lat,
    lng: worker?.lng,
    experienceYears: worker?.experienceYears ?? 1,
    languages: worker?.languages ?? [],
    skills: worker?.skills ?? [],
    price: worker?.price ?? tradeOf(trade)?.from ?? 300,
    priceText: String(worker?.price ?? tradeOf(trade)?.from ?? 300),
    visitFeeText:
      typeof worker?.visitFee === "number" && worker.visitFee > 0 ? String(worker.visitFee) : "",
    accepting: worker?.accepting ?? true,
    availableToday: worker?.availableToday ?? true,
    workingDays: worker?.workingDays ?? "Mon – Sat",
    hours: worker?.hours ?? "9 AM – 6 PM",
    travel: { ...DEFAULT_TRAVEL, ...(worker?.travel ?? {}), localRadiusKm },
    minOrderText: String(worker?.travel?.minOutstationOrder || ""),
    contact: { phone, whatsapp: phone, instagram: "", facebook: "", allowCall: true, allowSms: true, allowWhatsapp: true, ...(worker?.contact ?? {}) },
    notify: worker?.notify ?? { ...DEFAULT_NOTIFY },
    portfolio: worker?.portfolio ?? [],
    photo: worker?.photo ?? "",
    busyDates: worker?.busyDates ?? [],
    busyUntil: worker?.busyUntil ?? "",
    serviceAreas: worker?.serviceAreas ?? [],
    proUntil: worker?.proUntil ?? "",
    acceptsUrgent: worker?.acceptsUrgent ?? false,
  };
}

export function WorkerSetupPage() {
  const { state, me, saveWorker } = useDemoState();
  const { categories, usingFallback: categoriesUsingFallback, refresh: retryCategories } = useCategories();
  const [workTypeSearch, setWorkTypeSearch] = useState("");
  const [workTypeOpen, setWorkTypeOpen] = useState(false);
  const [otherOpen, setOtherOpen] = useState(false);
  const [customJobText, setCustomJobText] = useState("");
  const initialAboutText = (me?.bio ?? "").slice(0, 500);
  const [aboutText, setAboutText] = useState(initialAboutText);
  const [aboutTextDirty, setAboutTextDirty] = useState(false);
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<number[]>(() => me ? STEPS.map((_, index) => index) : []);
  const [optionalOpen, setOptionalOpen] = useState<Record<string, boolean>>({ social: Boolean(me?.contact?.instagram || me?.contact?.facebook), travelNote: Boolean(me?.travel?.outstationNote) });
  const toggleOptional = (key: string) => setOptionalOpen((current) => ({ ...current, [key]: !current[key] }));
  const optionalIsOpen = (key: string, value?: string | number | boolean) => Boolean(optionalOpen[key] || value);
  const [dob, setDob] = useState(me?.dateOfBirth ?? "");
  // A new worker gives a government ID here. Once it is on file it is locked (support can change it).
  const [idType, setIdType] = useState<IdType>(state.verification?.idType ?? "Aadhaar");
  const [idNumber, setIdNumber] = useState("");
  const [idImage, setIdImage] = useState("");
  const [liveSelfie, setLiveSelfie] = useState("");
  const [selfieConsent, setSelfieConsent] = useState(false);
  const idOnFile = Boolean(state.verification && state.verification.status !== "Rejected");
  const needsId = (!me && !idOnFile) || state.verification?.status === "Rejected";
  const [form, setForm] = useState<Form>(() =>
    formFrom(
      me,
      state.profile.phone,
      state.profile.city,
      state.profile.locality,
      state.signedIn ? state.profile.name.trim() : "",
    ),
  );
  const [customRadiusOpen, setCustomRadiusOpen] = useState(
    () => ![10, 25, 50, 75].includes(form.travel.localRadiusKm),
  );
  const accountName = state.signedIn ? state.profile.name.trim() : "";
  // The account can finish loading after this page opens: fill the name in then, if still empty.
  useEffect(() => {
    if (!me && accountName) setForm((f) => (f.name ? f : { ...f, name: accountName }));
  }, [me, accountName]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [locationPinConfirmed, setLocationPinConfirmed] = useState(false);
  const [locationTextConfirmed, setLocationTextConfirmed] = useState(false);
  const [agree, setAgree] = useState(Boolean(me));
  const [busy, setBusy] = useState(false);
  const newId = useRef(uid("worker"));
  const photoRef = useRef<HTMLInputElement>(null);
  const workRef = useRef<HTMLInputElement>(null);
  const invalidateStep = (index: number) => setCompletedSteps((done) => done.filter((completed) => completed !== index));
  const patch = (p: Partial<Form>) => {
    setForm((f) => ({ ...f, ...p }));
    const keys: Record<string, string> = { experienceYears: "experience", minOrderText: "minOrder", priceText: "price", visitFeeText: "visitFee" };
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(p)) { delete next[key]; delete next[keys[key] ?? ""]; }
      if (p.travel) for (const key of ["trip", "minOrder", "localRadius", "travelMode"]) delete next[key];
      if (p.contact) for (const key of ["phone", "whatsapp", "instagram", "facebook"]) delete next[key];
      return next;
    });
    invalidateStep(step);
  };
  const selectedCategory = categories.find((item) => item.slug === form.trade);
  const trade = tradeOf((selectedCategory?.pricingLike ?? form.trade) as TradeKey);
  const predefinedJobs = selectedCategory ? categoryJobTypes(selectedCategory) : [];
  const matchingCategories = searchServiceCategories(categories, workTypeSearch);
  const hasCustomJob = form.skills.some((job) => !predefinedJobs.includes(job));
  const addCustomJob = () => {
    const value = customJobText.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!value || form.skills.length >= 12 || form.skills.some((job) => job.toLowerCase() === value.toLowerCase())) return;
    patch({ skills: [...form.skills, value] });
    setCustomJobText("");
    setOtherOpen(true);
  };

  // Karigar and Ustaad unlock 10 work photos and social links while customer credits remain.
  const planAccess = {
    proUntil: me?.proUntil ?? "",
    plan: me?.plan ?? "",
    planLeft: me?.planLeft ?? 0,
  };
  const pro = canShowSocial(planAccess);
  const photoLimit = workPhotoLimit(planAccess);
  const [storageOn, setStorageOn] = useState(false);
  useEffect(() => { void mediaEnabled().then(setStorageOn); }, []);
  useEffect(() => {
    if (!Object.keys(errors).length) return;
    const frame = window.requestAnimationFrame(() => {
      const firstKey = Object.keys(errors)[0];
      const firstField = firstKey
        ? document.querySelector<HTMLElement>(`[data-worker-field="${firstKey}"]`)
        : null;
      const target = firstField?.matches("input,select,textarea,button")
        ? firstField
        : firstField?.querySelector<HTMLElement>("input,select,textarea,button") ??
          document.querySelector<HTMLElement>("[aria-invalid='true']");
      target?.scrollIntoView?.({ block: "center", behavior: "smooth" });
      target?.focus?.({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [step, errors, optionalOpen]);
  useEffect(() => { if (!Object.keys(errors).length) return; setOptionalOpen((current) => ({ ...current, social: current.social || Boolean(errors["instagram"] || errors["facebook"]) })); }, [errors]);
  useEffect(() => { setOptionalOpen((current) => ({ ...current, social: current.social || Boolean(me?.contact?.instagram || me?.contact?.facebook), travelNote: current.travelNote || Boolean(me?.travel?.outstationNote) })); }, [me]);
  if (!state.signedIn)
    return (
      <PageFrame
        eyebrow="For workmen"
        title="Become a workman on SaaraKaam"
        description="Get bookings from people near you. Free to join."
      >
        <EmptyState
          image="worker-profile"
          title="Sign in with your mobile number first."
          text="Customers reach you on this number once you accept their booking."
          action={
            <Button asChild>
              <Link to="/welcome" search={{ next: "/worker/setup" }}>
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
      if (!form.trade) e["trade"] = "Select your work to continue.";
      const dobError = workerDobError(dob);
      if (dobError) e["dob"] = dobError;
      if (form.name.trim().length < 3) e["name"] = "Enter your full name.";
      if (!Number.isFinite(form.experienceYears) || form.experienceYears < 0) e["experience"] = "Enter your experience."; 
      if (!form.skills.length) e["skills"] = "Select at least one job type or add one with Other.";
      if (!((aboutTextDirty ? aboutText : form.bio).trim())) e["bio"] = "Tell customers about you and your work.";

    }
    if (i === 1) {
      const hasPin = validPin({ lat: form.lat ?? NaN, lng: form.lng ?? NaN });
      if ((!me || !form.city.trim() || hasPin) && (!hasPin || !locationPinConfirmed)) e["location"] = "Choose or confirm your location pin.";
      if ((form.area.trim() || form.city.trim()) && !locationTextConfirmed) e["locationText"] = "Confirm the area and city text you want saved.";
      if (!Number.isInteger(form.travel.localRadiusKm) || form.travel.localRadiusKm < 1 || form.travel.localRadiusKm > 200)
        e["localRadius"] = "Enter a distance between 1 and 200 km";
      if (!form.travel.mode) e["travelMode"] = "Choose your travel preference.";
      if (form.travel.mode !== "local" && !(Number(form.minOrderText) >= 500))
        e["minOrder"] = "Minimum order for other cities must be at least ₹500.";
      if (form.travel.mode === "nearby" && form.travel.maxTripKm < 20)
        e["trip"] = "Choose how far you will travel.";
    }
    if (i === 2) {
      if (!(Number(form.priceText) >= 50 && Number(form.priceText) <= 500000))
        e["price"] = "Enter a starting price between ₹50 and ₹5,00,000.";
      if (form.visitFeeText !== "" && !(Number(form.visitFeeText) >= MIN_VISIT_FEE && Number(form.visitFeeText) <= MAX_VISIT_FEE))
        e["visitFee"] = "Enter a valid visit charge, or leave it empty.";
      if (!form.workingDays.trim()) e["workingDays"] = "Choose your working days.";
      if (!form.hours.trim()) e["hours"] = "Choose your working hours.";

    }
    if (i === 3) {
      if (!normalizeIndianMobile(form.contact.phone))
        e["phone"] = "Enter a 10-digit mobile number starting with 6–9.";
      if (!normalizeIndianMobile(form.contact.whatsapp))
        e["whatsapp"] = "Enter a valid WhatsApp number.";
      if (pro && form.contact.instagram && !parseInstagram(form.contact.instagram))
        e["instagram"] = "Use your Instagram username or profile link.";
      if (pro && form.contact.facebook && !parseFacebook(form.contact.facebook))
        e["facebook"] = "Use your Facebook page name or link.";
    }
    if (i === 4) {
      if (needsId) {
        const problem = idProblem(idType, idNumber);
        if (problem) e["idNumber"] = problem;
        if (!idImage) e["idImage"] = "Add a clear photo of your government ID.";
        if (!liveSelfie) e["liveSelfie"] = "Capture a live selfie with the front camera.";
        if (!selfieConsent) e["selfieConsent"] = "Please confirm the selfie consent.";
      }
      if (!form.photo) e["photo"] = "Add your profile photo. It is required.";
      // Work photos are optional and never block registration.
    }
    if (i === 5 && !agree) e["agree"] = "Please accept to continue.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };
  const next = () => {
    if (!validate(step)) return;
    setCompletedSteps((done) => done.includes(step) ? done : [...done, step]);
    setStep((current) => Math.min(STEPS.length - 1, current + 1));
  };

  const addPhoto = async (files: FileList | null, kind: "profile" | "work") => {
    if (!files?.length) return;
    setBusy(true);
    try {
      if (kind === "profile") {
        const f = files[0];
        const problem = f && imageProblem(f);
        if (!f || problem) return void toast.error(problem || "Pick a photo");
        patch({ photo: await storeMedia("photo", await compressImage(f, 480, 0.78, true)) });
      } else {
        const room = photoLimit - form.portfolio.length;
        const picked: string[] = [];
        for (const f of Array.from(files).slice(0, room)) {
          const problem = imageProblem(f);
          if (problem) {
            toast.error(problem);
            continue;
          }
          picked.push(await storeMedia("work", await compressImage(f, 800, 0.72)));
        }
        if (picked.length) patch({ portfolio: [...form.portfolio, ...picked] });
        if (files.length > room)
          toast(
            pro
              ? `You can add up to ${photoLimit} work photos`
              : `You can add up to ${photoLimit} work photos. Pro and Premium plans can add 10.`,
          );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add the photo");
    } finally {
      setBusy(false);
      if (photoRef.current) photoRef.current.value = "";
      if (workRef.current) workRef.current.value = "";
    }
  };

  const toWorker = (): Worker => ({
    id: me?.id ?? newId.current,
    ownerId: "u-you",
    dateOfBirth: dob,
    name: form.name.trim().replace(/\s+/g, " ").slice(0, 60),
    trade: form.trade as TradeKey,
    headline: form.headline.trim().slice(0, 90),
    bio: (aboutTextDirty ? aboutText : form.bio).trim().slice(0, 500),
    city: normalizeCityName(form.city),
    area: form.area.trim().replace(/\s+/g, " "),
    lat: validPin({ lat: form.lat ?? NaN, lng: form.lng ?? NaN }) ? form.lat : undefined,
    lng: validPin({ lat: form.lat ?? NaN, lng: form.lng ?? NaN }) ? form.lng : undefined,
    experienceYears: Math.max(0, Math.min(60, Math.round(form.experienceYears))),
    languages: form.languages,
    skills: form.skills,
    price: Math.round(Number(form.priceText)),
    // Preserve legacy full-day pricing on edits without exposing it in the form.
    dayRate: me?.dayRate ?? 0,
    // Empty means automatic (₹100 to ₹500, worked out from experience, rating and reliability).
    visitFee:
      form.visitFeeText !== "" && Number(form.visitFeeText) > 0
        ? Math.min(MAX_VISIT_FEE, Math.max(MIN_VISIT_FEE, Math.round(Number(form.visitFeeText))))
        : 0,
    // Preserve legacy extra prices on edits; they are no longer customer-facing.
    priceTiers: me?.priceTiers ?? [],
    rating: me?.rating ?? 0,
    reviews: me?.reviews ?? 0,
    jobsDone: me?.jobsDone ?? 0,
    leadCredits: me?.leadCredits ?? 0,
    responseMins: me?.responseMins ?? 15,
    verified: me?.verified ?? false,
    accepting: form.accepting,
    availableToday: form.availableToday,
    workingDays: form.workingDays,
    hours: form.hours,
    busyDates: form.busyDates,
    busyUntil: form.busyUntil,
    serviceAreas: form.serviceAreas,
    proUntil: form.proUntil,
    plan: me?.plan ?? "",
    planLeft: me?.planLeft ?? 0,
    acceptsUrgent: form.acceptsUrgent,
    travel: {
      ...form.travel,
      minOutstationOrder:
        form.travel.mode === "local" ? 0 : Math.round(Number(form.minOrderText) || 0),
      maxTripKm: form.travel.mode === "nearby" ? form.travel.maxTripKm : 0,
    },
    contact: {
      ...form.contact,
      phone: normalizeIndianMobile(form.contact.phone) ?? "",
      whatsapp: normalizeIndianMobile(form.contact.whatsapp) ?? "",
      instagram: pro ? (parseInstagram(form.contact.instagram) ?? "") : "",
      facebook: pro ? (parseFacebook(form.contact.facebook) ?? "") : "",
    },
    notify: form.notify,
    portfolio: form.portfolio.slice(0, photoLimit),
    photo: form.photo,
    status: me?.status ?? "Pending review",
    reason: me?.reason ?? "",
    createdAt: me?.createdAt ?? nowIso(),
    source: "user",
  });

  const submit = async () => {
    for (let i = 0; i <= 5; i += 1) {
      // Existing profiles must explicitly reconfirm stored location data before any save.
      if (me && i !== step && i !== 1) continue;
      if (!validate(i)) {
        setStep(i);
        toast.error("Please fix the highlighted fields");
        return;
      }
      setCompletedSteps((done) => done.includes(i) ? done : [...done, i]);
    }
    setBusy(true);
    try {
      await saveWorker(
        toWorker(),
        needsId ? (idType === "Aadhaar" ? { idType, idNumber: normalizeId(idNumber), nameOnId: form.name.trim(), maskedImage: idImage, maskConfirmed: true, liveSelfie, selfieConsent: true } : { idType, idNumber: normalizeId(idNumber), nameOnId: form.name.trim(), image: idImage, liveSelfie, selfieConsent: true }) : undefined,
      );
      toast.success(me ? "Profile saved" : "Profile submitted for review");
      navigate({ to: "/worker" });
    } catch (error) {
      toast.error("Profile could not be saved", {
        description: error instanceof Error ? error.message : "Please check your connection and try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) =>
    errors[k] ? (
      <p className="form-error" role="alert">
        {errors[k]}
      </p>
    ) : null;
  const toggle = <T,>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  const preview = toWorker();
  const completeness = profilePercent(preview);
  const canOpenStep = (index: number) => Boolean(me) || index <= step || completedSteps.includes(index);

  return (
    <PageFrame
      eyebrow="For workmen"
      title={me ? "Edit your workman profile" : "Become a workman"}
      description="Takes about 3 minutes. Free to join. Customers see this profile when they choose who to book."
      action={
        <Button asChild variant="outline">
          <Link to="/worker">
            <ArrowLeft size={15} /> {me ? "Dashboard" : "Cancel"}
          </Link>
        </Button>
      }
    >
      <div className="worker-setup-page">
      <ol className="worker-setup-stepper mb-5" aria-label="Registration steps">
        {STEPS.map((label, i) => {
          const accessible = canOpenStep(i);
          const complete = completedSteps.includes(i);
          return <li key={label}>
            <button type="button" disabled={!accessible} aria-disabled={!accessible}
              aria-current={i === step ? "step" : undefined}
              aria-label={"Step " + (i + 1) + ": " + label + (accessible ? "" : ", locked")}
              onClick={() => { if (accessible) setStep(i); }}
              className={"worker-setup-step " + (i === step ? "is-current " : "") + (complete ? "is-complete " : "") + (!accessible ? "is-locked" : "")}>
              <span className="worker-setup-step-number">{!accessible ? <Lock size={11} /> : complete ? <Check size={12} /> : i + 1}</span>
              <span className="worker-setup-step-label">{label}</span>
            </button>
          </li>;
        })}
      </ol>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <form
          className="worker-setup-form grid content-start gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (step === STEPS.length - 1) submit();
            else next();
          }}
          noValidate
        >
          {step === 0 && (
            <>
              <section className="worker-setup-section">
                <h3>Personal details</h3>
                <div className="worker-setup-section-body">
                  <label className="grid gap-1 text-sm font-medium" data-worker-field="name">
                    <span>Your name <span className="text-destructive">*</span></span>
                    <span className="text-xs font-normal text-muted-foreground">Name should be the same as on your ID.</span>
                    <Input value={form.name} maxLength={60}
                      onChange={(e) => patch({ name: e.target.value })}
                      aria-invalid={Boolean(errors["name"])} autoComplete="name"
                      readOnly={idOnFile} className={idOnFile ? "bg-muted" : undefined} />
                    {idOnFile && <span className="text-xs text-muted-foreground">Your name is linked to your government ID. To change it, <Link to="/support" className="underline">contact support</Link>.</span>}
                    {err("name")}
                  </label>
                  <label className="grid gap-1 text-sm font-medium" data-worker-field="dob">
                    <span>Date of birth <span className="text-destructive">*</span></span>
                    <Input type="date" value={dob} min={workerDobBounds().min} max={workerDobBounds().max}
                      onChange={(e) => { const value = e.target.value; setDob(value); const message = workerDobError(value); setErrors((current) => { const next = { ...current }; if (message) next["dob"] = message; else delete next["dob"]; return next; }); invalidateStep(0); }}
                      aria-invalid={Boolean(errors["dob"])} />
                    <span className="text-xs text-muted-foreground">Workman registration is available only to people aged 18 or above.</span>
                    {err("dob")}
                  </label>
                </div>
              </section>

              <section className="worker-setup-section">
                <h3>Your work</h3>
                <div className="worker-setup-section-body">
                  <label className="grid gap-1 text-sm font-medium" data-worker-field="trade">
                    <span>Your work <span className="text-destructive">*</span></span>
                    {categoriesUsingFallback && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>Showing built-in work categories. Server categories could not be loaded.</span>
                        <Button type="button" variant="outline" size="sm" onClick={() => void retryCategories()}>
                          Retry
                        </Button>
                      </div>
                    )}
                    <div className="worker-work-combobox">
                      <Input
                        role="combobox"
                        aria-label="Search and select your work type"
                        aria-expanded={workTypeOpen}
                        aria-controls="worker-work-type-options"
                        aria-autocomplete="list"
                        value={workTypeSearch || selectedCategory?.name || (form.trade ? trade?.label ?? form.trade : "")}
                        placeholder="Select your work"
                        onFocus={() => { setWorkTypeSearch(""); setWorkTypeOpen(true); }}
                        onClick={() => { setWorkTypeSearch(""); setWorkTypeOpen(true); }}
                        onChange={(e) => { setWorkTypeSearch(e.target.value); setForm((f) => ({ ...f, trade: "" })); setWorkTypeOpen(true); invalidateStep(0); }}
                        onKeyDown={(e) => { if (e.key === "Escape") setWorkTypeOpen(false); }}
                      />
                      {(workTypeSearch || form.trade) && <button type="button" aria-label="Clear selected work" className="worker-work-clear" onMouseDown={(e) => e.preventDefault()} onClick={() => { setWorkTypeSearch(""); patch({ trade: "" }); setWorkTypeOpen(false); }}><X size={16} /></button>}
                      {workTypeOpen && (
                        <div id="worker-work-type-options" role="listbox" className="worker-work-options">
                          {matchingCategories.map((item) => (
                            <button
                              key={item.slug}
                              type="button"
                              role="option"
                              aria-selected={form.trade === item.slug}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                const pricingKey = item.pricingLike ?? item.slug;
                                setWorkTypeSearch("");
                                setWorkTypeOpen(false);
                                patch({ trade: item.slug, skills: [], priceText: String(tradeOf(pricingKey)?.from ?? 300) });
                              }}
                            >{item.name}</button>
                          ))}
                          {matchingCategories.length === 0 && (
                            <p className="px-3 py-2 text-sm text-muted-foreground">No matching work type found.</p>
                          )}
                        </div>
                      )}
                    </div>
                    {err("trade")}
                  </label>
               </div>
              </section>

              <section className="worker-setup-section">
                <h3>Experience</h3>
                <div className="worker-setup-section-body">
                  <div className="grid gap-2 text-sm font-medium" data-worker-field="experience">
                    <span>Experience <span className="text-destructive">*</span></span>
                    <div className="flex items-center gap-3">
                      <Button type="button" variant="outline" size="icon" aria-label="Decrease experience" disabled={form.experienceYears <= 0} onClick={() => patch({ experienceYears: Math.max(0, form.experienceYears - 1) })}>−</Button>
                      <strong className="min-w-10 text-center tabular-nums">{form.experienceYears}</strong>
                      <Button type="button" variant="outline" size="icon" aria-label="Increase experience" disabled={form.experienceYears >= 40} onClick={() => patch({ experienceYears: Math.min(40, form.experienceYears + 1) })}>+</Button>
                      <span className="text-xs font-normal text-muted-foreground">years</span>
                    </div>
                  </div>
 
                </div>
              </section>

              <section className="worker-setup-section">
                <h3>Job types</h3>
                <div className="worker-setup-section-body">
                  <fieldset tabIndex={-1} aria-invalid={Boolean(errors["skills"])}>
                    <legend className="mb-1.5 text-sm font-medium">What jobs do you take? <span className="text-destructive">*</span></legend>
                    <div className="flex flex-wrap gap-1.5">
                      {predefinedJobs.map((job) => (
                        <button key={job} type="button" aria-pressed={form.skills.includes(job)}
                          onClick={() => patch({ skills: toggle(form.skills, job) })}
                          className={`rounded-full border px-3 py-1 text-xs ${form.skills.includes(job) ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{job}</button>
                      ))}
                      <button type="button" aria-pressed={otherOpen || hasCustomJob}
                        onClick={() => setOtherOpen((open) => !open)}
                        className={`rounded-full border px-3 py-1 text-xs ${otherOpen || hasCustomJob ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>Other</button>
                    </div>
                    {(otherOpen || hasCustomJob) && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Input value={customJobText} maxLength={40} placeholder="Type your job and add it"
                          onChange={(e) => setCustomJobText(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomJob(); } }} />
                        <Button type="button" variant="outline" onClick={addCustomJob} disabled={!customJobText.trim() || form.skills.length >= 12}>Add job</Button>
                      </div>
                    )}
                    {form.skills.filter((job) => !predefinedJobs.includes(job)).length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Your added job types">
                        {form.skills.filter((job) => !predefinedJobs.includes(job)).map((job) => (
                          <button key={job} type="button" className="rounded-full border border-primary bg-primary px-3 py-1 text-xs text-primary-foreground"
                            onClick={() => patch({ skills: form.skills.filter((item) => item !== job) })}>{job} ×</button>
                        ))}
                      </div>
                    )}
                    {err("skills")}
                  </fieldset>
                </div>
              </section>

              <section className="worker-setup-section">
                <h3>About you and your work</h3>
                <div className="worker-setup-section-body">
                  <label className="grid gap-1 text-sm font-medium">
                    <span>About you and your work <span className="text-destructive">*</span></span>
                    <Textarea rows={4} maxLength={500} value={aboutText} aria-invalid={Boolean(errors["bio"])}
                      placeholder="Share your experience, the work you do and what customers can expect."
                      onChange={(e) => { setAboutText(e.target.value); setAboutTextDirty(true); setErrors((current) => { const next = { ...current }; delete next["bio"]; return next; }); invalidateStep(0); }} />
                    {err("bio")}
                    <span className="text-xs font-normal text-muted-foreground">{aboutText.length}/500</span>
                  </label>
                </div>
              </section>

              {me && (
              <section className="worker-setup-section">
                <h3>Languages <span className="worker-setup-optional-tag">Optional</span></h3>
                <div className="worker-setup-section-body">
                  <div className="grid gap-2" data-worker-field="languages">
                    <label className="text-sm font-medium">Languages you speak <span className="worker-setup-optional-tag">Optional</span></label>
                    <details className="worker-language-picker">
                      <summary className="full-select">Select languages ({form.languages.length} selected)</summary>
                      <div className="worker-language-options">
                        {LANGUAGES.map((language) => (
                          <label key={language} className="flex items-center gap-2 py-1.5 text-sm">
                            <input type="checkbox" checked={form.languages.includes(language)}
                              onChange={(e) => patch({ languages: e.target.checked
                                ? [...form.languages, language]
                                : form.languages.filter((item) => item !== language) })}
                              />{language}
                          </label>
                        ))}
                      </div>
                    </details>
                    <div className="flex flex-wrap gap-1.5">
                      {form.languages.map((language) => (
                        <button key={language} type="button" className="rounded-full border border-primary bg-primary px-3 py-1 text-xs text-primary-foreground"
                          aria-label={`Remove ${language}`}
                          onClick={() => patch({ languages: form.languages.filter((item) => item !== language) })}>{language} ×</button>
                      ))}
                    </div>
                    {err("languages")}
                  </div>
                </div>
              </section>
              )}
            </>
          )}

          {step === 1 && (
            <>
              <section className="worker-setup-section">
                <h3>Your location</h3>
                <div className="worker-setup-section-body grid gap-2">
                  <label className="text-sm font-medium">Your location <span className="text-destructive">*</span></label>
                  <p className="text-xs text-muted-foreground">Use your current location, or search your village, town or area and place the pin. We only need the map pin, area and city — no house or street address.</p>
                  <LocationPinPicker
                    value={typeof form.lat === "number" && typeof form.lng === "number" ? { lat: form.lat, lng: form.lng } : null}
                    city={form.city}
                    showPinAddress={false}
                    onPick={(point) => { setLocationPinConfirmed(true); patch({ lat: point.lat, lng: point.lng }); }}
                  />
                  <label className="grid gap-1 text-sm font-medium">
                    Area / locality
                    <Input
                      value={form.area}
                      maxLength={60}
                      onChange={(e) => { setLocationTextConfirmed(false); patch({ area: e.target.value }); }}
                      placeholder="Type your area or locality"
                    />
                  </label>
                  <label className="grid gap-1 text-sm font-medium">
                    City / town
                    <Input
                      value={form.city}
                      maxLength={40}
                      onChange={(e) => { setLocationTextConfirmed(false); patch({ city: e.target.value }); }}
                      placeholder="Type your city or town"
                    />
                  </label>
                  <label className="flex items-start gap-2 text-xs">
                    <input type="checkbox" checked={locationTextConfirmed} onChange={(e) => setLocationTextConfirmed(e.target.checked)} />
                    <span>I confirm the area and city text above. Only these user-confirmed details and my confirmed pin are saved; Google search suggestions are used only to move the map.</span>
                  </label>
                  {err("locationText")}
                  {err("location")}
                </div>
              </section>
              <section className="worker-setup-section">
                <h3>Work radius</h3>
                <div className="worker-setup-section-body grid gap-2">
                  <fieldset>
                    <legend className="mb-1.5 text-sm font-medium">How far from home will you work? <span className="text-destructive">*</span></legend>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Distance from home">
                      {[10, 25, 50, 75].map((km) => (
                        <button key={km} type="button" aria-pressed={!customRadiusOpen && form.travel.localRadiusKm === km}
                          onClick={() => { setCustomRadiusOpen(false); patch({ travel: { ...form.travel, localRadiusKm: km } }); }}
                          className={`rounded-full border px-4 py-2 text-sm ${!customRadiusOpen && form.travel.localRadiusKm === km ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
                          {km} km
                        </button>
                      ))}
                      <button type="button" aria-pressed={customRadiusOpen}
                        onClick={() => setCustomRadiusOpen(true)}
                        className={`rounded-full border px-4 py-2 text-sm ${customRadiusOpen ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
                        Custom
                      </button>
                    </div>
                    {customRadiusOpen && (
                      <label className="mt-2 grid max-w-xs gap-1 text-sm font-medium">
                        Distance from home (km)
                        <Input type="number" inputMode="numeric" min={1} max={200} step={1}
                          value={form.travel.localRadiusKm || ""}
                          onChange={(e) => patch({ travel: { ...form.travel, localRadiusKm: e.target.value === "" ? 0 : Number(e.target.value) } })}
                          aria-invalid={Boolean(errors["localRadius"])} placeholder="Enter 1–200 km" />
                      </label>
                    )}
                    {err("localRadius")}
                  </fieldset>
                  <fieldset>
                    <legend className="mb-1.5 text-sm font-medium">Do you go to other cities? <span className="text-destructive">*</span></legend>

                <div className="grid gap-2">
                  {MODES.map((m) => (
                    <label
                      key={m.key}
                      className={`worker-setup-radio-row ${form.travel.mode === m.key ? "is-selected" : ""}`}
                    >
                      <input
                        type="radio"
                        name="travel"
                        checked={form.travel.mode === m.key}
                        onChange={() =>
                          patch({
                            travel: {
                              ...form.travel,
                              mode: m.key,
                              maxTripKm: m.key === "nearby" ? form.travel.maxTripKm || 150 : 0,
                            },
                          })
                        }
                      />
                      <span>
                        <strong className="block text-sm">{m.title}</strong>
                        <small className="text-muted-foreground">{m.text}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {form.travel.mode !== "local" && (
                <div className="worker-setup-inline-group">
                  {form.travel.mode === "nearby" && (
                    <label className="grid gap-1 text-sm font-medium">
                      <span>Farthest city (straight-line distance) <span className="text-destructive">*</span></span>
                      <select
                        className="full-select"
                        aria-invalid={Boolean(errors["trip"])}
                        value={form.travel.maxTripKm}
                        onChange={(e) =>
                          patch({ travel: { ...form.travel, maxTripKm: Number(e.target.value) } })
                        }
                      >
                        {TRIPS.map((t) => (
                          <option key={t} value={t}>
                            up to {t} km
                          </option>
                        ))}
                      </select>
                      {err("trip")}
                    </label>
                  )}
                  <label className="grid gap-1 text-sm font-medium">
                    <span>Smallest order you will travel for (₹) <span className="text-destructive">*</span></span>
                    <Input
                      inputMode="numeric"
                      value={form.minOrderText}
                      onChange={(e) => patch({ minOrderText: digitsOnly(e.target.value, 7) })}
                      placeholder="e.g. 15000"
                      aria-invalid={Boolean(errors["minOrder"])}
                    />
                    <span className="text-xs font-normal text-muted-foreground">
                      Small jobs in other cities will not be offered to you.
                    </span>
                    {err("minOrder")}
                  </label>
                  {optionalIsOpen("travelNote", form.travel.outstationNote) ? <label className="grid gap-1 text-sm font-medium" data-worker-field="travelNote">
                    Travel and stay note <span className="worker-setup-optional-tag">Optional</span>
                    <Input
                      maxLength={120}
                      value={form.travel.outstationNote}
                      onChange={(e) =>
                        patch({ travel: { ...form.travel, outstationNote: e.target.value } })
                      }
                      placeholder="e.g. Travel and stay paid by customer"
                    />
                  </label> : <button type="button" className="worker-setup-add-row" onClick={() => toggleOptional("travelNote")}>+ Add travel and stay note</button>}
                </div>
              )}
</div></section>            </>
          )}

          {step === 2 && (
            <>
              <section className="worker-setup-section"><h3>Pricing</h3><div className="worker-setup-section-body">
                <label className="grid gap-1 text-sm font-medium">
                  <span>Starting price (₹) <span className="text-destructive">*</span></span>
                  <Input
                    inputMode="numeric"
                    value={form.priceText}
                    onChange={(e) => patch({ priceText: digitsOnly(e.target.value, 6) })}
                    aria-invalid={Boolean(errors["price"])}
                  />
                  <small className="font-normal text-muted-foreground">Your work price starts from this.</small>
                  {err("price")}
                </label>
              <label className="grid gap-1 text-sm font-medium">
                Visit charge (₹) <span className="worker-setup-optional-tag">Optional</span>
                <span className="text-xs font-normal text-muted-foreground">Leave empty and we calculate it.</span>
                <Input
                  inputMode="numeric"
                  placeholder="Enter amount"
                  value={form.visitFeeText}
                  onChange={(e) => patch({ visitFeeText: digitsOnly(e.target.value, 3) })}
                  aria-invalid={Boolean(errors["visitFee"])}
                />
                <small className="font-normal text-muted-foreground">
                  Calculated visit charge based on your experience, ratings and reliability: {formatINR(visitCharge({ rating: me?.rating ?? 0, reviews: me?.reviews ?? 0, jobsDone: me?.jobsDone ?? 0, failedJobs: me?.failedJobs ?? 0, visitFee: form.visitFeeText ? Number(form.visitFeeText) : undefined }))}.
                </small>
                {err("visitFee")}
              </label>
              <p className="text-xs text-muted-foreground">First 3 customer-confirmed arrivals are free.</p>
              <p className="text-xs text-muted-foreground">No commission; customers pay you directly for the work.</p>
</div></section>              <section className="worker-setup-section"><h3>Working hours</h3><div className="worker-setup-section-body">              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1 text-sm font-medium">
                  <span>Working days <span className="text-destructive">*</span></span>
                  <select
                    className="full-select"
                    value={form.workingDays}
                    onChange={(e) => patch({ workingDays: e.target.value })}
                  >
                    {WEEKDAY_OPTIONS.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  <span>Hours <span className="text-destructive">*</span></span>
                  <select
                    className="full-select"
                    value={form.hours}
                    onChange={(e) => patch({ hours: e.target.value })}
                  >
                    {HOURS_OPTIONS.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
              </div>
</div></section>              <section className="worker-setup-section"><h3>Service preferences</h3><div className="worker-setup-section-body">              <label className="worker-setup-toggle-row">
                <span>
                  <strong className="block">Take “Abhi chahiye” (urgent) jobs</strong>
                  <small className="text-muted-foreground">Only while you are on duty.</small>
                </span>
                <Switch
                  checked={form.acceptsUrgent}
                  onCheckedChange={(v) => patch({ acceptsUrgent: v })}
                  aria-label="Take urgent jobs"
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                <span>
                  <strong className="block">Taking bookings</strong>
                  <small className="text-muted-foreground">
                    Turn off when you are on leave. You will not be listed.
                  </small>
                </span>
                <Switch
                  checked={form.accepting}
                  onCheckedChange={(v) => patch({ accepting: v })}
                  aria-label="Taking bookings"
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                <span>
                  <strong className="block">Free today</strong>
                  <small className="text-muted-foreground">
                    Shows a green “Free today” tag and ranks you higher.
                  </small>
                </span>
                <Switch
                  checked={form.availableToday}
                  onCheckedChange={(v) => patch({ availableToday: v })}
                  aria-label="Free today"
                />
              </label>
</div></section>            </>
          )}

          {step === 3 && (
            <>
              <section className="worker-setup-section"><h3>Your numbers</h3><div className="worker-setup-section-body">              <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
                <label className="grid gap-1 text-sm font-medium">
                  <span>Mobile number <span className="text-destructive">*</span></span>
                  <div className="phone-input">
                    <span>+91</span>
                    <Input
                      inputMode="numeric"
                      value={form.contact.phone}
                      onChange={(e) =>
                        patch({ contact: { ...form.contact, phone: digitsOnly(e.target.value) } })
                      }
                      aria-invalid={Boolean(errors["phone"])}
                      autoComplete="tel-national"
                    />
                  </div>
                  {err("phone")}
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  <span>WhatsApp number <span className="text-destructive">*</span></span>
                  <div className="phone-input">
                    <span>+91</span>
                    <Input
                      inputMode="numeric"
                      value={form.contact.whatsapp}
                      onChange={(e) =>
                        patch({
                          contact: { ...form.contact, whatsapp: digitsOnly(e.target.value) },
                        })
                      }
                      aria-invalid={Boolean(errors["whatsapp"])}
                    />
                  </div>
                  {err("whatsapp")}
                </label>
              </div>
</div></section>              <section className="worker-setup-section"><h3>Contact preferences</h3><div className="worker-setup-section-body">              <fieldset className="grid gap-2">
                <legend className="mb-1 text-sm font-medium">
                  How customers can reach you after they pay (the in-app chat is always on)
                </legend>
                {(
                  [
                    ["allowCall", "Phone call", "Customers can call after a booking."],
                    ["allowWhatsapp", "WhatsApp", "Customers can message you after a booking."],
                  ] as const
                ).map(([k, label, description]) => (
                  <label key={k} className="worker-setup-toggle-row">
                    <span><strong>{label}</strong><small>{description}</small></span>
                    <Switch
                      checked={form.contact[k]}
                      onCheckedChange={(v) => patch({ contact: { ...form.contact, [k]: v } })}
                      aria-label={label}
                    />
                  </label>
                ))}
                <p className="text-xs text-muted-foreground">
                  Your number stays hidden until you accept a booking.
                </p>
              </fieldset>
</div></section>              <section className="worker-setup-section"><h3>Social profiles</h3><div className="worker-setup-section-body">              {optionalIsOpen("social", form.contact.instagram || form.contact.facebook) ? <div data-worker-field="instagram" className={`social-lock ${pro ? "" : "is-locked"}`}>
                <div className="social-lock-head">
                  <strong>Instagram and Facebook</strong>
                  {pro ? (
                    <span className="pro-mark">Pro</span>
                  ) : (
                    <span className="lock-chip">
                      <Lock size={12} /> Pro only
                    </span>
                  )}
                </div>
                <label className="grid gap-1 text-sm font-medium">
                  Instagram <span className="worker-setup-optional-tag">Optional</span>{" "}
                  <span className="font-normal text-muted-foreground">username or link</span>
                  <Input
                    value={pro ? form.contact.instagram : ""}
                    maxLength={80}
                    placeholder="@yourname"
                    disabled={!pro}
                    onChange={(e) =>
                      patch({ contact: { ...form.contact, instagram: e.target.value } })
                    }
                    aria-invalid={Boolean(errors["instagram"])}
                  />
                  {err("instagram")}
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  Facebook <span className="worker-setup-optional-tag">Optional</span>{" "}
                  <span className="font-normal text-muted-foreground">page name or link</span>
                  <Input
                    value={pro ? form.contact.facebook : ""}
                    maxLength={80}
                    placeholder="facebook.com/yourpage"
                    disabled={!pro}
                    onChange={(e) =>
                      patch({ contact: { ...form.contact, facebook: e.target.value } })
                    }
                    aria-invalid={Boolean(errors["facebook"])}
                  />
                  {err("facebook")}
                </label>
                <p className="text-xs text-muted-foreground">
                  {pro
                    ? "Customers can open these before booking to see your work."
                    : "Get Pro or Premium to show your Instagram and Facebook on your profile."}
                </p>
              </div> : <button type="button" className="worker-setup-add-row" onClick={() => toggleOptional("social")}>+ Add Instagram or Facebook <span className="worker-setup-optional-tag">Optional</span></button>}
</div></section>            </>
          )}

          {step === 4 && (
            <>
              {idOnFile && state.verification && (
                <p className="rounded-lg bg-muted p-3 text-sm">
                  Government ID on file: <strong>{state.verification.idType} ending {state.verification.idLast4}</strong>. It cannot be changed
                  here. To change it, <Link to="/support" className="underline">contact support</Link>.
                </p>
              )}

              {state.verification?.status === "Rejected" && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Your previous ID check was not approved. Correct the details and submit a new ID photo and live selfie.</p>}
              {needsId && (
                <fieldset className="grid gap-3 rounded-lg border border-border p-3">
                  <legend className="px-1 text-sm font-semibold">Government ID (required)</legend>
                  <p className="text-xs text-muted-foreground">
                    Add your ID number and a clear front photo. Only our verification team can see it.
                    Your verified tick appears after approval.
                  </p>
                  <IdFields
                    idType={idType}
                    onIdType={(value) => { setIdType(value); setIdNumber(""); setIdImage(""); setErrors((current) => { const next = { ...current }; delete next["idNumber"]; delete next["idImage"]; return next; }); invalidateStep(4); }}
                    idNumber={idNumber}
                    onIdNumber={(value) => { setIdNumber(value); setErrors((current) => { const next = { ...current }; delete next["idNumber"]; return next; }); invalidateStep(4); }}
                    image={idImage}
                    onImage={(value) => { setIdImage(value); setErrors((current) => { const next = { ...current }; delete next["idImage"]; return next; }); invalidateStep(4); }}
                    numberError={errors["idNumber"]}
                    imageError={errors["idImage"]}
                    selfie={liveSelfie}
                    onSelfie={(value) => { setLiveSelfie(value); setErrors((current) => { const next = { ...current }; delete next["liveSelfie"]; return next; }); invalidateStep(4); }}
                    selfieConsent={selfieConsent}
                    onSelfieConsent={(value) => { setSelfieConsent(value); setErrors((current) => { const next = { ...current }; delete next["selfieConsent"]; return next; }); invalidateStep(4); }}
                    selfieError={errors["liveSelfie"]}
                    consentError={errors["selfieConsent"]}
                  />
                  <p className="text-xs text-muted-foreground">
                    Name on the ID must be the same as the name above ({form.name.trim() || "your name"}).{" "}
                    <strong>If your ID check is rejected, you can submit a corrected ID and new selfie.</strong>
                  </p>
                </fieldset>
              )}
              <section className="worker-setup-section"><h3>Profile photo</h3><div className="worker-setup-section-body">              <div data-worker-field="photo">
                <p className="mb-2 text-sm font-medium">
                  Your photo{" "}
                  <span className="text-destructive">*</span> <span className="font-normal text-muted-foreground">
                    {storageOn ? "required · a clear face photo" : "required · a clear face photo"}
                  </span>
                </p>
                <div className="flex items-center gap-4">
                  {form.photo ? (
                    <img
                      loading="lazy"
                      decoding="async"
                      src={form.photo}
                      alt="Your profile"
                      className="h-20 w-20 rounded-full object-cover"
                    />
                  ) : (
                    <span className="grid h-20 w-20 place-items-center rounded-full bg-muted text-muted-foreground">
                      <Camera />
                    </span>
                  )}
                  <div className="flex gap-2">
                    <input
                      ref={photoRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                       className="sr-only"
                      id="photo-input"
                      onChange={(e) => addPhoto(e.target.files, "profile")}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => photoRef.current?.click()}
                    >
                      <Camera size={14} /> {form.photo ? "Change" : "Add photo"}
                    </Button>
                    {form.photo && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => patch({ photo: "" })}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
                {busy && (
                  <p className="mt-2 text-xs text-muted-foreground">Uploading your photo…</p>
                )}
                {err("photo")}
              </div>
</div></section>              <section className="worker-setup-section"><h3>Work photos <span className="worker-setup-optional-tag">Optional</span></h3><div className="worker-setup-section-body">              <div data-worker-field="portfolio">
                <p className="mb-2 text-sm font-medium">
                  Photos of your work <span className="worker-setup-optional-tag">Optional</span>{" "}
                  <span className="font-normal text-muted-foreground">
                    {form.portfolio.length} of {photoLimit}
                    {pro ? " (Premium)" : ""}
                  </span>
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {form.portfolio.map((src, i) => (
                    <div key={i} className="relative">
                      <img
                        src={src}
                        alt={`Work ${i + 1}`}
                        className="aspect-square w-full rounded-lg object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`Remove work photo ${i + 1}`}
                        className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white"
                        onClick={() =>
                          patch({ portfolio: form.portfolio.filter((_, j) => j !== i) })
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  {form.portfolio.length < photoLimit && (
                    <>
                      <input
                        ref={workRef}
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => addPhoto(e.target.files, "work")}
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => workRef.current?.click()}
                        className="grid aspect-square place-items-center rounded-lg border-2 border-dashed border-border text-xs text-muted-foreground hover:bg-muted/50"
                      >
                        <span className="grid justify-items-center gap-1">
                          <ImagePlus size={20} /> Add
                        </span>
                      </button>
                    </>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Photos are shrunk on your phone and location data is removed before saving.
                  {!pro &&
                    ` Pro workmen can show ${workPhotoLimit({ proUntil: "2999-01-01" })} photos.`}
                </p>
                {err("portfolio")}
              </div>
</div></section>            </>
          )}

          {step === 5 && (
            <>
              <section className="worker-review-hero">
                <div className="worker-review-art">
                  <Illustration name="worker-handshake" className="worker-review-image" eager />
                  <span className="worker-review-orbit worker-review-orbit-one" aria-hidden="true" />
                  <span className="worker-review-orbit worker-review-orbit-two" aria-hidden="true" />
                  <span className="worker-review-floating-badge"><Check size={14} /> Profile ready to review</span>
                </div>
                <div className="worker-review-copy">
                  <span className="worker-review-kicker">FINAL STEP · YOUR PROFILE</span>
                  <h2>You're almost ready to get discovered.</h2>
                  <p>Take a quick look at your details. A complete profile helps customers feel confident choosing you for their next job.</p>
                  <div className="worker-review-stat-row">
                    <div><strong>{completeness}%</strong><span>Profile strength</span></div>
                    <div><strong>{form.portfolio.length + (form.photo ? 1 : 0)}</strong><span>Photos added</span></div>
                    <div><strong>{form.skills.length}</strong><span>Skills listed</span></div>
                  </div>
                </div>
              </section>
              <div className="worker-review-summary">
                <div className="worker-review-summary-title">Profile snapshot</div>
                <div className="worker-review-person">
                  {form.photo ? <img src={form.photo} alt="" /> : <span className="worker-review-avatar">{form.name.trim().slice(0,1).toUpperCase() || "W"}</span>}
                  <div><strong>{form.name || "Your name"}</strong><span>{trade?.label || form.trade} · {form.experienceYears} yrs experience</span><small>{[form.area, form.city].filter(Boolean).join(", ") || "Add your work location"}</small></div>
                </div>
                <div className="worker-review-tags">{form.skills.slice(0,6).map((s)=><span key={s}>{s}</span>)}</div>
                <div className="worker-review-summary-grid">
                  <div className="worker-review-price-item"><span>Starting price</span><strong>{formatINR(Number(form.priceText) || 0)}</strong></div>
                  <div className="worker-review-price-item"><span>Visit charge</span><strong>{formatINR(visitCharge({ rating: me?.rating ?? 0, reviews: me?.reviews ?? 0, jobsDone: me?.jobsDone ?? 0, failedJobs: me?.failedJobs ?? 0, visitFee: form.visitFeeText ? Number(form.visitFeeText) : undefined }))}</strong><small>First 3 confirmed arrivals free</small></div>
                  <div><span>Availability</span><strong>{form.workingDays} · {form.hours}</strong></div>
                  <div><span>Travel</span><strong>{form.travel.mode === "local" ? "Your city" : form.travel.mode === "nearby" ? "Nearby cities" : "All India (big jobs)"}</strong></div>
                </div>
              </div>
              <section className="worker-setup-section"><h3>Booking notifications <span className="worker-setup-optional-tag">Optional</span></h3><div className="worker-setup-section-body">              <div className="worker-review-notify">
              <div>
                <p className="mb-2 text-sm font-medium">
                  How should we tell you about a new booking?
                </p>
                <p className="mb-2 text-xs text-muted-foreground">
                  Pick all that suit you. The app does not need to be open.
                </p>
                {(
                  [
                    ["push", "Phone alert (install SaaraKaam on your home screen)", "Free"],
                    ["whatsapp", "WhatsApp message", "Free"],
                    ["telegram", "Telegram message", "Free"],
                    ["sms", "SMS", "Backup if you do not answer"],
                  ] as const
                ).map(([k, label, tag]) => (
                  <label
                    key={k}
                    className="mb-1.5 flex items-center justify-between gap-3 rounded-lg border border-border p-2.5 text-sm"
                  >
                    <span>
                      {label} <small className="text-muted-foreground">· {tag}</small>
                    </span>
                    <Switch
                      checked={form.notify[k]}
                      onCheckedChange={(v) => patch({ notify: { ...form.notify, [k]: v } })}
                      aria-label={label}
                    />
                  </label>
                ))}
              </div>
              </div>
</div></section>              <section className="worker-setup-section"><h3>Final checks</h3><div className="worker-setup-section-body">              <div className="worker-review-checklist">
                <div className="worker-review-checklist-heading"><strong>Profile quality check</strong><span>{profileChecks(preview).filter(c=>c.done).length}/{profileChecks(preview).length} complete</span></div>
                <div>
                <p className="mb-1.5 text-sm font-medium">Profile strength: {completeness}%</p>
                <ul className="mt-2 grid gap-1 text-xs text-muted-foreground">
                  {profileChecks(preview)
                    .filter((c) => !c.done)
                    .map((c) => (
                      <li key={c.key}>
                        • {c.label}: {c.hint}
                      </li>
                    ))}
                </ul>
                </div>
              </div>
<label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={agree}
                  onChange={(e) => { setAgree(e.target.checked); invalidateStep(5); }}
                  aria-invalid={Boolean(errors["agree"])}
                />
                <span>
                  I confirm the details are true. I agree to a verification call, to arrive on time,
                  and not to ask customers to pay outside SaaraKaam.
                </span>
              </label>
              {err("agree")}
              </div></section>
            </>
          )}

          <div className="worker-setup-actions flex justify-between gap-2 border-t border-border pt-4">
            {step > 0 && (
            <Button
              type="button"
              variant="ghost"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              Back
            </Button>
            )}
            <Button type="submit" disabled={busy} className="worker-setup-next">
              {step === STEPS.length - 1 ? (me ? "Save profile" : "Submit for review") : "Next"}{" "}
              <ArrowRight size={14} />
            </Button>
          </div>
        </form>

        <aside className="worker-setup-preview grid content-start gap-3">
          <p className="text-sm font-semibold">How customers will see you</p>
          <WorkerCard worker={preview} ctx={{ city: form.city, area: form.area }} />
          <p className="text-xs text-muted-foreground">
            New profiles are checked by the SaaraKaam team, usually within a day. Verified workers
            rank higher.
          </p>
        </aside>
      </div>
      </div>
    </PageFrame>
  );
}
