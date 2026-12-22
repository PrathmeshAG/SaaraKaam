import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Camera,
  Clock3,
  KeyRound,
  ShieldCheck,
  Wallet,
  Wrench,
} from "lucide-react";
import { PageFrame } from "@/components/sabkaam-shell";
import { useDemoState } from "@/lib/demo-state";
import { Button } from "@/components/ui/button";
import { DEFAULT_JOB_PLANS, WORKER_PLANS, withGst } from "@/lib/payments";
import { formatINR } from "@/lib/sabkaam";
import { supportReplyTargetLongLabel } from "@/lib/support-priority";
import { formatWorkerPlanOfferEnd, useWorkerPlanPricing } from "@/lib/worker-plan-pricing";

const STEPS = [
  {
    t: "Pick a worker",
    d: "Compare ratings, price and who is free today. Every profile has a real photo. In a hurry? Choose Urgent and the nearest suitable workers are asked at once.",
  },
  { t: "The worker accepts", d: "Nothing is charged until a worker says yes. The first worker to accept gets the job." },
  {
    t: "You pay a small charge",
    d: "A visit charge (held safely until the job is done) and a platform charge. Both are shown before you pay.",
  },
  {
    t: "Share the 4-digit code",
    d: "When the worker arrives, you give the visit code. It proves the visit happened.",
  },
  {
    t: "Pay the worker directly",
    d: "The work price is agreed with the worker and paid to them. We take no commission on it.",
  },
  {
    t: "Rate the work",
    d: "Confirm the finished job, then rate it if you like. Good ratings help good workers grow.",
  },
];

const TRUST = [
  {
    icon: BadgeCheck,
    t: "ID-checked workers",
    d: "A green tick means our team checked the ID details and photo the worker sent. A clear profile photo is compulsory for every worker.",
  },
  {
    icon: KeyRound,
    t: "Visit code",
    d: "The worker is paid the visit charge only after you confirm the finished job (or 3 hours pass with no problem reported), and the code shows they came.",
  },
  {
    icon: Clock3,
    t: "If the worker does not come",
    d: "One hour after the booked time the booking is cancelled on its own and you get a full refund: visit charge and platform charge. The worker is penalised.",
  },
  {
    icon: ShieldCheck,
    t: "Safe chat",
    d: "Before you book, a customer and a worker talk with ready-made messages only. Typing opens after you book and closes again when the booking ends. Chats about a job with a shop are open.",
  },
  {
    icon: Wallet,
    t: "Clear refunds",
    d: "Refunds go back to the same UPI or card, usually within 5 to 7 working days. The platform charge is not refunded once the worker has arrived.",
  },
  {
    icon: Camera,
    t: "Reports are read",
    d: "Every report goes to our team, who aim to decide within 2 working days.",
  },
];

export function AboutPage() {
  const { businessFlowAccess } = useDemoState();
  const workerPricing = useWorkerPlanPricing();
  return (
    <PageFrame
      eyebrow="About us"
      title="Local people, good work."
      description={businessFlowAccess ? "SaaraKaam helps you book trusted local workers and find jobs near you. Simple, fair and safe for everyone." : "SaaraKaam helps you book trusted local workers for everyday services near you. Simple, fair and safe."}
    >
      <div className="about">
        <section className="about-lead">
          <h2>What is SaaraKaam?</h2>
          <p>
            SaaraKaam is a marketplace for everyday work. Customers book plumbers, electricians,
            carpenters, painters, photographers, cleaners, movers, tutors, cooks, gardeners and
            event helpers. {businessFlowAccess ? "Shops and businesses post local jobs. Workers and job seekers find customers and jobs close to home. " : ""}We are starting in Nagpur and growing across India.
          </p>
          <div className="about-cta">
            <Button asChild size="lg">
              <Link to="/workers" search={{}}>
                Book a worker <ArrowRight size={16} />
              </Link>
            </Button>
            {businessFlowAccess && (
              <Button asChild size="lg" variant="outline">
                <Link to="/jobs">Find work</Link>
              </Button>
            )}
          </div>
        </section>

        <section className="about-story" aria-labelledby="about-story-title">
          <h2 id="about-story-title">Built in Nagpur, for Nagpur</h2>
          <blockquote className="about-story-quote">
            <p>“We are <mark>two engineers from Nagpur</mark>, and SaaraKaam began with a problem we saw right here at home.</p>
            <p>On one side, a family with a leaking tap or a broken switch, asking around for someone they can trust. On the other, a skilled workman with years of experience, waiting for the next customer. Both needed each other. They just had no simple way to meet.</p>
            <p>So we built one. A place where charges are clear, and where <mark>we take no commission on the work price</mark>. What a workman earns through skill and hard work belongs to the workman.</p>
            <p className="about-story-date">
              <span>First launch: Nagpur</span>
              <time dateTime="2026-12-13">13 December 2026</time>
            </p>
            <p>This is only the beginning. Our dream is simple: <mark>every good workman should have work, and every home should have help it can rely on</mark>.”</p>
            <footer className="about-story-signature">The founders, SaaraKaam</footer>
          </blockquote>
        </section>

        <section>
          <h2>How a booking works</h2>
          <ol className="about-steps">
            {STEPS.map((s, i) => (
              <li key={s.t}>
                <span>{i + 1}</span>
                <strong>{s.t}</strong>
                <small>{s.d}</small>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h2>Why you can trust it</h2>
          <div className="about-grid">
            {TRUST.map(({ icon: Icon, t, d }) => (
              <article key={t}>
                <Icon size={22} aria-hidden="true" />
                <h3>{t}</h3>
                <p>{t === "Safe chat" && !businessFlowAccess ? d.replace(" Chats about a job with a shop are open.", "") : d}</p>
              </article>
            ))}
          </div>
        </section>

        <section>
          <h2>
            <Wrench size={20} aria-hidden="true" /> For workers
          </h2>
          <p className="about-p">
            Join free and get your first customer free. After that, choose a plan. A plan brings
            customers, and its perks last until those customers are used. We
            take no commission on your work price.
          </p>
          {workerPricing.loading && <p role="status">Loading current worker plan prices…</p>}
          {workerPricing.error && <div role="alert"><p>{workerPricing.error}</p><Button type="button" variant="outline" onClick={() => void workerPricing.reload()}>Retry</Button></div>}
          {workerPricing.plans && <div className="about-plans">
            {WORKER_PLANS.map((p) => {
              const price = workerPricing.plans?.find((item) => item.id === p.id);
              if (!price) return null;
              return <article key={p.id}>
                <h3>{p.name}</h3>
                <p className="about-price">
                  {price.offerActive && <><small className="plan-launch-offer">Launch offer</small> <s>{formatINR(price.actualPrice ?? price.price)}</s>{" "}</>}
                  <strong>{formatINR(price.price)}</strong>
                </p>
                {price.offerActive && price.offerEndsAt && <p className="about-note">Offer ends {formatWorkerPlanOfferEnd(price.offerEndsAt)}</p>}
                <p className="about-note">{p.customers} customers</p>
                <ul>
                  {p.features.slice(1).map((f) => (
                    <li key={f}>
                      {p.id === "ustaad" && f.startsWith("Priority support:")
                        ? `Priority support: we reply within ${supportReplyTargetLongLabel()} when you send a request from the Support page`
                        : f}
                    </li>
                  ))}
                </ul>
              </article>;
            })}
          </div>}
          <p className="about-p">
            Arrive on time. If you do not reach the customer within an hour of the booked time, the
            booking is cancelled, the customer is fully refunded, you lose one customer, and three
            missed bookings pause your profile. Your wallet collects the visit charge of every
            finished job, and you can withdraw to your own UPI ID.
          </p>
          <Button asChild variant="outline">
            <Link to="/worker/setup">Become a worker</Link>
          </Button>
        </section>

        {businessFlowAccess && (
        <section>
          <h2>
            <BriefcaseBusiness size={20} aria-hidden="true" /> For businesses and job seekers
          </h2>
          <p className="about-p">
            Job seekers pay nothing. A business posts its first job free, then picks a monthly plan.
            Each plan limits the applications on one job, so reviewing stays easy. Businesses whose
            ID we checked get a “Verified business” tag.
          </p>
          <div className="about-plans">
            {DEFAULT_JOB_PLANS.map((p) => (
              <article key={p.id}>
                <h3>{p.name}</h3>
                <p className="about-price">
                  <strong>{formatINR(withGst(p.price).total)}</strong>{" "}
                  <small>per month</small>
                </p>
                <p className="about-note">{p.posts} job posts</p>
                <ul>
                  <li>Up to {p.applicantsPerJob} applications on each job</li>
                </ul>
              </article>
            ))}
          </div>
          <div className="about-cta">
            <Button asChild variant="outline">
              <Link to="/business">For businesses</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/post-job">Post a job</Link>
            </Button>
          </div>
        </section>
        )}

        <section className="about-fair">
          <h2>Fair rules, in one place</h2>
          <ul>
            <li>
              The platform charge is our service fee. It is not refunded after the worker has
              arrived and the visit code is entered.
            </li>
            <li>
              If you cancel early enough, the visit charge comes back. If you cancel late, it goes
              to the worker.
            </li>
            <li>If the worker does not come, you get everything back.</li>
            {businessFlowAccess && <li>Plans and job packs cannot be refunded once used.</li>}
          </ul>
          <p>
            Read the full{" "}
            <Link to="/legal/$slug" params={{ slug: "refund" }}>
              Refund & Cancellation Policy
            </Link>
            ,{" "}
            <Link to="/legal/$slug" params={{ slug: "terms" }}>
              Terms
            </Link>
            ,{" "}
            <Link to="/legal/$slug" params={{ slug: "privacy" }}>
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link to="/legal/$slug" params={{ slug: "rules" }}>
              Rules
            </Link>
            . Questions? Visit <Link to="/support">Help & support</Link> or the{" "}
            <Link to="/legal/$slug" params={{ slug: "grievance" }}>
              Grievance page
            </Link>
            .
          </p>
        </section>
      </div>
    </PageFrame>
  );
}
