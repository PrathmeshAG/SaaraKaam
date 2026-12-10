import { apiEnabled } from "@/lib/api";
import { SEO_SERVICES } from "@/data/seoLocations";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  History,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  Compass,
  Home,
  LifeBuoy,
  LocateFixed,
  MapPin,
  Menu,
  MessageCircle,
  Plus,
  Search,
  Settings,
  HardHat,
  Wallet,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cleanText } from "@/lib/contact";
import { locate, placeFromPosition } from "@/lib/place";
import { SocialLinks } from "@/components/social-links";
import { BrandLogo } from "@/components/brand";
import { LiveStatus } from "@/components/live-status";
import { IncomingRequests } from "@/components/incoming-requests";
import { PrivateGate } from "@/components/private-gate";
import { startReveal } from "@/lib/reveal";
import { motion, MotionConfig } from "motion/react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDemoState } from "@/lib/demo-state";
import { useT } from "@/lib/i18n";
import { TranslationNotice } from "@/lib/gtranslate";
import { CITIES, CITY_NAMES, isValidCityName, normalizeCityName } from "@/lib/geo";
import { gpsBrowseCity, readBrowseCity, seoPathForTrade, writeBrowseCity } from "@/lib/browse-location";
import { tradeFromText } from "@/lib/workers";

const navItems = [
  { to: "/", label: "Home", icon: Home },
  { to: "/workers", label: "Book a workman", icon: Wrench },
  { to: "/jobs", label: "Find work", icon: BriefcaseBusiness },
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/activity", label: "Activity", icon: Bell },
];
// Everyone sees these. A customer who only books never sees worker or business tools mixed in.
const accountItems = [
  { to: "/history", label: "Booking history", icon: History },
  { to: "/messages", label: "Messages", icon: MessageCircle },
  { to: "/payments", label: "Payments", icon: Wallet },
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/support", label: "Help & support", icon: LifeBuoy },
];
const HEADER_LABEL: Record<string, string> = { "Book a workman": "Services", "Find work": "Jobs" };

export function localityAccessibleName(locality?: string, city?: string) {
  const selected = [locality, city].map((part) => part?.trim()).filter((part): part is string => Boolean(part));
  return selected.length ? `Change locality. Currently ${selected.join(", ")}` : "Choose your locality";
}
const bottomItems = [
  { to: "/", label: "Home", icon: Home },
  { to: "/jobs", label: "Work", icon: BriefcaseBusiness },
  { to: "/workers", label: "Workmen", icon: Wrench },
  { to: "/activity", label: "Activity", icon: Bell },
  { to: "/profile", label: "Profile", icon: UserRound },
];

export const isActivePath = (pathname: string, to: string) =>
  to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`);

/** The only way to set a place: the phone's live location. Shown in the header and in the first-visit prompt. */
function PlaceActions({ onDone }: { onDone: () => void }) {
  const { state, dispatch } = useDemoState();
  const [busy, setBusy] = useState(false);
  const useLive = async () => {
    setBusy(true);
    try {
      const pos = await locate();
      const p = placeFromPosition(pos, state.profile);
      const detectedCity = gpsBrowseCity(p.city, p.known);
      if (!detectedCity) {
        toast.error("Is shehar mein SaaraKaam abhi available nahi hai");
        return;
      }
      if (!writeBrowseCity(detectedCity)) {
        toast.error("Could not save your browse city. Please choose it again.");
        return;
      }
      // One-time profile bootstrap only: never overwrite a non-empty profile city or its locality/pin.
      if (!state.profile.city.trim()) dispatch({ type: "updateProfile", patch: { city: detectedCity } });
      toast.success(`Browse city set to ${detectedCity}`);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not get your location.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2 px-1 pb-2">
      <Button type="button" onClick={useLive} disabled={busy} className="w-full">
        <LocateFixed size={15} /> {busy ? "Finding you…" : "Use my live location"}
      </Button>
      <p className="text-center text-[11px] text-muted-foreground">
        Used only to show who is closest. The exact address and pin are set when you book.
      </p>
    </div>
  );
}

/** Asked once, on the first visit. "Not now" keeps the default city and does not ask again. */
function LocationPrompt() {
  const { state, dispatch, businessFlowAccess } = useDemoState();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const skip =
    pathname.startsWith("/admin") || pathname.startsWith("/staff") || pathname === "/welcome";
  const open = ready && !skip && state.profile.placeSet !== true;
  const close = () => dispatch({ type: "updateProfile", patch: { placeSet: true } });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Where do you need help?</DialogTitle>
          <DialogDescription>
            {businessFlowAccess ? "Allow your live location to find workmen and jobs nearby. You can also enter any city in India in your profile." : "Allow your live location to find workmen nearby. You can also enter any city in India in your profile."}
          </DialogDescription>
        </DialogHeader>
        <PlaceActions onDone={close} />
        <Button variant="ghost" size="sm" onClick={close}>
          Not now, browse without location
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function openHeaderLocationPicker() {
  window.dispatchEvent(new Event("saarakaam:open-location-picker"));
}

function LocalityPicker() {
  const { state } = useDemoState();
  const [open, setOpen] = useState(false);
  const [browseCity, setBrowseCity] = useState(() => readBrowseCity(state.profile.city));
  const [selectedCity, setSelectedCity] = useState(browseCity);

  useEffect(() => {
    const sync = () => {
      const next = readBrowseCity(state.profile.city);
      setBrowseCity(next);
      setSelectedCity(next);
    };
    window.addEventListener("saarakaam:browse-city-change", sync);
    return () => window.removeEventListener("saarakaam:browse-city-change", sync);
  }, [state.profile.city]);

  useEffect(() => {
    const openPicker = () => {
      const current = readBrowseCity(state.profile.city);
      setBrowseCity(current);
      setSelectedCity(current);
      setOpen(true);
    };
    window.addEventListener("saarakaam:open-location-picker", openPicker);
    return () => window.removeEventListener("saarakaam:open-location-picker", openPicker);
  }, [state.profile.city]);

  const saveLocation = () => {
    const supported = findCity(selectedCity);
    if (!supported) {
      toast.error("Is shehar mein SaaraKaam abhi available nahi hai");
      return;
    }
    if (!writeBrowseCity(supported.name)) {
      toast.error("Could not save your browse city. Please try again.");
      return;
    }
    setBrowseCity(city);
    toast.success(`Browse city set to ${city}`);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          const current = readBrowseCity(state.profile.city);
          setSelectedCity(current);
          setBrowseCity(current);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="location-chip flex items-center gap-2 md:border-l md:border-border md:pl-5"
          aria-label={localityAccessibleName("", browseCity)}
        >
          <span className="location-dot" />
          <span className="location-text">
            <strong>{browseCity || "Choose city"}</strong>
            <small>Browse city</small>
          </span>
          <ChevronDown size={14} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="locality-popover">
        <p className="popover-title">Browse city</p>
        <p className="px-1 pb-2 text-xs text-muted-foreground">
          Enter any city. If SaaraKaam is not available there yet, you will see an availability notice. Your profile location stays unchanged.
        </p>
        <datalist id="header-browse-city-list">{CITIES.map((item) => <option key={item.name} value={item.name} />)}</datalist>
        <div className="grid gap-2 px-1">
          <label className="grid gap-1 text-xs font-medium" htmlFor="header-location-city">
            City
            <Input
              id="header-location-city"
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              list="header-browse-city-list"
              placeholder="Enter your city (e.g. Goa)"
              autoComplete="off"
              maxLength={80}
            />
          </label>
          <Button type="button" size="lg" className="w-full" onClick={saveLocation}>
            Save browse city
          </Button>
        </div>
        <div className="my-2 border-t border-border" />
        <PlaceActions onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

export function SaaraKaamShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { state, blocked, unreadNotifications, unreadMessages, businessFlowAccess, me } = useDemoState();
  const t = useT();
  useEffect(() => startReveal(), [pathname]);
  const firstName = state.profile.name.split(" ")[0] || "You";
  const hasWorker = state.workers.some((w) => w.ownerId === "u-you");
  const hasBusiness = state.business.ready === true;
  const activityCount =
    state.applications.filter((a) => !["Withdrawn", "Not selected"].includes(a.status)).length +
    state.bookings.filter(
      (b) =>
        b.status === "Awaiting payment" || b.status === "Requested" || b.status === "Confirmed",
    ).length +
    state.listings.filter(
      (l) => l.source === "user" && (l.status === "Pending review" || l.status === "Flagged"),
    ).length;
  const { bannerEnabled, bannerText } = state.adminSettings;
  // Staff screens get their own clean frame: no customer menu, worker links, notifications or bottom bar.
  const staffArea = pathname.startsWith("/admin") || pathname.startsWith("/staff");
  if (staffArea)
    return (
      <div className="app-frame admin-frame min-h-screen bg-background text-foreground">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <main id="main-content" className="main-content mx-auto min-w-0 max-w-[1440px] pb-10">
          {children}
        </main>
      </div>
    );

  return (
    <div className="app-frame min-h-screen bg-background text-foreground">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <IncomingRequests />
      <TranslationNotice pathname={pathname} />
      {bannerEnabled && (
        <div className="status-banner banner-info" role="status">
          <span>{bannerText}</span>
        </div>
      )}
      {blocked && (
        <div className="status-banner banner-warn" role="alert">
          <span>
            Your account is suspended. You can browse, but applying, posting and booking are paused.
          </span>
          <Link to="/support">Get help</Link>
        </div>
      )}
      <header className="v2-header">
        <div className="v2-header-inner">
          <Link
            to="/"
            className="v2-logo"
            aria-label="SaaraKaam home"
            onClick={() => setMenuOpen(false)}
          >
            <BrandLogo size={34} />
          </Link>
          <LocalityPicker />
          <LocationPrompt />
          <form
            className="v2-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = cleanText(search, 80);
              const trade = tradeFromText(q);
              const seoPath = trade ? seoPathForTrade(trade.key, readBrowseCity(state.profile.city)) : undefined;
              if (seoPath) navigate({ to: seoPath });
              else navigate({ to: "/workers", search: q ? { q } : {} });
            }}
          >
            <Search size={17} aria-hidden="true" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search “plumber”, “bijli”, “photographer”…"
              aria-label="Search for a service"
              maxLength={80}
            />
          </form>
          <nav className="v2-nav" aria-label="Main navigation">
            {navItems.filter((item) => businessFlowAccess || item.to !== "/jobs").slice(1, 5).map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`v2-nav-link ${isActivePath(pathname, item.to) ? "is-active" : ""}`}
              >
                {isActivePath(pathname, item.to) && (
                  <motion.span
                    layoutId="top-nav-pill"
                    className="nav-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="nav-label">{t(HEADER_LABEL[item.label] ?? item.label)}</span>
                {item.to === "/activity" && activityCount > 0 && (
                  <span className="v2-count nav-label">{activityCount}</span>
                )}
              </Link>
            ))}
          </nav>
          <div className="v2-actions">
            {/* Always visible, signed in or not, so a workman can find where to join from any page. */}
            <Link
              to={hasWorker ? "/worker" : "/worker/setup"}
              className="v2-worker-link"
              onClick={() => setMenuOpen(false)}
            >
              <HardHat size={16} aria-hidden="true" />
              <span className="v2-worker-link-long">{hasWorker ? "Workman space" : "Become a workman"}</span>
              <span className="v2-worker-link-short">{hasWorker ? "My space" : "Workman"}</span>
            </Link>
            <Link
              to="/notifications"
              aria-label={
                unreadNotifications
                  ? `Notifications, ${unreadNotifications} unread`
                  : "Notifications"
              }
              className="v2-icon-btn"
            >
              <Bell size={19} />
              {unreadNotifications > 0 && <span className="unread-dot" />}
            </Link>
            <Link
              to="/messages"
              aria-label={unreadMessages ? `Messages, ${unreadMessages} unread` : "Messages"}
              className="v2-icon-btn v2-hide-sm"
            >
              <MessageCircle size={19} />
              {unreadMessages > 0 && <span className="unread-dot" />}
            </Link>
            {state.signedIn ? (
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className="v2-profile" aria-label="Your account menu">
                    <span className="profile-avatar profile-avatar-with-photo">
                      {me?.photo && (
                        <img
                          className="header-profile-avatar-photo"
                          src={me.photo}
                          alt=""
                          onError={(event) => {
                            event.currentTarget.hidden = true;
                          }}
                        />
                      )}
                      <span>{firstName.charAt(0)}</span>
                    </span>
                    <span className="v2-hide-sm notranslate" translate="no">{firstName}</span>
                    <ChevronDown size={14} className="v2-hide-sm" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="v2-menu">
                  <p className="v2-menu-name notranslate" translate="no">{state.profile.name}</p>
                  <Link to="/profile" className="v2-menu-link is-strong-top">
                    <UserRound size={16} /> My profile
                  </Link>
                  {accountItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link key={item.to} to={item.to} className="v2-menu-link">
                        <Icon size={16} />
                        {t(item.label)}
                      </Link>
                    );
                  })}
                  <div className="v2-menu-sep" role="separator" />
                  <p className="v2-menu-group">
                    {hasWorker || (businessFlowAccess && hasBusiness) ? "Your spaces" : businessFlowAccess ? "Earn or hire" : "Earn"}
                  </p>
                  {hasWorker ? (
                    <Link to="/worker" className="v2-menu-link">
                      <HardHat size={16} /> Workman space
                    </Link>
                  ) : (
                    <Link to="/worker/setup" className="v2-menu-link is-quiet">
                      <HardHat size={16} /> Become a workman
                    </Link>
                  )}
                  {businessFlowAccess && (hasBusiness ? (
                    <>
                      <Link to="/business" className="v2-menu-link">
                        <BriefcaseBusiness size={16} /> Business space
                      </Link>
                      <Link to="/post-job" className="v2-menu-link">
                        <Plus size={16} /> Post a job
                      </Link>
                    </>
                  ) : (
                    <Link to="/business" className="v2-menu-link is-quiet">
                      <BriefcaseBusiness size={16} /> Hire for your shop
                    </Link>
                  ))}
                </PopoverContent>
              </Popover>
            ) : (
              <Button
                size="sm"
                className="header-signin"
                onClick={() => navigate({ to: "/welcome" })}
              >
                {t("Sign in")}
              </Button>
            )}
          </div>
        </div>
      </header>
      <datalist id="sk-city-list">{CITY_NAMES.map((name) => <option key={name} value={name} />)}</datalist>
      <datalist id="sk-area-list">{[...new Set(CITIES.flatMap((city) => city.areas))].map((name) => <option key={name} value={name} />)}</datalist>
      <main id="main-content" className="v2-main">
        <MotionConfig reducedMotion="user">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          >
            <PrivateGate>{children}</PrivateGate>
          </motion.div>
        </MotionConfig>
      </main>
      <footer className="v2-footer">
        <div className="v2-footer-inner">
          <div className="v2-footer-brand">
            <BrandLogo size={30} />
            <p>{businessFlowAccess ? "Local people, good work. Book trusted workmen and find jobs near you." : "Local people, good work. Book trusted workmen for everyday services near you."}</p>
            <SocialLinks />
            {!apiEnabled && <small>Demo mode: sample data.</small>}
          </div>
          <nav aria-label="Book and work">
            <h3>SaaraKaam</h3>
            <Link to="/workers" search={{}}>
              Book a workman
            </Link>
            {/* //<Link to="/services">All services</Link> */}
            {businessFlowAccess && <Link to="/jobs">Find work</Link>}
            <Link to="/explore">Explore</Link>
          </nav>
          <nav aria-label="Popular services in Wardha">
            <h3>Popular services in Wardha</h3>
            {SEO_SERVICES.map((service) => (
              <Link
                key={service.key}
                to="/$seoSlug"
                params={{ seoSlug: `${service.key}-in-wardha` }}
              >
                {service.label} in Wardha
              </Link>
            ))}
          </nav>
          <nav aria-label={businessFlowAccess ? "Workmen and businesses" : "Workmen"}>
            <h3>Work with us</h3>
            <Link to="/worker/setup">Become a workman</Link>
            {businessFlowAccess && <Link to="/business">For businesses</Link>}
            {businessFlowAccess && <Link to="/post-job">Post a job</Link>}
            <Link to="/about">About us</Link>
            <Link to="/careers">Careers</Link>
          </nav>
          <nav aria-label="Policies">
            <h3>Policies</h3>
            <Link to="/legal/$slug" params={{ slug: "terms" }}>
              Terms & Conditions
            </Link>
            <Link to="/legal/$slug" params={{ slug: "privacy" }}>
              Privacy Policy
            </Link>
            <Link to="/legal/$slug" params={{ slug: "refund" }}>
              Refund & Cancellation
            </Link>
            <Link to="/legal/$slug" params={{ slug: "disclaimer" }}>
              Disclaimer
            </Link>
            <Link to="/legal/$slug" params={{ slug: "rules" }}>
              Platform Rules
            </Link>
            <Link to="/legal/$slug" params={{ slug: "grievance" }}>
              Grievance Redressal
            </Link>
          </nav>
          <nav aria-label="Help">
            <h3>Help</h3>
            <Link to="/support">Help & support</Link>
            <Link to="/history">Booking history</Link>
            <Link to="/settings">Settings</Link>
          </nav>
        </div>
        <div className="v2-footer-base">
          <span>© 2026 SaaraKaam. All rights reserved.</span>
          <span>Made for local work, in India.</span>
        </div>
      </footer>
      <LiveStatus />
      <nav className="mobile-bottom-nav lg:hidden" aria-label="Bottom navigation">
        {bottomItems.filter((item) => businessFlowAccess || item.to !== "/jobs").map((item) => {
          const Icon = item.icon;
          const active = isActivePath(pathname, item.to);
          return (
            <Link key={item.to} to={item.to} className={active ? "is-active" : ""}>
              {active && (
                <motion.span
                  layoutId="bottom-nav-pill"
                  className="nav-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
              <motion.span
                className="nav-label bottom-icon"
                animate={{ y: active ? -2 : 0, scale: active ? 1.12 : 1 }}
                transition={{ type: "spring", stiffness: 500, damping: 22 }}
              >
                <Icon size={20} strokeWidth={active ? 2.3 : 1.8} />
              </motion.span>
              <span className="nav-label">{t(item.label)}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function PageFrame({
  eyebrow,
  title,
  description,
  action,
  children,
  wide = false,
  hideHeading = false,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  hideHeading?: boolean;
}) {
  return (
    <div className={`page-container ${wide ? "page-wide" : ""}`}>
      {!hideHeading && (
        <div className="page-heading">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h1>{title}</h1>
            {description && <p className="page-description">{description}</p>}
          </div>
          {action && <div className="page-heading-action">{action}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {action}
    </div>
  );
}

export function DemoNotice({
  children = "You’re exploring a demo. No real account or payment is involved.",
  live,
}: {
  children?: ReactNode;
  /** What to show instead when the app is connected to the server. `null` hides the notice there. */
  live?: ReactNode;
}) {
  if (apiEnabled && live === null) return null;
  if (apiEnabled && live !== undefined) children = live;
  return (
    <div className="demo-notice">
      <span className="demo-notice-icon">i</span>
      <span>{children}</span>
    </div>
  );
}

export function pageHead(
  title: string,
  description: string,
  canonicalPath?: string,
  indexable = true,
) {
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { name: "robots", content: indexable ? "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" : "noindex, nofollow" },
      { property: "og:site_name", content: "SaaraKaam" },
      { property: "og:locale", content: "en_IN" },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      ...(canonicalPath ? [{ property: "og:url", content: `https://saarakaam.in${canonicalPath}` }] : []),
      { property: "og:image", content: "https://saarakaam.in/og-image.svg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "SaaraKaam — Har kaam ke liye, sahi insaan" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://saarakaam.in/og-image.svg" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
    ],
    links: canonicalPath
      ? [{ rel: "canonical", href: `https://saarakaam.in${canonicalPath}` }]
      : [],
  };
}
