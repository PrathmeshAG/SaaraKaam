// A public "shop page" built from the job listings of one employer, plus the owner's business profile.
import { type Job, slugify } from "./sabkaam";
import type { AppState, ShopReview } from "./store";

export type Shop = {
  slug: string;
  name: string;
  category: string;
  location: string;
  address: string;
  mapsUrl: string;
  hours: string;
  about: string;
  photos: string[];
  openings: Job[];
  /** The signed-in person's own business, which they can edit. */
  mine: boolean;
};

/** Employer names carry " (you)" for the person's own listings; the page address does not. */
export const employerName = (employer: string) => employer.replace(/ \(you\)$/, "").trim();
export const shopSlug = (employer: string) => slugify(employerName(employer));

export function findShop(state: AppState, jobs: Job[], slug: string): Shop | null {
  const own = state.business;
  const mine = own.ready && slugify(own.name) === slug;
  const openings = jobs.filter((j) => shopSlug(j.employer) === slug);
  if (!mine && openings.length === 0) return null;
  const first = openings[0];
  if (mine)
    return {
      slug,
      name: own.name,
      category: own.category,
      location: `${own.locality}, ${own.city}`,
      address: own.address,
      mapsUrl: own.mapsUrl,
      hours: own.hours,
      about: own.about,
      photos: own.photos,
      openings,
      mine: true,
    };
  return {
    slug,
    name: employerName(first?.employer ?? slug),
    category: first?.category ?? "Local business",
    location: first?.location ?? "",
    address: first?.extras?.address ?? "",
    mapsUrl: first?.extras?.mapsUrl ?? "",
    hours: first?.extras ? `${first.extras.interviewDays}, ${first.extras.interviewTime}` : "",
    about: "",
    photos: [],
    openings,
    mine: false,
  };
}

export const reviewsFor = (state: AppState, slug: string): ShopReview[] =>
  state.shopReviews.filter((r) => r.shopId === slug);
export const averageRating = (reviews: Pick<ShopReview, "rating">[]) =>
  reviews.length
    ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10
    : 0;
