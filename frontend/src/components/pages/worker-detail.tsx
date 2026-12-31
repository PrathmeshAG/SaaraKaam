import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  BriefcaseBusiness,
  IndianRupee,
  X,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Check,
  Clock3,
  Copy,
  ChevronLeft,
  ChevronRight,
  Languages,
  LocateFixed,
  MessageCircle,
  Plane,
  Star,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageFrame } from "@/components/sabkaam-shell";
import "./worker-profile-redesign.css";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { BookingForm } from "@/components/workers/booking-form";
import { PlanBadge, RatingBadge, SocialLinks, WorkerAvatar } from "@/components/workers/worker-ui";
import { api, apiEnabled } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import { canBook } from "@/lib/session";
import { useCategories } from "@/lib/use-categories";
import { bestMapsLink, areasOf, CITY_NAMES, isSafeMapsUrl, mapsPinUrl } from "@/lib/geo";
import { readBrowseLocation } from "@/lib/browse-location";
import { workerIdCandidates, workerProfilePath } from "@/lib/worker-seo";
import { matchContext } from "@/lib/match-context";
import { bookingQuote } from "@/lib/payments";
import { formatINR, isValidBudget } from "@/lib/sabkaam";
import { availabilityText } from "@/lib/schedule";
import {
  isFreeVisit,
  visitCharge,
  isNewWorker,
  isPro,
  workPhotoLimit,
  profilePercent,
  sampleReviews,
  serveability,
  tradeOf,
  travelLabel,
  startFrom,
  type Worker,
} from "@/lib/workers";
import { EmptyState, ReportButton, StatusChip } from "./shared";

export function WorkerDetailPage({
  workerId,
  again,
  urgent = false,
  initialWorker,
}: {
  workerId: string;
  initialWorker?: Worker | undefined;
  again?: string | undefined;
  urgent?: boolean | undefined;
}) {
  const { state, workers, openConversation } = useDemoState();
  const { categories } = useCategories();
  const navigate = useNavigate();
  const candidates = workerIdCandidates(workerId);
  const [remoteWorker, setRemoteWorker] = useState<Worker | undefined>(undefined);
  const [remoteIsOwner, setRemoteIsOwner] = useState(false);
  const [profileResolved, setProfileResolved] = useState(Boolean(initialWorker) || !apiEnabled);
  useEffect(() => {
    if (!apiEnabled) return;
    const id = candidates[0];
    if (!id) {
      setProfileResolved(true);
      return;
    }
    let cancelled = false;
    api<{ worker: Worker; isOwner?: boolean }>(`/workers/${encodeURIComponent(id)}`)
      .then((result) => {
        if (cancelled) return;
        setRemoteWorker(result.worker);
        setRemoteIsOwner(result.isOwner === true);
      })
      .catch(() => {
        // The server deliberately returns 404 for a non-Live profile viewed by anyone but its owner.
      })
      .finally(() => {
        if (!cancelled) setProfileResolved(true);
      });
    return () => { cancelled = true; };
  }, [workerId]);
  const worker = initialWorker ?? remoteWorker ?? state.workers.find((w) => candidates.includes(w.id));
  const mine = remoteIsOwner || worker?.ownerId === "u-you";

  const serviceCategory = worker ? categories.find((item) => item.slug === worker.trade) : undefined;
  const trade = worker ? (tradeOf(serviceCategory?.pricingLike ?? worker.trade) ?? { label: serviceCategory?.name ?? worker.trade, unit: "per visit", tone: "mint", art: "store", blurb: serviceCategory?.subtitle ?? "" }) : undefined;
  const from = worker ? (startFrom(worker) ?? worker.price) : null;
  const [now, setNow] = useState<Date | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  useEffect(() => setNow(new Date()), []);
  // The sticky Book bar is only needed while the booking form is out of sight.
  const [panelInView, setPanelInView] = useState(false);
  const [bookingSheetOpen, setBookingSheetOpen] = useState(false);
  useEffect(() => {
    const el = document.getElementById("book-panel");
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setPanelInView(Boolean(e?.isIntersecting)), {
      threshold: 0.05,
    });
    io.observe(el);
    return () => io.disconnect();
  });
  const unlocked = state.bookings.some(
    (b) => b.workerId === worker?.id && (b.status === "Confirmed" || b.status === "Completed"),
  );
  const here = matchContext(readBrowseLocation());
  const similar = worker
    ? workers
        .filter(
          (w) =>
            w.id !== worker.id &&
            w.trade === worker.trade &&
            serveability(w, here.city, 0, here.area).kind === "local",
        )
        .slice(0, 2)
    : [];

  if (apiEnabled && !profileResolved && (!worker || worker.status !== "Live"))
    return (
      <PageFrame title="Loading profile">
        <p role="status" className="text-sm text-muted-foreground">Loading profile…</p>
      </PageFrame>
    );

  if (!worker || (worker.status !== "Live" && !mine))
    return (
      <PageFrame title="Workman not found">
        <EmptyState
          title="We couldn’t find that profile."
          text="It may have been removed or is waiting for review."
          action={
            <Button asChild>
              <Link to="/workers">Browse workers</Link>
            </Button>
          }
        />
      </PageFrame>
    );

  const message = () => {
    const id = openConversation(
      worker.name,
      `${trade?.label ?? "Worker"} · ${worker.city}`,
      trade?.label ?? "Booking",
      worker.ownerId,
    );
    navigate({ to: "/messages", search: { c: id } });
  };

  const first = worker.name.split(" ")[0];

  // Urgent booking: no worker profile at all. The person only fills the work, address and pin; the server then asks the
  // best available workers together and the first one to accept gets the job. This worker is only the form's starting point.
  if (urgent && !mine)
    return (
      <PageFrame
        eyebrow="Urgent booking"
        title={`Urgent ${trade?.label.toLowerCase() ?? "booking"}`}
        description="Tell us the work and where to come. We ask the best available workers near you at once. The first one to accept gets the job."
        action={
          <Button asChild variant="outline">
            <Link to="/workers" search={{ trade: worker.trade }}>
              <ArrowLeft size={15} /> Back
            </Link>
          </Button>
        }
      >
        {!canBook(state.signedIn) ? (
          <div className="application-note">
            <strong>Sign in to book</strong>
            <p>We use your mobile number so the worker who accepts can reach you.</p>
            <Button asChild>
              <Link to="/welcome" search={{ next: `${workerProfilePath(worker)}?urgent=true` }}>
                Sign in with mobile <ArrowRight size={14} />
              </Link>
            </Button>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl">
            <BookingForm
              worker={worker}
              again={again}
              urgentMode
              anonymous
            />
          </div>
        )}
      </PageFrame>
    );

  return (
    <PageFrame
      eyebrow={trade?.label ?? "Worker"}
      title={worker.name}
      description={[worker.area, worker.city].filter(Boolean).join(", ") || "Location not specified"}
    >
      <div className="wp-redesign">
      {worker.status !== "Live" && (
        <div className="inline-alert" role="status">
          Only you can see this workman profile. Status: <StatusChip status={worker.status} />
          {worker.reason && ` ${worker.reason}`}
        </div>
      )}
      <div className="worker-profile-layout">
        <div className="worker-profile-back">
          <Link to="/workers" search={{ trade: worker.trade }}>
            <ArrowLeft size={16} /> Back to All {trade?.label.toLowerCase()}
          </Link>
        </div>
        <div className="detail-grid worker-profile-grid">
        <div className="detail-main worker-profile-main">
          <section className="detail-section wd-head">
            <div className="wd-head-top">
              <WorkerAvatar worker={worker} size={84} />
              <div className="wd-head-id">
                <h2>{worker.name}</h2>
                <p className="worker-profile-subtitle">{[trade?.label, worker.area, worker.city].filter(Boolean).join(" · ")}</p>
                <div className="wd-badges">
                  {worker.verified && (
                    <span className="verified-mark">
                      <BadgeCheck size={14} /> ID verified
                    </span>
                  )}
                  <PlanBadge worker={worker} />
                  {isNewWorker(worker) && <span className="new-mark">New on SaaraKaam</span>}
                </div>
                <RatingBadge worker={worker} />
              </div>
            </div>
            {!mine && (
              <Button variant="outline" size="sm" onClick={message} className="wd-msg">
                <MessageCircle size={14} /> Message {first}
              </Button>
            )}
            </section>

          <section className="detail-section worker-profile-card worker-profile-stats">
            <dl className="wd-stats">
              <div>
                <dt><BriefcaseBusiness size={13} /> Jobs done</dt>
                <dd>{worker.jobsDone}</dd>
              </div>
              <div>
                <dt><CalendarDays size={13} /> Experience</dt>
                <dd>{worker.experienceYears} yrs</dd>
              </div>
              {from !== null && from > 0 && (
                <div>
                  <dt><IndianRupee size={13} /> Starting price</dt>
                  <dd>{formatINR(from)}</dd>
                </div>
              )}
              <div>
                <dt><Clock3 size={13} /> Replies in</dt>
                <dd>~{worker.responseMins} min</dd>
              </div>
              <div>
                <dt><LocateFixed size={13} /> Visit</dt>
                <dd>
                  {isFreeVisit(worker, state.adminSettings.newWorkerVisits)
                    ? "Free"
                    : formatINR(visitCharge(worker))}
                </dd>
              </div>
            </dl>
          </section>

          {(worker.bio || worker.headline || worker.skills.length > 0) && <section className="detail-section">
            <h3>About {first}</h3>
            {(worker.bio || worker.headline) && <p>{worker.bio || worker.headline}</p>}
            {worker.skills.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">
              {worker.skills.map((s) => (
                <span key={s} className="skill-chip">
                  {s}
                </span>
              ))}
            </div>}
          </section>}

          {(worker.workingDays || worker.hours || now || worker.travel.localRadiusKm > 0 || worker.languages.length > 0) && <section className="detail-section worker-profile-card worker-profile-info">
            <dl className="mt-1 grid gap-3 text-sm sm:grid-cols-3">
              {worker.workingDays && <div><dt className="text-xs text-muted-foreground">Working days</dt><dd className="font-semibold">{worker.workingDays}</dd></div>}
              {worker.hours && <div><dt className="text-xs text-muted-foreground">Hours</dt><dd className="font-semibold">{worker.hours}</dd></div>}
              {now && <div><dt className="text-xs text-muted-foreground">Availability</dt><dd className="font-semibold">{availabilityText(worker, now)}</dd></div>}
              {worker.travel.localRadiusKm > 0 && <div><dt className="text-xs text-muted-foreground">Work radius</dt><dd className="font-semibold">Within {worker.travel.localRadiusKm} km of home</dd></div>}
              {worker.languages.length > 0 && <div><dt className="flex items-center gap-1 text-xs text-muted-foreground"><Languages size={12} /> Languages</dt><dd className="font-semibold">{worker.languages.join(", ")}</dd></div>}
            </dl>
          </section>}

          <section className="detail-section worker-profile-card worker-profile-where">
            <h3>Where {first} works</h3>
            <div className="flex items-start gap-3 rounded-lg bg-muted/50 p-3 text-sm">
              <Plane size={18} className="mt-0.5 shrink-0 text-sky-700" />
              <div>
                <strong>{travelLabel(worker.travel)}</strong>
                <p className="mt-0.5 text-muted-foreground">
                  {(worker.area || worker.city) && <>Based in {[worker.area, worker.city].filter(Boolean).join(", ")}. </>}
                  {worker.travel.localRadiusKm > 0 && <>Goes up to {worker.travel.localRadiusKm} km inside {worker.city}. </>}
                  {worker.travel.mode !== "local" &&
                    `For other cities, takes orders of ${formatINR(worker.travel.minOutstationOrder)} or more${
                      worker.travel.mode === "nearby" ? ` within ${worker.travel.maxTripKm} km` : ""
                    }.`}
                  {worker.travel.outstationNote && ` ${worker.travel.outstationNote}`}
                </p>
              </div>
            </div>
          </section>

          {(worker.portfolio.length > 0 || (isPro(worker) && (worker.contact.instagram || worker.contact.facebook))) && <section className="detail-section worker-profile-card">
            <h3>Work and portfolio</h3>
            {worker.portfolio.length > 0 && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {worker.portfolio.slice(0, workPhotoLimit(worker)).map((src, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setLightboxIndex(i)}
                    className="group relative block overflow-hidden rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    aria-label={`View work photo ${i + 1} of ${Math.min(worker.portfolio.length, workPhotoLimit(worker))}`}
                  >
                    <img
                      src={src}
                      alt={`${worker.name} work ${i + 1}`}
                      loading="lazy"
                      className="aspect-square w-full rounded-xl object-cover transition-transform duration-200 group-hover:scale-[1.035]"
                    />
                    <span className="pointer-events-none absolute inset-0 flex items-end justify-end bg-gradient-to-t from-black/45 via-transparent to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                      <span className="rounded-full bg-black/45 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">View photo ↗</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {isPro(worker) && (
              <div className="mt-3">
                <p className="mb-2 text-sm text-muted-foreground">
                  See more of {first}&rsquo;s work before you book:
                </p>
                <SocialLinks worker={worker} />
              </div>
            )}
          </section>}

          <Dialog open={lightboxIndex !== null} onOpenChange={(open) => !open && setLightboxIndex(null)}>
            <DialogContent className="w-[calc(100%-24px)] max-w-4xl overflow-hidden rounded-2xl border-white/15 bg-[#0b1725] p-3 text-white shadow-[0_30px_90px_rgba(0,0,0,.55)] sm:p-5">
              <DialogTitle className="pr-10 text-sm font-semibold text-white">Work portfolio</DialogTitle>
              <DialogDescription className="text-xs text-white/65">
                {lightboxIndex !== null ? `Photo ${lightboxIndex + 1} of ${Math.min(worker.portfolio.length, workPhotoLimit(worker))}` : "View photo"}
              </DialogDescription>
              {lightboxIndex !== null && (
                <div className="relative mt-1 grid place-items-center">
                  <img src={worker.portfolio.slice(0, workPhotoLimit(worker))[lightboxIndex]} alt={`${worker.name} portfolio photo ${lightboxIndex + 1}`} className="max-h-[72vh] w-full rounded-xl object-contain" />
                  {worker.portfolio.slice(0, workPhotoLimit(worker)).length > 1 && (
                    <>
                      <button type="button" onClick={() => setLightboxIndex((i) => i === null ? 0 : (i - 1 + Math.min(worker.portfolio.length, workPhotoLimit(worker))) % Math.min(worker.portfolio.length, workPhotoLimit(worker)))} className="absolute left-2 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur hover:bg-black/75" aria-label="Previous photo"><ChevronLeft size={22}/></button>
                      <button type="button" onClick={() => setLightboxIndex((i) => i === null ? 0 : (i + 1) % Math.min(worker.portfolio.length, workPhotoLimit(worker)))} className="absolute right-2 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur hover:bg-black/75" aria-label="Next photo"><ChevronRight size={22}/></button>
                    </>
                  )}
                </div>
              )}
              <p className="px-1 text-center text-xs text-white/55">Tap outside or press Esc to close</p>
            </DialogContent>
          </Dialog>

          <div className="worker-profile-card"><WorkerReviews worker={worker} /></div>

          <div className="detail-tools">
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  toast.success("Link copied");
                } catch {
                  toast("Copy the address from your browser bar");
                }
              }}
            >
              <Copy size={14} /> Copy link
            </Button>
            {!mine && (
              <ReportButton targetType="Worker" targetId={worker.id} targetName={worker.name} />
            )}
          </div>

          {similar.length > 0 && (
            <section className="detail-section">
              <h3>Other {trade?.label.toLowerCase()}s near you</h3>
              <div className="grid gap-2">
                {similar.map((w) => (
                  <Link
                    key={w.id}
                    to="/workers/$workerId"
                    params={{ workerId: workerProfilePath(w).slice("/workers/".length) }}
                    className="flex items-center gap-3 rounded-lg border border-border p-2.5 hover:bg-muted/50"
                  >
                    <WorkerAvatar worker={w} size={38} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{w.name}</span>
                    <RatingBadge worker={w} />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        {bookingSheetOpen && <button type="button" className="worker-profile-backdrop" aria-label="Close booking" onClick={() => setBookingSheetOpen(false)} />}
        <aside className={`booking-panel worker-profile-booking ${bookingSheetOpen ? "is-open" : ""}`} id="book-panel">
          <button type="button" className="worker-profile-mobile-close" aria-label="Close booking" onClick={() => setBookingSheetOpen(false)}><X size={19} /></button>
          <span className="panel-kicker">Book {first}</span>
          {from !== null && from > 0 && <div className="service-price-large"><small className="block text-xs font-normal text-muted-foreground">Starting price</small>{formatINR(from)}</div>}
          <p className="text-xs text-muted-foreground">{from !== null && from > 0 ? "Indicative starting price. The worker will confirm the final amount; payment goes directly to the worker." : "Final price worker confirm karega."}</p>
          {mine ? (
            <div className="application-note">
              <strong>This is your own profile.</strong>
              <p>Profile strength {profilePercent(worker)}%. You cannot book yourself.</p>
              <Button asChild variant="outline">
                <Link to="/worker/setup">Edit profile</Link>
              </Button>
            </div>
          ) : !canBook(state.signedIn) ? (
            <div className="application-note">
              <strong>Sign in to book</strong>
              <p>We use your mobile number so {first} can reach you after accepting.</p>
              <Button asChild>
                <Link to="/welcome" search={{ next: `${workerProfilePath(worker)}${urgent ? "?urgent=true" : ""}` }}>
                  Sign in with mobile <ArrowRight size={14} />
                </Link>
              </Button>
            </div>
          ) : (
            <BookingForm
              worker={worker}
              again={again}
              urgentMode={urgent}
            />
          )}
          {unlocked && (
            <p className="mt-2 text-xs text-emerald-700">
              You have a confirmed booking with {first}. See it in Activity.
            </p>
          )}
        </aside>
        </div>
      <div
        className={`book-cta worker-profile-cta ${panelInView ? "is-hidden" : ""}`}
        role="region"
        aria-label="Book this workman"
      >
        <div className="book-cta-text">
          {from !== null && from > 0 ? <><strong>{formatINR(from)}</strong><span>Indicative starting price</span></> : <><strong>Book {first}</strong><span>Price confirmed before booking</span></>}
        </div>
        <Button
          size="lg"
          onClick={() => setBookingSheetOpen(true)}
        >
          Book Now <ArrowRight size={15} />
        </Button>
      </div>
      </div>
      </div>
    </PageFrame>
  );
}

type RealReview = {
  id: string;
  name: string;
  rating: number;
  text: string;
  at: string;
  service: string;
};

/** Real customer reviews when there is a backend; clearly labelled invented ones only in the demo. */
function WorkerReviews({ worker }: { worker: Worker }) {
  const [real, setReal] = useState<RealReview[] | null>(null);
  // Three reviews first; each tap on "Show more" adds three.
  const [count, setCount] = useState(3);
  useEffect(() => {
    if (!apiEnabled) return;
    let live = true;
    api<{ reviews: RealReview[] }>(`/workers/${encodeURIComponent(worker.id)}/reviews`)
      .then((r) => live && setReal(r.reviews))
      .catch(() => live && setReal([]));
    return () => {
      live = false;
    };
  }, [worker.id]);
  const demo = useMemo(
    () => sampleReviews(worker.id, worker.rating || 4.6),
    [worker.id, worker.rating],
  );
  const shown = apiEnabled
    ? (real ?? []).map((r) => ({
        id: r.id,
        rating: r.rating,
        text: r.text,
        name: r.name,
        when: new Date(r.at).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        sample: false,
      }))
    : worker.reviews === 0
      ? []
      : demo.map((r) => ({ ...r, sample: true }));
  return (
    <section className="detail-section">
      <h3>Reviews</h3>
      {apiEnabled && real === null ? (
        <p className="text-sm text-muted-foreground">Loading reviews…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">No reviews yet. Be the first customer.</p>
      ) : (
        <div className="grid gap-3">
          {shown.slice(0, count).map((r) => (
            <div key={r.id} className="review-quote">
              <div>
                <span className="rating">
                  <Star size={13} fill="currentColor" /> {r.rating.toFixed(1)}
                </span>
                {r.sample && <span className="review-demo">Sample review</span>}
              </div>
              {r.text && <p>“{r.text}”</p>}
              <small>
                {r.name} · {r.when}
              </small>
            </div>
          ))}
          {shown.length > count && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() => setCount((n) => n + 3)}
            >
              Show {Math.min(3, shown.length - count)} more review
              {shown.length - count === 1 ? "" : "s"}
              <span className="text-muted-foreground">
                ({count} of {shown.length})
              </span>
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
