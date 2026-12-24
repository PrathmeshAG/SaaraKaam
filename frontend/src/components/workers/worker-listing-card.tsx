import { Link, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, ChevronRight, Clock3 } from "lucide-react";
import { RatingBadge, TravelNote, WorkerAvatar } from "@/components/workers/worker-ui";
import { useDemoState } from "@/lib/demo-state";
import { canBook } from "@/lib/session";
import { useCategories } from "@/lib/use-categories";
import { availabilityText } from "@/lib/schedule";
import { useNow } from "@/lib/use-now";
import { formatINR } from "@/lib/sabkaam";
import { workerProfileParam, workerProfilePath } from "@/lib/worker-seo";
import { highlights, isFreeVisit, isPremium, startFrom, tradeOf, visitCharge, type RankContext, type Worker } from "@/lib/workers";

export function WorkerListingCard({ worker, ctx }: { worker: Worker; ctx: RankContext }) {
  const { categories } = useCategories();
  const serviceCategory = categories.find((item) => item.slug === worker.trade);
  const trade = tradeOf(serviceCategory?.pricingLike ?? worker.trade);
  const { state } = useDemoState();
  const navigate = useNavigate();
  const nowMs = useNow(60000);
  const availability = nowMs > 0 ? availabilityText(worker, new Date(nowMs)) : "";
  const chips = highlights(worker, ctx);
  const freeVisit = isFreeVisit(worker, state.adminSettings.newWorkerVisits);
  const from = startFrom(worker) ?? worker.price;

  return (
    <Link
      to="/workers/$workerId"
      params={{ workerId: workerProfileParam(worker) }}
      data-reveal
      className={isPremium(worker) ? "wl-card is-premium" : "wl-card"}
    >
      <div className="wl-card-top">
        <WorkerAvatar worker={worker} size={56} />
        <div className="wl-card-identity">
          <div className="wl-card-name-row">
            <h3>{worker.name}</h3>
            {isPremium(worker) && <span className="wl-premium-pill">Premium</span>}
            {worker.verified && (
              <span className="wl-verified-pill">
                <BadgeCheck size={12} /> ID Verified
              </span>
            )}
          </div>
          <p>{trade?.label ?? serviceCategory?.name ?? worker.trade} · {worker.experienceYears} yrs · {worker.jobsDone} jobs</p>
        </div>
        <div className="wl-card-rating">
          <RatingBadge worker={worker} />
        </div>
      </div>

      {(worker.bio || worker.headline) && (
        <p className="wl-card-bio">{worker.bio || worker.headline}</p>
      )}

      <div className="wl-card-meta">
        <TravelNote
          worker={worker}
          city={ctx.city}
          area={ctx.area}
          {...(ctx.budget ? { budget: ctx.budget } : {})}
        />
        {availability && (
          <span className={availability === "Free today" ? "is-free" : ""}>
            <Clock3 size={12} /> {availability}
          </span>
        )}
      </div>

      {chips.length > 0 && (
        <div className="wl-card-chips">
          {chips.slice(0, 3).map((chip) => (
            <span key={chip}>{chip}</span>
          ))}
        </div>
      )}

      <div className="wl-card-footer">
        {from > 0 && (
          <span className="wl-card-price">
            <small>Starting price</small>
            <strong>{formatINR(from)}</strong>
          </span>
        )}
        <span className="wl-card-price">
          <small>Visit charge</small>
          <strong>{freeVisit ? "Free" : formatINR(visitCharge(worker))}</strong>
        </span>
        <span
          className="wl-card-book"
          onClick={(event) => {
            // Signed out, or the sign-in has lapsed: ask for sign in now, then come back to this worker.
            if (canBook(state.signedIn)) return;
            event.preventDefault();
            event.stopPropagation();
            void navigate({ to: "/welcome", search: { next: workerProfilePath(worker) } });
          }}
        >
          Book <ChevronRight size={15} />
        </span>
      </div>
    </Link>
  );
}
