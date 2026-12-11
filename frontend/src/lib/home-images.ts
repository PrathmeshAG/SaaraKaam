export const HOME_IMAGE_PATHS = {
  plumber: "/img/trades/plumber.webp",
  electrician: "/img/trades/electrician.webp",
  carpenter: "/img/trades/carpenter.webp",
  painter: "/img/trades/painter.webp",
  photographer: "/img/trades/photographer.webp",
  "ac-repair": "/img/trades/ac-repair.webp",
  cleaner: "/img/trades/cleaner.webp",
  mover: "/img/trades/mover.webp",
  tutor: "/img/trades/tutor.webp",
  cook: "/img/trades/cook.webp",
  gardener: "/img/trades/gardener.webp",
  "event-helper": "/img/trades/event-helper.webp",
  banner1: "/img/hero-banner.webp",
  banner2: "/img/booking-verified.webp",
  banner3: "/img/booking-confirmed.webp",
} as const;

export type HomeImageSlug = keyof typeof HOME_IMAGE_PATHS;
