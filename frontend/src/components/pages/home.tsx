import { recommendWorkers } from "@/lib/recommend";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BriefcaseBusiness,
  ChevronRight,
  HandCoins,
  HardHat,
  KeyRound,
  MapPin,
  Search,
  ShieldCheck,
  Star,
  Store,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useDemoState } from "@/lib/demo-state";

import { SectionHeading } from "@/components/sabkaam-shell";
import { WorkerAvatar, WorkerCard } from "@/components/workers/worker-ui";
import { TRADES, type Trade, sortWorkers, startFrom, tradeFromText } from "@/lib/workers";
import { formatINR } from "@/lib/sabkaam";
import { readBrowseCity, seoPathForTrade } from "@/lib/browse-location";

const byKeys = (keys: string[]) =>
  keys.map((k) => TRADES.find((t) => t.key === k)).filter((t): t is Trade => Boolean(t));
const SERVICE_KEYS = [
  "plumber",
  "electrician",
  "carpenter",
  "painter",
  "ac-repair",
  "cleaner",
  "mover",
  "cook",
];
const POPULAR_KEYS = ["plumber", "electrician", "ac-repair", "cleaner", "painter"];

export function HomePage() {
  const [searchText, setSearchText] = useState("");
  const [browseCity, setBrowseCity] = useState(() => readBrowseCity("")); 
  const navigate = useNavigate();
  useEffect(() => {
    const sync = () => setBrowseCity(readBrowseCity(""));
    window.addEventListener("saarakaam:browse-city-change", sync);
    return () => window.removeEventListener("saarakaam:browse-city-change", sync);
  }, []);
  const { state, workers, businessFlowAccess } = useDemoState();
  const { applications, bookings } = state;
  const activeApps = businessFlowAccess
    ? applications.filter((a) => !["Withdrawn", "Not selected"].includes(a.status))
    : [];
  const nextBooking = bookings.find(
    (b) => b.status === "Confirmed" || b.status === "Requested" || b.status === "Awaiting payment",
  );
  const ctx = {
    city: browseCity || state.profile.city,
    area: state.profile.locality,
    lat: state.profile.lat,
    lng: state.profile.lng,
  };
  const nearby = sortWorkers(
    workers.filter((w) => w.city === ctx.city && w.accepting),
    "Best match",
    ctx,
  );
  const allWorkersHere = workers.some((w) => w.city === ctx.city);
  const picks = recommendWorkers(
    workers,
    {
      ...ctx,
      area: ctx.area,
      bookedWorkerIds: state.bookings.map((b) => b.workerId),
      bookedTrades: state.bookings
        .map((b) => workers.find((w) => w.id === b.workerId)?.trade ?? "")
        .filter(Boolean),
    },
    3,
  );
  const freeToday = nearby.filter((w) => w.availableToday).slice(0, 3);
  const board = (picks.length ? picks : freeToday.length ? freeToday : nearby.slice(0, 3)).slice(
    0,
    3,
  );
  const myWorker = workers.find((w) => w.ownerId === "u-you");
  const firstName = state.signedIn ? state.profile.name.split(" ")[0] : "";
  const services = byKeys(SERVICE_KEYS);
  const popular = byKeys(POPULAR_KEYS);

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const q = searchText.trim();
    const trade = tradeFromText(q);
    if (trade) {
      const seoPath = seoPathForTrade(trade.key, ctx.city);
      if (seoPath) navigate({ to: seoPath });
      else navigate({ to: "/workers", search: { trade: trade.key } });
    }
    else navigate({ to: "/workers", search: q ? { q } : {} });
  };

  return (
    <div className="hp page-container home-page">
      <div className="hp-bg" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <section className="hp-hero" aria-labelledby="hp-title">
        <div className="hp-copy">
          <p className="hp-place" suppressHydrationWarning>
            <MapPin size={15} aria-hidden="true" />
            {firstName ? `Namaste ${firstName}. ` : ""}
            {state.profile.locality ? `${state.profile.locality}, ` : ""}{ctx.city || "Choose your city"}
          </p>
          <h1 id="hp-title" className="hp-title">
            Har kaam ke liye,
            <span className="hp-title-accent">sahi insaan.</span>
          </h1>
          <p className="hp-sub">
            Book ID-checked plumbers, electricians, cleaners and more near you. You pay only after
            the workman accepts.
          </p>
          <form className="hp-search" onSubmit={submitSearch} role="search">
            <Search size={20} aria-hidden="true" />
            <input
              aria-label="Search for a service"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Search “plumber”, “bijli”, “AC repair”"
            />
            <Button type="submit">Search</Button>
          </form>
          <div className="hp-popular">
            <span>Popular</span>
            {popular.map((t) => (
              <Link key={t.key} to={seoPathForTrade(t.key, ctx.city) ?? "/workers"} search={seoPathForTrade(t.key, ctx.city) ? undefined : { trade: t.key }}>
                {t.label}
              </Link>
            ))}
          </div>
          <ul className="hp-trust" aria-label="Why SaaraKaam">
            <li>
              <ShieldCheck size={17} aria-hidden="true" /> ID-checked workmen
            </li>
            <li>
              <KeyRound size={17} aria-hidden="true" /> Visit code safety
            </li>
            <li>
              <HandCoins size={17} aria-hidden="true" /> Pay after they accept
            </li>
          </ul>
        </div>

        <div className="hp-visual hp-hero-visual">
          <div className="hp-hero-gallery" aria-label="Local professionals and trusted service">
            <figure className="hp-hero-main-photo">
              <img
                src="/img/worker-handshake.webp"
                alt="A local service professional greeting a customer"
                fetchPriority="high"
                decoding="async"
              />
              <figcaption className="hp-hero-photo-caption">
                <span className="hp-hero-caption-icon"><ShieldCheck size={17} aria-hidden="true" /></span>
                <span>
                  <strong>Good work starts with trust.</strong>
                  <small>Local help, all in one place.</small>
                </span>
              </figcaption>
            </figure>
            <figure className="hp-hero-side-photo">
              <img
                src="/img/worker-profile.webp"
                alt="A skilled local worker ready to help"
                loading="lazy"
                decoding="async"
              />
              <figcaption><span className="hp-hero-side-check"><ShieldCheck size={13} aria-hidden="true" /></span> Verified professionals</figcaption>
            </figure>
            <div className="hp-hero-proof">
              <span className="hp-hero-proof-icon"><KeyRound size={17} aria-hidden="true" /></span>
              <span><strong>You're in control</strong><small>Share your visit code on arrival</small></span>
            </div>
            <span className="hp-hero-orbit hp-hero-orbit-one" aria-hidden="true" />
            <span className="hp-hero-orbit hp-hero-orbit-two" aria-hidden="true" />
          </div>
          <aside className="hp-float" aria-label="Workmen near you">
            <header>
              <span className="hp-live" aria-hidden="true" />
              <strong>
                {freeToday.length ? "Free today near you" : "Skilled people near you"}
              </strong>
            </header>
            {board.length === 0 ? (
              <p className="hp-float-empty">
                {allWorkersHere
                  ? "No workman is free right now."
                  : "No workmen listed in this city yet. Workers can join from anywhere in India."}
              </p>
            ) : (
              <ul>
                {board.slice(0, 2).map((w) => (
                  <li key={w.id}>
                    <Link to="/workers/$workerId" params={{ workerId: w.id }}>
                      <WorkerAvatar worker={w} size={38} />
                      <span>
                        <strong>{w.name}</strong>
                        <small>
                          {TRADES.find((x) => x.key === w.trade)?.label} · start from{" "}
                          {formatINR(startFrom(w).amount)}
                        </small>
                      </span>
                      <em>
                        <Star size={12} fill="currentColor" aria-hidden="true" />
                        {w.rating ? w.rating.toFixed(1) : "New"}
                      </em>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      </section>

      <div className="hp-marquee" aria-hidden="true">
        <div>
          {[...services, ...services].map((t, i) => (
            <span key={`${t.key}-${i}`}>{t.label}</span>
          ))}
        </div>
      </div>

      {(activeApps.length > 0 || nextBooking) && (
        <Link to="/activity" className="hp-activity">
          <span>
            <strong>
              {nextBooking
                ? `${nextBooking.service} · ${nextBooking.date}`
                : `${activeApps.length} application${activeApps.length > 1 ? "s" : ""} in progress`}
            </strong>
            <small>
              {nextBooking
                ? `${nextBooking.time} · ${nextBooking.status}`
                : `Latest: ${activeApps[0]?.status}`}
            </small>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      )}

      <section className="hp-section hp-tint hp-tint-mint" aria-labelledby="hp-services">
        <SectionHeading
          title="What do you need today?"
          action={
            <Link to="/workers" search={{}} className="text-link">
              All services <ArrowRight size={14} />
            </Link>
          }
        />
        <div className="hp-cats" id="hp-services">
          {services.map((tr) => (
            <Link key={tr.key} to={seoPathForTrade(tr.key, ctx.city) ?? "/workers"} search={seoPathForTrade(tr.key, ctx.city) ? undefined : { trade: tr.key }} className="hp-cat">
              <span className="hp-cat-art"><img src={`/img/trades/${tr.key}.webp`} alt={`${tr.label} service`} loading="lazy" /></span>
              <span className="hp-cat-text">
                <strong>{tr.label}</strong>
                <small>From {formatINR(tr.from)}</small>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="hp-safe" aria-labelledby="hp-safe">
        <div className="hp-safe-copy">
          <h2 id="hp-safe">A stranger at your door should never feel like a risk.</h2>
          <p>
            SaaraKaam is built around one simple idea: you stay in control until the work is done.
          </p>
          <ul>
            <li>
              <ShieldCheck size={20} aria-hidden="true" />
              <span>
                <strong>Every workman is ID-checked</strong>
                <small>Name, phone and ID are verified before a profile can take bookings.</small>
              </span>
            </li>
            <li>
              <KeyRound size={20} aria-hidden="true" />
              <span>
                <strong>Share the code only when they arrive</strong>
                <small>The visit charge is released after the code, not before.</small>
              </span>
            </li>
            <li>
              <HandCoins size={20} aria-hidden="true" />
              <span>
                <strong>Pay the job price directly</strong>
                <small>Cash or UPI to the worker. Your visit charge is adjusted in it.</small>
              </span>
            </li>
          </ul>
        </div>
        <div className="hp-safe-art" aria-hidden="true">
          <div className="hp-phone">
            <p>Booking #SK-2841</p>
            <h3>Electrician · Today, 4:30 PM</h3>
            <ol>
              <li className="is-done">Worker accepted</li>
              <li className="is-done">Visit charge paid</li>
              <li className="is-now">Worker arrived. Share your code</li>
              <li>Work done, settle the price</li>
            </ol>
            <div className="hp-phone-code">
              <i>4</i>
              <i>7</i>
              <i>2</i>
              <i>9</i>
            </div>
          </div>
        </div>
      </section>

      <section className="hp-section hp-tint hp-tint-sky" aria-label="Top workers near you">
        <SectionHeading
          title="Top rated near you"
          action={
            <Link to="/workers" search={{}} className="text-link">
              See all <ArrowRight size={14} />
            </Link>
          }
        />
        <div className="hp-people">
          {nearby.slice(0, 3).map((w) => (
            <WorkerCard key={w.id} worker={w} ctx={ctx} />
          ))}
          {nearby.length === 0 && (
            <p className="hp-empty">
              {allWorkersHere
                ? "No workman is free right now."
                : "No workmen listed in this city yet. Workers can join from anywhere in India."}
            </p>
          )}
        </div>
      </section>

      <section className="hp-section hp-how hp-tint hp-tint-sand" aria-labelledby="hp-how">
        <h2 id="hp-how">How a booking works</h2>
        <ol>
          <li>
            <span>1</span>
            <strong>Pick a workman</strong>
            <small>Compare ratings, price and who is free today.</small>
          </li>
          <li>
            <span>2</span>
            <strong>Workman accepts</strong>
            <small>You pay only after they say yes.</small>
          </li>
          <li>
            <span>3</span>
            <strong>Pay the small charge</strong>
            <small>The visit charge stays safe with SaaraKaam.</small>
          </li>
          <li>
            <span>4</span>
            <strong>Share the 4-digit code</strong>
            <small>
              When the workman arrives. Settle the job price with them; your visit charge is adjusted
              in it.
            </small>
          </li>
        </ol>
      </section>

      <section className="hp-banner" aria-label="Start booking">
        <div>
          <h2>Your first booking is a few taps away.</h2>
          <p>Pick a trade, choose a worker who is free today, and pay only after they accept.</p>
          <Button asChild size="lg">
            <Link to="/workers" search={{}}>
              Book a workman <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </section>

      <section className="hp-join" aria-labelledby="hp-join">
        <h2 id="hp-join">Put your skill to work with SaaraKaam</h2>
        <p>{businessFlowAccess ? "Not here to book? Earn from your trade, find a job, or hire for your shop." : "Not here to book? Earn from your trade."}</p>
        <div style={{ gridTemplateColumns: businessFlowAccess ? undefined : "minmax(0, 1fr)" }}>
          {[
            {
              to: myWorker ? "/worker" : "/worker/setup",
              trade: "carpenter",
              icon: <HardHat size={20} aria-hidden="true" />,
              title: myWorker ? "Open worker space" : "Earn with your skill",
              text: "Free profile. Your first customer is free. Keep what you earn.",
            },
            {
              to: "/jobs",
              trade: "mover",
              icon: <BriefcaseBusiness size={20} aria-hidden="true" />,
              title: "Find a job",
              text: "Roles at shops near you. Apply from your phone.",
            },
            {
              to: "/post-job",
              trade: "event-helper",
              icon: <Store size={20} aria-hidden="true" />,
              title: "Hire for your shop",
              text: "Post a job, see applicants, invite them to interview.",
            },
          ].filter((c) => businessFlowAccess || (c.to !== "/post-job" && c.to !== "/jobs")).map((c) => (
            <Link key={c.to} to={c.to}>
              <span className="hp-join-body">
                {c.icon}
                <strong>{c.title}</strong>
                <small>{c.text}</small>
                <ArrowRight size={18} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
