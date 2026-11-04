import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Clock3, MapPin, Star } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MapLinks } from "@/components/workers/worker-ui";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { containsPhoneNumber } from "@/lib/contact";
import { averageRating, findShop, reviewsFor } from "@/lib/shops";
import { uid } from "@/lib/store";
import { EmptyState, ReportButton } from "./shared";

export function ShopPage({ shopId }: { shopId: string }) {
  const { state, jobs, dispatch } = useDemoState();
  const shop = findShop(state, jobs, shopId);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  if (!shop)
    return (
      <PageFrame title="Shop not found">
        <EmptyState
          title="We couldn’t find that shop."
          text="It may have no openings right now."
          action={
            <Button asChild>
              <Link to="/jobs">Browse jobs</Link>
            </Button>
          }
        />
      </PageFrame>
    );
  const reviews = reviewsFor(state, shopId);
  const avg = averageRating(reviews);
  const mineReview = reviews.find((r) => r.name === state.profile.name);

  const submit = () => {
    if (rating < 1) return setError("Choose 1 to 5 stars.");
    if (text.trim().length < 5) return setError("Write a few words about your visit or interview.");
    if (containsPhoneNumber(text)) return setError("Do not write phone numbers in a review.");
    setError("");
    dispatch({
      type: "reviewShop",
      id: uid("sr"),
      shopId,
      shopName: shop.name,
      rating,
      text,
      at: nowIso(),
    });
    setText("");
    setRating(0);
    toast.success("Review added");
  };

  return (
    <PageFrame
      eyebrow={shop.category}
      title={shop.name}
      description={shop.location}
      action={
        <Button asChild variant="outline">
          <Link to="/jobs">
            <ArrowLeft size={15} /> All jobs
          </Link>
        </Button>
      }
    >
      <div className="detail-grid">
        <div className="detail-main">
          {shop.photos.length > 0 && (
            <section className="detail-section">
              <h3>Photos</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {shop.photos.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`${shop.name} photo ${i + 1}`}
                    loading="lazy"
                    className="aspect-square w-full rounded-lg object-cover"
                  />
                ))}
              </div>
            </section>
          )}
          <section className="detail-section">
            <h3>About</h3>
            <p>{shop.about || "This business has not added a description yet."}</p>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock3 size={12} /> {shop.mine ? "Opening hours" : "Interview days and time"}
                </dt>
                <dd className="font-medium">{shop.hours || "Not added"}</dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin size={12} /> Address
                </dt>
                <dd className="font-medium">
                  {shop.address || "Shared with applicants after they apply"}
                </dd>
              </div>
            </dl>
            {shop.address && (
              <div className="mt-2">
                <MapLinks mapsUrl={shop.mapsUrl} address={`${shop.address}, ${shop.location}`} />
              </div>
            )}
            {shop.mine && (
              <Button asChild variant="outline" size="sm" className="mt-3">
                <Link to="/business">Edit photos, hours and about</Link>
              </Button>
            )}
          </section>
          <section className="detail-section">
            <h3>Openings ({shop.openings.length})</h3>
            {shop.openings.length === 0 ? (
              <p className="text-sm text-muted-foreground">No openings right now.</p>
            ) : (
              <div className="grid gap-2">
                {shop.openings.map((j) => (
                  <Link
                    key={j.id}
                    to="/jobs/$jobId"
                    params={{ jobId: j.id }}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 hover:bg-muted/50"
                  >
                    <span className="min-w-0">
                      <strong className="block truncate text-sm">{j.title}</strong>
                      <small className="text-muted-foreground">
                        {j.salary} · {j.type}
                      </small>
                    </span>
                    <ArrowRight size={15} />
                  </Link>
                ))}
              </div>
            )}
          </section>
          <section className="detail-section">
            <h3>
              Reviews{" "}
              {reviews.length > 0 && (
                <span className="rating">
                  <Star size={13} fill="currentColor" /> {avg.toFixed(1)} ({reviews.length})
                </span>
              )}
            </h3>
            {reviews.length === 0 ? (
              <p className="text-sm text-muted-foreground">No reviews yet.</p>
            ) : (
              <div className="grid gap-3">
                {reviews.map((r) => (
                  <div key={r.id} className="review-quote">
                    <span className="rating">
                      <Star size={13} fill="currentColor" /> {r.rating.toFixed(1)}
                    </span>
                    <p>“{r.text}”</p>
                    <small>{r.name}</small>
                  </div>
                ))}
              </div>
            )}
            {!shop.mine && state.signedIn && (
              <div className="mt-4 grid gap-2 rounded-lg border border-border p-3">
                <strong className="text-sm">
                  {mineReview ? "Update your review" : "Worked or interviewed here?"}
                </strong>
                <div className="flex gap-1" role="radiogroup" aria-label="Your rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={rating === n}
                      aria-label={`${n} star${n > 1 ? "s" : ""}`}
                      onClick={() => setRating(n)}
                      className={rating >= n ? "text-amber-500" : "text-muted-foreground"}
                    >
                      <Star size={22} fill={rating >= n ? "currentColor" : "none"} />
                    </button>
                  ))}
                </div>
                <Textarea
                  rows={3}
                  maxLength={300}
                  aria-label="Your review"
                  placeholder="How was it? Pay on time, behaviour, hours as promised…"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                <div>
                  <Button size="sm" onClick={submit}>
                    Post review
                  </Button>
                </div>
              </div>
            )}
            {!state.signedIn && (
              <p className="mt-3 text-xs text-muted-foreground">Sign in to write a review.</p>
            )}
          </section>
          {!shop.mine && (
            <ReportButton targetType="Listing" targetId={shop.slug} targetName={shop.name} />
          )}
        </div>
      </div>
    </PageFrame>
  );
}
