import { PinView } from "@/components/location-pin-picker";
import { directionsLink, pinLink, validPin } from "@/lib/place";
import { Link } from "@tanstack/react-router";
import {
  BadgeCheck,
  Clock3,
  ExternalLink,
  ChevronRight,
  Facebook,
  Instagram,
  MapPin,
  MessageSquareText,
  Navigation,
  Phone,
  Plane,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { availabilityText } from "@/lib/schedule";
import { useNow } from "@/lib/use-now";
import { useDemoState } from "@/lib/demo-state";
import { isFreeVisit, visitCharge } from "@/lib/workers";
import { Button } from "@/components/ui/button";
import {
  facebookUrl,
  formatPhone,
  instagramUrl,
  maskPhone,
  parseFacebook,
  parseInstagram,
  smsUrl,
  telUrl,
  whatsappUrl,
} from "@/lib/contact";
import { isSafeMapsUrl, mapsDirectionsUrl, mapsSearchUrl } from "@/lib/geo";
import { formatINR, isDemoPhone } from "@/lib/sabkaam";
import {
  type RankContext,
  type Worker,
  highlights,
  isPro,
  serveability,
  tradeOf,
  travelLabel,
} from "@/lib/workers";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");

const TONES: Record<string, string> = {
  mint: "bg-emerald-100 text-emerald-900",
  peach: "bg-orange-100 text-orange-900",
  sky: "bg-sky-100 text-sky-900",
  lavender: "bg-violet-100 text-violet-900",
};

export function WorkerAvatar({ worker, size = 56 }: { worker: Worker; size?: number }) {
  const tone = TONES[tradeOf(worker.trade)?.tone ?? "mint"] ?? "";
  return worker.photo ? (
    <img
      src={worker.photo}
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-full object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 place-items-center rounded-full font-bold ${tone}`}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials(worker.name)}
    </span>
  );
}

export function RatingBadge({ worker }: { worker: Pick<Worker, "rating" | "reviews"> }) {
  if (!worker.reviews)
    return (
      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-semibold text-sky-900">
        New
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700">
      <Star size={13} fill="currentColor" /> {worker.rating.toFixed(1)}
      <span className="font-normal text-muted-foreground">({worker.reviews})</span>
    </span>
  );
}

export function TravelNote({
  worker,
  city,
  budget = 0,
}: {
  worker: Worker;
  city: string;
  budget?: number;
}) {
  const s = serveability(worker, city, budget);
  if (s.kind === "local")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <MapPin size={12} /> {worker.area}, {worker.city}
      </span>
    );
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs ${s.ok ? "text-sky-800" : "text-destructive"}`}
    >
      <Plane size={12} /> {s.ok ? s.message : `Does not come to ${city}`}
    </span>
  );
}

export function WorkerCard({ worker, ctx }: { worker: Worker; ctx: RankContext }) {
  const trade = tradeOf(worker.trade);
  const chips = highlights(worker, ctx);
  const nowMs = useNow(60000);
  const availability = nowMs > 0 ? availabilityText(worker, new Date(nowMs)) : "";
  const free = availability === "Free today";
  const { state } = useDemoState();
  const freeVisit = isFreeVisit(worker, state.adminSettings.newWorkerVisits);
  return (
    <Link to="/workers/$workerId" params={{ workerId: worker.id }} data-reveal className="wc">
      <div className="wc-top">
        <WorkerAvatar worker={worker} size={64} />
        <div className="wc-id">
          <h3>
            <span className="truncate">{worker.name}</span>
            {worker.verified && <BadgeCheck size={16} className="wc-tick" aria-label="Verified" />}
            {isPro(worker) && <span className="pro-mark">Pro</span>}
          </h3>
          <p>
            {trade?.label} · {worker.experienceYears} yrs · {worker.jobsDone} jobs
          </p>
          <RatingBadge worker={worker} />
        </div>
        {freeVisit ? <span className="wc-badge is-new">₹0 visit</span> : null}
      </div>
      <p className="wc-headline">{worker.headline}</p>
      <div className="wc-meta">
        <TravelNote
          worker={worker}
          city={ctx.city}
          {...(ctx.budget ? { budget: ctx.budget } : {})}
        />
        {nowMs > 0 && (
          <span className={free ? "is-free" : ""}>
            <Clock3 size={12} /> {availability}
          </span>
        )}
      </div>
      {chips.length > 0 && (
        <div className="wc-chips">
          {chips.slice(0, 3).map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      )}
      <div className="wc-foot">
        <span>
          <small>from</small>
          <strong>{formatINR(worker.price)}</strong>
          <small>{tradeOf(worker.trade)?.unit.replace("per ", "/")}</small>
        </span>
        <em>
          Book <ChevronRight size={14} />
        </em>
      </div>
    </Link>
  );
}

// ---------- Contact ----------
const demoToast = (what: string) =>
  toast("Demo profile", {
    description: `${what} is switched off for sample profiles, so no real person gets called.`,
  });

type ContactProps = {
  worker: Worker;
  /** Phone numbers are shown and dialled only when true (after a confirmed booking, or if admin allows). */
  unlocked: boolean;
  /** Prefilled text for SMS / WhatsApp. */
  message?: string;
};
/** Call, SMS and WhatsApp buttons. Locked ones explain why instead of silently doing nothing. */
export function ContactActions({ worker, unlocked, message = "" }: ContactProps) {
  const c = worker.contact;
  const demo = isDemoPhone(c.phone);
  if (!unlocked)
    return (
      <div className="rounded-lg border border-dashed border-border bg-muted/40 p-3 text-xs text-muted-foreground">
        <strong className="block text-foreground">
          Call, SMS and WhatsApp unlock after {worker.name.split(" ")[0]} accepts your booking.
        </strong>
        This keeps both sides safe and your payment protected. Until then you can see their work on
        Instagram or Facebook.
      </div>
    );
  const first = worker.name.split(" ")[0];
  const act = (label: string, href: string) =>
    demo ? (
      <Button type="button" variant="outline" size="sm" onClick={() => demoToast(label)}>
        {label === "Call" ? <Phone size={14} /> : <MessageSquareText size={14} />} {label}
      </Button>
    ) : (
      <Button asChild variant="outline" size="sm">
        <a
          href={href}
          {...(label === "WhatsApp" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        >
          {label === "Call" ? <Phone size={14} /> : <MessageSquareText size={14} />} {label}
        </a>
      </Button>
    );
  return (
    <div>
      <p className="mb-2 text-sm font-medium">
        {first}&rsquo;s number:{" "}
        <span className="tabular-nums">{demo ? maskPhone(c.phone) : formatPhone(c.phone)}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {c.allowCall && act("Call", telUrl(c.phone))}
        {c.allowSms && act("SMS", smsUrl(c.phone, message))}
        {c.allowWhatsapp && act("WhatsApp", whatsappUrl(c.whatsapp || c.phone, message))}
      </div>
    </div>
  );
}

/** Instagram / Facebook buttons. Public: seeing past work is how people choose a photographer or painter. */
export function SocialLinks({ worker }: { worker: Worker }) {
  const ig = parseInstagram(worker.contact.instagram);
  const fb = parseFacebook(worker.contact.facebook);
  if (!ig && !fb) return null;
  const demo = worker.source === "seed";
  const item = (label: string, handle: string, href: string, icon: React.ReactNode) =>
    demo ? (
      <Button
        key={label}
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          toast(`${label} link`, {
            description: `On a real profile this opens ${label} (${handle}) in a new tab.`,
          })
        }
      >
        {icon} {label}
      </Button>
    ) : (
      <Button key={label} asChild variant="outline" size="sm">
        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
          {icon} {label} <ExternalLink size={12} />
        </a>
      </Button>
    );
  return (
    <div className="flex flex-wrap gap-2">
      {ig && item("Instagram", `@${ig}`, instagramUrl(ig), <Instagram size={14} />)}
      {fb && item("Facebook", fb, facebookUrl(fb), <Facebook size={14} />)}
    </div>
  );
}

/**
 * "Open in Google Maps" and "Directions". When the customer pinned the exact spot, both go to that pin
 * and (with showMap) a small map shows it; otherwise they search the written address.
 */
export function MapLinks({
  mapsUrl,
  address,
  lat,
  lng,
  showMap = false,
}: {
  mapsUrl: string;
  address: string;
  lat?: number | undefined;
  lng?: number | undefined;
  showMap?: boolean;
}) {
  const pin =
    lat !== undefined && lng !== undefined && validPin({ lat, lng }) ? { lat, lng } : null;
  const open = pin
    ? pinLink(pin)
    : mapsUrl && isSafeMapsUrl(mapsUrl)
      ? mapsUrl
      : mapsSearchUrl(address);
  return (
    <div className="grid gap-2">
      {pin && showMap && <PinView pin={pin} />}
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <a href={open} target="_blank" rel="noopener noreferrer">
            <MapPin size={14} /> {pin ? "Open the pin in Google Maps" : "Open in Google Maps"}
          </a>
        </Button>
        <Button asChild variant="outline" size="sm">
          <a
            href={pin ? directionsLink(pin) : mapsDirectionsUrl(address)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Navigation size={14} /> Directions
          </a>
        </Button>
      </div>
    </div>
  );
}
