import { Link } from "@tanstack/react-router";
import { ArrowRight, BriefcaseBusiness, Star, UsersRound, Wrench } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { formatINR, jobs, nextApplicationStatus } from "@/lib/sabkaam";
import { ConfirmDialog, EmptyState, StatusChip, Time } from "./shared";

const TABS = ["All activity", "Applications", "My work posts", "Bookings", "Saved jobs"] as const;
type Tab = (typeof TABS)[number];

type Entry = {
  id: string;
  kind: Exclude<Tab, "All activity">;
  at: string;
  title: string;
  context: string;
  status: string;
  reason?: string;
  actions: React.ReactNode;
};

export function ActivityPage() {
  const { state, dispatch, getJob } = useDemoState();
  const [tab, setTab] = useState<Tab>("All activity");
  const [pending, setPending] = useState<{
    title: string;
    text: string;
    label: string;
    run: () => void;
  } | null>(null);
  const saved = state.savedJobs
    .map((id) => jobs.find((j) => j.id === id))
    .filter((j): j is NonNullable<typeof j> => Boolean(j));
  const at = () => nowIso();

  const entries = useMemo<Entry[]>(() => {
    const apps: Entry[] = state.applications.map((app) => ({
      id: app.id,
      kind: "Applications",
      at: app.at,
      title: app.title,
      context: app.employer,
      status: app.status,
      actions: (
        <>
          <Button asChild variant="outline" size="sm">
            <Link to="/jobs/$jobId" params={{ jobId: app.jobId }}>
              View job
            </Link>
          </Button>
          {!["Withdrawn", "Not selected", "Interview scheduled"].includes(app.status) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const next = nextApplicationStatus(app.status);
                const x = getJob(app.jobId)?.extras;
                const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
                dispatch({
                  type: "advanceApplication",
                  id: app.id,
                  at: at(),
                  ...(next === "Interview scheduled" && x
                    ? {
                        interview: {
                          date: tomorrow,
                          time: "11:00",
                          address: x.address,
                          mapsUrl: x.mapsUrl,
                          hrName: x.hrName,
                          hrPhone: x.hrPhone,
                          bring: x.bring,
                          message: "Please come on time and ask for HR at the counter.",
                          response: "Pending" as const,
                        },
                      }
                    : {}),
                });
                toast("Employer update simulated", {
                  description: "Demo control: moves the application one step.",
                });
              }}
            >
              Simulate employer update
            </Button>
          )}
          {!["Withdrawn", "Not selected"].includes(app.status) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setPending({
                  title: "Withdraw this application?",
                  text: `${app.employer} will no longer see it.`,
                  label: "Withdraw",
                  run: () => {
                    dispatch({ type: "withdrawApplication", id: app.id });
                    toast("Application withdrawn");
                  },
                })
              }
            >
              Withdraw
            </Button>
          )}
        </>
      ),
    }));
    const posts: Entry[] = state.listings
      .filter((l) => l.source === "user")
      .map((post) => ({
        id: post.id,
        kind: "My work posts",
        at: post.createdAt,
        title: post.title,
        context: `${post.workKind ?? "Work post"} · ${post.category}`,
        status: post.status,
        reason: post.reason,
        actions: (
          <>
            {post.status === "Live" && (
              <Button asChild variant="outline" size="sm">
                <Link to="/jobs/$jobId" params={{ jobId: post.id }}>
                  View listing
                </Link>
              </Button>
            )}
            {(post.status === "Live" || post.status === "Pending review") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setPending({
                    title: "Close this post?",
                    text: "It stops appearing in Find work. You can post again any time.",
                    label: "Close post",
                    run: () => {
                      dispatch({ type: "closeListing", id: post.id });
                      toast("Post closed");
                    },
                  })
                }
              >
                Close post
              </Button>
            )}
          </>
        ),
      }));
    const bookings: Entry[] = state.bookings.map((b) => ({
      id: b.id,
      kind: "Bookings",
      at: b.createdAt,
      title: b.service,
      context: `with ${b.provider} · ${b.date}, ${b.time} · ${formatINR(b.total)}`,
      status: b.status,
      actions: (
        <>
          {b.status === "Awaiting payment" && (
            <Button asChild size="sm">
              <Link to="/checkout" search={{ booking: b.id }}>
                Pay now <ArrowRight size={13} />
              </Link>
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <Link to="/bookings/$bookingId" params={{ bookingId: b.id }}>
              {b.status === "Completed" && !b.rating ? "Rate & receipt" : "View booking"}
            </Link>
          </Button>
          {b.status === "Completed" && b.rating > 0 && (
            <span className="rating-done">
              <Star size={13} fill="currentColor" /> You rated {b.rating}/5
            </span>
          )}
        </>
      ),
    }));
    return [...apps, ...posts, ...bookings].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [state.applications, state.listings, state.bookings, dispatch, getJob]);

  const shown = tab === "All activity" ? entries : entries.filter((e) => e.kind === tab);
  const counts: Record<Tab, number> = {
    "All activity": entries.length,
    Applications: state.applications.length,
    "My work posts": state.listings.filter((l) => l.source === "user").length,
    Bookings: state.bookings.length,
    "Saved jobs": saved.length,
  };
  const icon = (kind: Entry["kind"]) =>
    kind === "Bookings" ? (
      <Wrench size={17} />
    ) : kind === "Applications" ? (
      <BriefcaseBusiness size={17} />
    ) : (
      <UsersRound size={17} />
    );
  const cls = (kind: Entry["kind"]) =>
    kind === "Bookings"
      ? "activity-booking"
      : kind === "Applications"
        ? "activity-job"
        : "activity-post";

  return (
    <PageFrame
      eyebrow="Your space"
      title="Activity"
      description="A clear view of the work, people and plans you’re moving forward."
    >
      <DemoNotice live={"Payments are demo only. “Simulate” controls are for testing."}>
        Activity is saved locally in this browser for your demo. “Simulate” and “Mark as done” are
        demo controls standing in for other people.
      </DemoNotice>
      <div className="activity-stats">
        <span>
          <strong>{counts.Applications}</strong>
          <small>Applications</small>
        </span>
        <span>
          <strong>{counts["My work posts"]}</strong>
          <small>Work posts</small>
        </span>
        <span>
          <strong>{counts.Bookings}</strong>
          <small>Bookings</small>
        </span>
        <span>
          <strong>{counts["Saved jobs"]}</strong>
          <small>Saved jobs</small>
        </span>
      </div>
      <div className="filter-tabs activity-tabs" role="tablist" aria-label="Activity type">
        {TABS.map((item) => (
          <Button
            key={item}
            role="tab"
            aria-selected={tab === item}
            variant={tab === item ? "default" : "outline"}
            size="sm"
            onClick={() => setTab(item)}
          >
            {item} <span className="tab-count">{counts[item]}</span>
          </Button>
        ))}
      </div>
      {tab === "Saved jobs" ? (
        saved.length ? (
          <div className="activity-list">
            {saved.map((job) => (
              <article key={job.id} className="activity-card">
                <span className="activity-entry-icon activity-job">
                  <BriefcaseBusiness size={17} />
                </span>
                <span className="activity-entry-main">
                  <strong>{job.title}</strong>
                  <small>
                    {job.employer} · {job.salary}
                  </small>
                </span>
                <div className="activity-actions">
                  <Button asChild size="sm">
                    <Link to="/jobs/$jobId" params={{ jobId: job.id }}>
                      Open
                    </Link>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => dispatch({ type: "toggleSaved", id: job.id })}
                  >
                    Remove
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No saved jobs yet."
            text="Tap the heart on a job to keep it here."
            action={
              <Button asChild>
                <Link to="/jobs">
                  Find work <ArrowRight size={15} />
                </Link>
              </Button>
            }
          />
        )
      ) : shown.length ? (
        <div className="activity-list">
          {shown.map((entry) => (
            <article key={entry.id} className="activity-card activity-card-rich">
              <span className={`activity-entry-icon ${cls(entry.kind)}`}>{icon(entry.kind)}</span>
              <span className="activity-entry-main">
                <strong>{entry.title}</strong>
                <small>
                  {entry.context} · <Time iso={entry.at} mode="date" />
                </small>
                {entry.reason && <small className="reason">{entry.reason}</small>}
              </span>
              <StatusChip status={entry.status} />
              <div className="activity-actions">{entry.actions}</div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          image="schedule-service"
          title={
            tab === "All activity"
              ? "Your next step starts nearby."
              : `No ${tab.toLowerCase()} yet.`
          }
          text="When you apply, post work or book a local professional, you’ll find it here."
          action={
            <Button asChild>
              <Link to={tab === "Bookings" ? "/workers" : "/jobs"}>
                Explore what’s nearby <ArrowRight size={15} />
              </Link>
            </Button>
          }
        />
      )}
      <ConfirmDialog
        open={Boolean(pending)}
        onOpenChange={(open) => !open && setPending(null)}
        title={pending?.title ?? ""}
        description={pending?.text ?? ""}
        confirmLabel={pending?.label ?? "Confirm"}
        destructive
        onConfirm={() => pending?.run()}
      />
    </PageFrame>
  );
}
