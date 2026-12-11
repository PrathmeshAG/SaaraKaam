// Plan cards shared by the Business page, the post-job screen and the worker Plans tab.
// Prices are always shown as the full amount that is charged.
import type { ReactNode } from "react";
import { formatINR } from "@/lib/sabkaam";
import { type JobPlan, withGst } from "@/lib/payments";

const lines = (p: JobPlan) => [
  `${p.posts} job ${p.posts === 1 ? "post" : "posts"} · ${p.days} days each`,
  ...(p.applicantsPerJob ? [`Up to ${p.applicantsPerJob} applications on each job`] : []),
  ...p.features.filter((f) => !/job posts?|applications/i.test(f)),
];

/** The free card: one job post for every new business. It gets the smallest paid plan's days and application limit. */
export function FreeJobCard({ smallest, status }: { smallest: JobPlan; status: ReactNode }) {
  return (
    <article className="plan-card is-free notranslate" translate="no">
      <span className="plan-flag is-free">Free</span>
      <h3>Free</h3>
      <p className="plan-tag">Try SaaraKaam with your first job.</p>
      <p className="plan-price">
        <strong>₹0</strong>
        <small>one time</small>
      </p>
      <p className="plan-customers">1 job post</p>
      <ul>
        <li>1 job post for {smallest.days} days</li>
        {smallest.applicantsPerJob ? (
          <li>Up to {smallest.applicantsPerJob} applications on the job</li>
        ) : null}
        <li>No payment or card needed</li>
        <li>Goes live after your business ID is checked</li>
      </ul>
      <div className="plan-note">{status}</div>
    </article>
  );
}

export function JobPlanCard({
  plan,
  active = false,
  dim = false,
  action,
}: {
  plan: JobPlan;
  active?: boolean;
  dim?: boolean;
  action?: ReactNode;
}) {
  const total = withGst(plan.price).total;
  return (
    <article
      className={`plan-card ${plan.highlight ? "is-best" : ""} ${active ? "is-active" : ""} ${dim ? "is-dim" : ""} notranslate`}
      translate="no"
    >
      {plan.highlight && <span className="plan-flag">Most popular</span>}
      <h3>{plan.name}</h3>
      {plan.tagline && <p className="plan-tag">{plan.tagline}</p>}
      <p className="plan-price">
        {plan.mrp && plan.mrp > total ? <s>{formatINR(plan.mrp)}</s> : null}
        <strong>{formatINR(total)}</strong>
        <small>{plan.days === 30 ? "per month" : `for ${plan.days} days`}</small>
      </p>
      <p className="plan-customers">
        {plan.posts} job {plan.posts === 1 ? "post" : "posts"}
      </p>
      <ul>
        {lines(plan).map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      {action}
    </article>
  );
}
