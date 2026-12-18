import { recommendWorkers } from "@/lib/recommend";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  ChevronRight,
  HandCoins,
  HardHat,
  KeyRound,
  MapPin,
  Search,
  ShieldCheck,
  Store,
  Wrench,
  Home as HomeIcon,
  Compass,
  Bell,
  Heart,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useDemoState } from "@/lib/demo-state";
import { SectionHeading, openHeaderLocationPicker } from "@/components/sabkaam-shell";
import { WorkerCard } from "@/components/workers/worker-ui";
import { sortWorkers, tradeOf } from "@/lib/workers";
import { useCategories, type ServiceCategory } from "@/lib/use-categories";
import { getServiceUrl, useBrowseLocation } from "@/lib/browse-location";
import { matchContext } from "@/lib/match-context";
import { HOME_IMAGE_PATHS } from "@/lib/home-images";
import "./home-redesign.css";


const slides = [
  {
    title: "Pay only after the workman accepts",
    description: "Send a request first. Pay the visit charge only when your workman says yes.",
    image: HOME_IMAGE_PATHS.banner1,
    video: "/videos/promise-smartphone.mp4",
    poster: "/videos/promise-smartphone.webp",
    alt: "A customer and local service professional confirming a visit",
    icon: HandCoins,
    tone: "mint",
  },
  {
    title: "ID-checked workmen",
    description: "Profiles are reviewed before workmen can receive customer bookings.",
    image: HOME_IMAGE_PATHS.banner2,
    video: "/videos/promise-cleaning.mp4",
    poster: "/videos/promise-cleaning.webp",
    alt: "Verified workman profile and identity check",
    icon: ShieldCheck,
    tone: "blue",
  },
  {
    title: "Visit code se safety",
    description: "Share your visit code only when the workman reaches your doorstep.",
    image: HOME_IMAGE_PATHS.banner3,
    video: "/videos/promise-makeup.mp4",
    poster: "/videos/promise-makeup.webp",
    alt: "A confirmed service booking with a secure visit code",
    icon: KeyRound,
    tone: "warm",
  },
] as const;

function HomeImage({
  slug,
  alt,
  className = "",
  eager = false,
  width = 640,
  height = 480,
  fallback: FallbackIcon = Wrench,
}: {
  slug: keyof typeof HOME_IMAGE_PATHS;
  alt: string;
  className?: string;
  eager?: boolean;
  width?: number;
  height?: number;
  fallback?: LucideIcon;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <span className={`home-image-frame ${loaded ? "is-loaded" : ""} ${failed ? "is-failed" : ""} ${className}`}>
      {!loaded && !failed && <span className="home-image-skeleton" aria-hidden="true" />}
      {failed ? (
        <span className="home-image-fallback" aria-label={alt}>
          <FallbackIcon aria-hidden="true" />
        </span>
      ) : (
        <img
          src={HOME_IMAGE_PATHS[slug]}
          alt={alt}
          width={width}
          height={height}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

function TrustBanner() {
  const [active, setActive] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (!("IntersectionObserver" in window)) {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.15 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const sync = () => setPageVisible(document.visibilityState === "visible");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useEffect(() => {
    setVideoReady(false);
    setVideoFailed(false);
  }, [active]);

  // Reduced-motion preferences may pause carousel motion, but must never replace
  // the requested video with its old image poster.
  const canPlay = inView && pageVisible && !videoFailed;
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!canPlay) {
      video.pause();
      return;
    }
    video.currentTime = 0;
    video.play().catch(() => {});
    return () => video.pause();
  }, [active, canPlay, videoFailed]);

  useEffect(() => {
    if (reducedMotion || paused || !inView || !pageVisible) return;
    const timer = window.setTimeout(() => setActive((current) => (current + 1) % slides.length), 5500);
    return () => window.clearTimeout(timer);
  }, [active, paused, reducedMotion, inView, pageVisible]);

  const move = (direction: number) => setActive((current) => (current + direction + slides.length) % slides.length);
  const slide = slides[active]!;
  const SlideIcon = slide.icon;

  return (
    <section
      ref={sectionRef}
      className={`home-promo home-promo-${slide.tone}`}
      aria-label="SaaraKaam service promises"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
      onTouchStart={(event) => {
        setPaused(true);
        setTouchStart(event.changedTouches[0]?.clientX ?? null);
      }}
      onTouchEnd={(event) => {
        const end = event.changedTouches[0]?.clientX;
        if (touchStart !== null && end !== undefined && Math.abs(end - touchStart) > 42) move(end < touchStart ? 1 : -1);
        setTouchStart(null);
        setPaused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") { event.preventDefault(); move(1); }
        if (event.key === "ArrowLeft") { event.preventDefault(); move(-1); }
      }}
      tabIndex={0}
    >
      <div className="home-promo-copy" key={`copy-${active}`}>
        <span className="home-promo-kicker"><span /> THE SAARAKAAM PROMISE</span>
        <div className="home-promo-icon"><SlideIcon size={22} aria-hidden="true" /></div>
        <h2>{slide.title}</h2>
        <p>{slide.description}</p>
        <div className="home-promo-controls">
          <button type="button" className="home-promo-arrow" onClick={() => move(-1)} aria-label="Previous slide">‹</button>
          <div className="home-promo-dots" role="group" aria-label="Choose banner slide">
            {slides.map((item, index) => (
              <button
                type="button"
                key={item.title}
                className={index === active ? "is-active" : ""}
                onClick={() => setActive(index)}
                aria-label={`Show slide ${index + 1}: ${item.title}`}
                aria-current={index === active ? "true" : undefined}
              />
            ))}
          </div>
          <button type="button" className="home-promo-arrow" onClick={() => move(1)} aria-label="Next slide">›</button>
        </div>
      </div>
      <div className="home-promo-art" key={`media-${active}`}>
        <div className={`home-promo-video-shell ${videoReady && !videoFailed ? "is-video-ready" : ""} ${videoFailed ? "is-video-failed" : ""}`}>
          {!videoFailed ? (
            <video
              ref={videoRef}
              autoPlay
              className="home-promo-video"
              poster={slide.poster}
              muted
              loop
              playsInline
              preload={active === 0 ? "auto" : "none"}
              aria-label={slide.alt}
              onLoadedData={() => setVideoReady(true)}
              onCanPlay={() => setVideoReady(true)}
              onPlaying={() => setVideoReady(true)}
              onError={() => setVideoFailed(true)}
            >
              <source src={slide.video} type="video/mp4" />
            </video>
          ) : (
            <span className="home-promo-video-error" role="img" aria-label={`Video unavailable: ${slide.alt}`} />
          )}
          <span className="home-promo-video-tint" aria-hidden="true" />
        </div>
        <span className="home-promo-orbit" aria-hidden="true" />
        <span className="home-promo-check"><Check size={18} aria-hidden="true" /></span>
      </div>
      <span
        key={`progress-${active}-${paused}-${inView}-${pageVisible}`}
        className="home-promo-progress"
        style={{ animationPlayState: paused || reducedMotion || !inView || !pageVisible ? "paused" : "running" }}
        aria-hidden="true"
      />
    </section>
  );
}

function TrustSafetyBanner() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches || !("IntersectionObserver" in window)) {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.18 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={sectionRef} className={`home-trust-banner ${isVisible ? "is-visible" : ""}`} aria-labelledby="home-trust-title">
      <div className="home-trust-banner-copy">
        <span className="home-trust-banner-eyebrow">Built around your peace of mind</span>
        <h2 id="home-trust-title">
          <span>A stranger at your door</span>
          <span>should never feel like a risk.</span>
        </h2>
        <p>SaaraKaam keeps you in control at every step, from acceptance to arrival.</p>
        <div className="home-trust-banner-chips" aria-label="Booking safety features">
          <span><ShieldCheck size={16} aria-hidden="true" />ID-checked workmen</span>
          <span><KeyRound size={16} aria-hidden="true" />Visit code safety</span>
          <span><HandCoins size={16} aria-hidden="true" />Pay after acceptance</span>
        </div>
        <Link to="/workers" search={{}} className="home-trust-banner-cta">Book now</Link>
      </div>
      <div className="home-trust-banner-image" aria-hidden="true">
        <img src="/img/safety-banner.webp" alt="" width={1200} height={400} loading="lazy" decoding="async" />
      </div>
    </section>
  );
}

function CategoryGrid({ browseCity, categories }: { browseCity: string; categories: ServiceCategory[] }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [hasEntered, setHasEntered] = useState(false);
  const visibleCategories = categories.slice(0, 12);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches || !("IntersectionObserver" in window)) {
      setHasEntered(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasEntered(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={sectionRef}
      data-reveal
      className="home-section home-category-section"
      aria-labelledby="home-categories-title"
    >
      <div className="home-category-heading">
        <div>
          <h2 id="home-categories-title">What do you need today?</h2>
          <p>Pick a trade, see ID-checked workmen near you</p>
        </div>
        <Link to="/workers" search={{}} className="home-category-all-link" onClick={(event) => { if (!browseCity) { event.preventDefault(); openHeaderLocationPicker(); } }}>
          All services <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
      <div className={`home-category-grid ${hasEntered ? "is-visible" : ""}`}>
        {visibleCategories.map((trade, index) => {
          const serviceUrl = getServiceUrl(trade.slug, browseCity);
          const pricing = tradeOf(trade.pricingLike ?? trade.slug) as { from?: number } | undefined;
          return (
          <Link
            key={trade.slug}
            to={serviceUrl ? "/$seoSlug" : "/workers"}
            {...(serviceUrl ? { params: { seoSlug: serviceUrl.slice(1) } } : { search: { trade: trade.slug } })}
            className="home-category-tile"
            onClick={(event) => { if (!browseCity) { event.preventDefault(); openHeaderLocationPicker(); } }}
            style={{ "--category-index": index } as React.CSSProperties}
          >
            <span className="home-category-media">
              <HomeImage
                slug={(trade.slug in HOME_IMAGE_PATHS ? trade.slug : "plumber") as keyof typeof HOME_IMAGE_PATHS}
                alt=""
                width={220}
                height={220}
                fallback={Wrench}
                className="home-category-image"
              />
              {(trade.imageUrl) && <img src={trade.imageUrl} alt="" loading="lazy" className="home-category-image" />}
            </span>
            <span className="home-category-name">{trade.name}</span>
            {typeof pricing?.from === "number" && <span className="home-category-price">From Rs {pricing.from.toLocaleString("en-IN")}</span>}
          </Link>
          );
        })}
        <Link to="/workers" search={{}} className="home-category-tile home-category-all" aria-label="View all services">
          <span className="home-category-media">
            <Compass size={34} aria-hidden="true" />
          </span>
          <span className="home-category-name">All services</span>
        </Link>
      </div>
    </section>
  );
}

function BookingPreview() {
  const [activeStep, setActiveStep] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) return;
    if (reducedMotion) {
      setActiveStep(4);
      return;
    }
    const timer = window.setInterval(() => {
      setActiveStep((current) => (current >= 4 ? 1 : current + 1));
    }, 1900);
    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  const steps = [
    "Request bheji",
    "Workman ne accept kiya",
    "Visit charge pay karo",
    "Workman raaste mein hai",
  ];
  const paymentMessage =
    activeStep < 2
      ? "Pehle workman ki haan ka wait"
      : activeStep === 2
        ? "Workman ne request accept ki"
        : activeStep === 3
          ? "Visit charge pay karo"
          : "Paid. Workman aa raha hai";

  return (
    <div className="home-booking-preview">
      <h3>Aapki booking</h3>
      <div className="home-booking-worker">
        <span className="home-booking-avatar"><Wrench size={22} aria-hidden="true" /></span>
        <span>
          <strong>Service request</strong>
          <small>Workman details after acceptance</small>
        </span>
      </div>
      <ol className="home-booking-steps">
        {steps.map((step, index) => {
          const stepNumber = index + 1;
          const isDone = stepNumber < activeStep;
          const isCurrent = stepNumber === activeStep;
          return (
            <li className={isDone ? "is-done" : isCurrent ? "is-current" : ""} key={step}>
              <span className="home-booking-dot" aria-hidden="true">
                {isDone ? <Check size={13} /> : stepNumber}
              </span>
              {step}
            </li>
          );
        })}
      </ol>
      <div className={`home-booking-payment ${activeStep >= 3 ? "is-ready" : ""}`}>
        {paymentMessage}
      </div>
    </div>
  );
}

export function HomePage() {
  const [searchText, setSearchText] = useState("");
  const [isMobileLayout, setIsMobileLayout] = useState(false);
  const navigate = useNavigate();
  const { state, workers, businessFlowAccess } = useDemoState();
  const { categories } = useCategories();
  const browse = useBrowseLocation();

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileLayout(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const { applications, bookings } = state;
  const activeApps = businessFlowAccess
    ? applications.filter((application) => !["Withdrawn", "Not selected"].includes(application.status))
    : [];
  const nextBooking = bookings.find((booking) =>
    booking.status === "Confirmed" || booking.status === "Requested" || booking.status === "Awaiting payment",
  );
  const browseCity = browse?.city ?? "";
  const ctx = matchContext(browse);
  const nearby = browseCity ? sortWorkers(
    workers.filter((worker) => worker.city === browseCity && worker.accepting),
    "Best match",
    ctx,
  ) : [];
  const allWorkersHere = Boolean(browseCity) && workers.some((worker) => worker.city === browseCity);
  const picks = browseCity ? recommendWorkers(
    workers,
    {
      ...ctx,
      area: ctx.area,
      bookedWorkerIds: state.bookings.map((booking) => booking.workerId),
      bookedTrades: state.bookings
        .map((booking) => workers.find((worker) => worker.id === booking.workerId)?.trade ?? "")
        .filter(Boolean),
    },
    3,
  ) : [];
  const freeToday = nearby.filter((worker) => worker.availableToday).slice(0, 3);
  const board = (picks.length ? picks : freeToday.length ? freeToday : nearby.slice(0, 3)).slice(0, 3);
  const myWorker = workers.find((worker) => worker.ownerId === "u-you");
  const spotlight = categories.filter((category) => category.popular).slice(0, 6);

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = searchText.trim();
    const category = query ? categories.find((item) => [item.name, item.slug, ...item.keywords].some((term) => term.toLowerCase().includes(query.toLowerCase()) || query.toLowerCase().includes(term.toLowerCase()))) : undefined;
    if (!browseCity) { openHeaderLocationPicker(); return; }
    if (category) {
      const url = getServiceUrl(category.slug, browseCity);
      if (url) navigate({ to: "/$seoSlug", params: { seoSlug: url.slice(1) } });
      else navigate({ to: "/workers", search: { trade: category.slug } });
    } else navigate({ to: "/workers", search: query ? { q: query } : {} });
  };

  return (
    <div className="hp page-container home-page home-page-redesign">
      <section data-reveal className="home-hero-clean" aria-labelledby="hp-title">
        <div className="home-hero-copy">
          {browseCity ? (
            <span className="home-hero-city"><MapPin size={16} aria-hidden="true" />{browse?.area ? `${browse.area}, ${browseCity}` : browseCity}</span>
          ) : (
            <button type="button" className="home-hero-city" onClick={openHeaderLocationPicker}><MapPin size={16} aria-hidden="true" />Apni location set karo</button>
          )}
          <h1 id="hp-title"><span className="home-hero-heading-line">Har kaam ke liye,</span><span className="home-hero-heading-accent">sahi insaan.</span></h1>
          <p className="home-hero-sub">
            Apne area ke bharosemand workmen book karo. Request bhejo, aur visit charge tabhi do jab workman haan bole.
          </p>
          <form className="home-hero-search" onSubmit={submitSearch} role="search">
            <Search size={22} aria-hidden="true" />
            <input
              aria-label="Search for a service"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Kaunsi service chahiye?"
            />
            <Button type="submit">Search</Button>
          </form>
          <div className="home-hero-chips" aria-label="Popular services">
            {[
              { label: "Electrician", icon: "⚡" },
              { label: "Plumber", icon: "🔧" },
              { label: "AC repair", icon: "❄️" },
              { label: "Cleaning", icon: "🧹" },
              { label: "Salon", icon: "💇" },
            ].map((service) => (
              <button
                className="home-hero-chip"
                key={service.label}
                type="button"
                onClick={() => setSearchText(service.label)}
              >
                <span aria-hidden="true">{service.icon}</span>
                {service.label}
              </button>
            ))}
          </div>
        </div>

        {!isMobileLayout && (
          <div className="home-hero-stage" aria-label="Illustration of how booking works">
            <div className="home-hero-blob" aria-hidden="true" />
            <div className="home-hero-float home-hero-float-one"><span aria-hidden="true">⚡</span>Electrician</div>
            <div className="home-hero-float home-hero-float-two"><span aria-hidden="true">🧹</span>Cleaning</div>
            <div className="home-hero-float home-hero-float-three"><span aria-hidden="true">🎨</span>Painter</div>
            <div className="home-hero-float home-hero-float-four"><span aria-hidden="true">🔧</span>Plumber</div>
            <BookingPreview />
          </div>
        )}
      </section>

      <TrustBanner />

      {(activeApps.length > 0 || nextBooking) && (
        <Link to="/activity" className="home-activity-strip">
          <span>
            <strong>
              {nextBooking
                ? `${nextBooking.service} · ${nextBooking.date}`
                : `${activeApps.length} application${activeApps.length > 1 ? "s" : ""} in progress`}
            </strong>
            <small>{nextBooking ? `${nextBooking.time} · ${nextBooking.status}` : `Latest: ${activeApps[0]?.status}`}</small>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      )}

      <CategoryGrid browseCity={browseCity} categories={categories} />

      <section className="home-section home-spotlight-section" aria-label="In the spotlight">
        <SectionHeading title="In the spotlight" action={<Link to="/workers" search={{}} className="text-link" onClick={(event) => { if (!browseCity) { event.preventDefault(); openHeaderLocationPicker(); } }}>Explore services <ArrowRight size={14} /></Link>} />
        <div className="home-spotlight-row">
          <div className="home-spotlight-track">
            {[false, true].map((duplicate) => (
              <div className="home-spotlight-group" key={duplicate ? "duplicate" : "original"} aria-hidden={duplicate || undefined}>
                {spotlight.map((trade, index) => {
                  const serviceUrl = getServiceUrl(trade.slug, browseCity);
                  
                  return (
                    <Link
                      key={trade.slug}
                      to={serviceUrl ? "/$seoSlug" : "/workers"}
                      {...(serviceUrl ? { params: { seoSlug: serviceUrl.slice(1) } } : { search: { trade: trade.slug } })}
                      className={`home-spotlight-card spotlight-card-${index + 1}`}
                      onClick={(event) => { if (!browseCity) { event.preventDefault(); openHeaderLocationPicker(); } }}
                      aria-label={duplicate ? undefined : `Explore ${trade.name} services`}
                      tabIndex={duplicate ? -1 : 0}
                    >
                      <img
                        src={HOME_IMAGE_PATHS[`spotlight${index + 1}` as keyof typeof HOME_IMAGE_PATHS]}
                        alt=""
                        width={420}
                        height={520}
                        loading="lazy"
                        decoding="async"
                      />
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      <TrustSafetyBanner />

      <section data-reveal className="home-section home-top-rated" aria-label="Top workmen near you">
        <SectionHeading title="Top rated near you" action={<Link to="/workers" search={{}} className="text-link" onClick={(event) => { if (!browseCity) { event.preventDefault(); openHeaderLocationPicker(); } }}>See all <ArrowRight size={14} /></Link>} />
        <div className="hp-people">
          {!browseCity ? (
            <div className="hp-empty grid gap-3">
              <strong>Apni location set karo</strong>
              <span>Nearby workmen dekhne ke liye apna area ya city chuno.</span>
              <Button type="button" className="w-fit" onClick={openHeaderLocationPicker}>Set location</Button>
            </div>
          ) : <>
            {nearby.slice(0, 3).map((worker) => <WorkerCard key={worker.id} worker={worker} ctx={ctx} />)}
            {nearby.length === 0 && <p className="hp-empty">{allWorkersHere ? "No workman is free right now." : "No workmen listed in this city yet. Workmen can join from anywhere in India."}</p>}
          </>}
        </div>
      </section>

      <section data-reveal className="home-how-section" aria-labelledby="home-how-title">
        <div className="home-section-heading"><span className="home-eyebrow">A SIMPLE FOUR-STEP FLOW</span><h2 id="home-how-title">How booking works</h2></div>
        <ol>
          <li>
            <img src="/img/how-it-works/step-1-choose.webp" alt="" width={895} height={1120} loading="lazy" decoding="async" />
            <div className="home-how-overlay" aria-hidden="true" />
            <div className="home-how-content">
              <div className="home-how-top">
                <span className="home-how-step">Step 01</span>
                <strong>Choose a workman</strong>
              </div>
              <div className="home-how-bottom">
                <small>Compare profiles, ratings and starting prices.</small>
                <span className="home-how-action" aria-hidden="true"><ArrowRight size={20} /></span>
              </div>
            </div>
          </li>
          <li>
            <img src="/img/how-it-works/step-2-accept.webp" alt="" width={895} height={1120} loading="lazy" decoding="async" />
            <div className="home-how-overlay" aria-hidden="true" />
            <div className="home-how-content">
              <div className="home-how-top">
                <span className="home-how-step">Step 02</span>
                <strong>Wait for acceptance</strong>
              </div>
              <div className="home-how-bottom">
                <small>Send a request. Pay only after they accept.</small>
                <span className="home-how-action" aria-hidden="true"><ArrowRight size={20} /></span>
              </div>
            </div>
          </li>
          <li>
            <img src="/img/how-it-works/step-3-confirm.webp" alt="" width={895} height={1120} loading="lazy" decoding="async" />
            <div className="home-how-overlay" aria-hidden="true" />
            <div className="home-how-content">
              <div className="home-how-top">
                <span className="home-how-step">Step 03</span>
                <strong>Confirm the visit</strong>
              </div>
              <div className="home-how-bottom">
                <small>Your visit charge is handled securely.</small>
                <span className="home-how-action" aria-hidden="true"><ArrowRight size={20} /></span>
              </div>
            </div>
          </li>
          <li>
            <img src="/img/how-it-works/step-4-code.webp" alt="" width={895} height={1120} loading="lazy" decoding="async" />
            <div className="home-how-overlay" aria-hidden="true" />
            <div className="home-how-content">
              <div className="home-how-top">
                <span className="home-how-step">Step 04</span>
                <strong>Share your visit code</strong>
              </div>
              <div className="home-how-bottom">
                <small>Share it on arrival, then settle the job price.</small>
                <span className="home-how-action" aria-hidden="true"><ArrowRight size={20} /></span>
              </div>
            </div>
          </li>
        </ol>
      </section>

      <section data-reveal className="home-worker-cta" aria-labelledby="home-worker-cta-title">
        <div className="home-worker-cta-icon"><HardHat size={26} aria-hidden="true" /></div>
        <div><span className="home-eyebrow">FOR SKILLED PROFESSIONALS</span><h2 id="home-worker-cta-title">Earn with your skill. Grow with SaaraKaam.</h2><p>Create a workman profile and connect with people looking for your trade.</p></div>
        <Button asChild><Link to={myWorker ? "/worker" : "/worker/setup"}>{myWorker ? "Open workman space" : "Join as a workman"} <ArrowRight size={16} /></Link></Button>
      </section>

      {businessFlowAccess && (
        <section className="home-extra-links" aria-label="More ways to work with SaaraKaam">
          <Link to="/jobs"><BriefcaseBusiness size={20} /><span><strong>Find a job</strong><small>Explore local opportunities.</small></span><ArrowRight size={17} /></Link>
          <Link to="/post-job"><Store size={20} /><span><strong>Hire for your shop</strong><small>Connect with local talent.</small></span><ArrowRight size={17} /></Link>
        </section>
      )}

      <section className="home-tagline" aria-label="SaaraKaam">
        <p className="home-tagline-text">
          Har kaam ke liye, <span>sahi insaan.</span> <Heart size={36} fill="currentColor" aria-hidden="true" />
        </p>
        <p className="home-tagline-sub">SaaraKaam · Local people, good work.</p>
      </section>

      <nav className="home-mobile-nav" aria-label="Home navigation">
        <Link to="/" className="is-active" aria-current="page"><HomeIcon size={20} /><span>Home</span></Link>
        <Link to="/explore"><Compass size={20} /><span>Services</span></Link>
        <Link to="/activity"><Bell size={20} /><span>Activity</span></Link>
        <Link to="/profile"><UserRound size={20} /><span>Profile</span></Link>
      </nav>
    </div>
  );
}
