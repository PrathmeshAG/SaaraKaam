/** The pictures that ship with the app (public/img). Each one is decorative, so a missing file simply shows nothing. */
export type Pic =
  | "booking-confirmed"
  | "booking-verified"
  | "family-welcome"
  | "hero-banner"
  | "notifications"
  | "quick-payout"
  | "rate-review"
  | "schedule-service"
  | "secure-payments"
  | "shop-front-hiring"
  | "shop-owner-counter"
  | "shop-owner-tablet"
  | "worker-handshake"
  | "worker-profile"
  | "jobs/delivery"
  | "jobs/event-registration"
  | "jobs/kitchen-helper"
  | "jobs/office-assistant"
  | "jobs/security-guard"
  | "jobs/store-helper";

export function Illustration({
  name,
  className = "",
  eager = false,
}: {
  name: Pic;
  className?: string;
  eager?: boolean;
}) {
  return (
    <img
      src={`/img/${name}.webp`}
      alt=""
      aria-hidden="true"
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={`block rounded-2xl object-cover ${className}`}
      onError={(e) => {
        e.currentTarget.style.display = "none";
      }}
    />
  );
}

/** Which job picture suits a listing, from its category and title. No picture when nothing fits (never a wrong one). */
export function jobPic(category: string, title = ""): Pic | null {
  const t = `${category} ${title}`.toLowerCase();
  if (/deliver|courier|rider|logistic|driver/.test(t)) return "jobs/delivery";
  if (/security|guard|watchman/.test(t)) return "jobs/security-guard";
  if (/kitchen|cook|chef|restaurant|food|cafe|hotel|helper.*dish|waiter/.test(t))
    return "jobs/kitchen-helper";
  if (/event|registration|wedding|usher|promoter/.test(t)) return "jobs/event-registration";
  if (/office|admin|data entry|reception|clerk|accounts|computer/.test(t))
    return "jobs/office-assistant";
  if (/store|shop|retail|sales|counter|cashier|showroom/.test(t)) return "jobs/store-helper";
  return null;
}
