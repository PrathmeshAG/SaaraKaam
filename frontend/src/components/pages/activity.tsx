import { apiEnabled } from "@/lib/api";
import { Link } from "@tanstack/react-router";
import { ArrowRight, BriefcaseBusiness, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { jobs, nextApplicationStatus } from "@/lib/sabkaam";
import { ConfirmDialog, EmptyState, StatusChip, Time } from "./shared";

const TABS = ["All activity", "Applications", "My work posts", "Saved jobs"] as const;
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
  const { state, dispatch, getJob, businessFlowAccess } = useDemoState();
  const [tab, setTab] = useState<Tab>("All activity");
  const [pending, setPending] = useState<{
    title: string;
    text: string;
    label: string;
    run: () => void;
  } | null>(null);
  const visibleApplications = businessFlowAccess ? state.applications : [];
  const visibleListings = businessFlowAccess
    ? state.listings
    : state.listings.filter((listing) => listing.kind !== "Job");
  const saved = businessFlowAccess
    ? state.savedJobs
        .map((id) => jobs.find((job) => job.id === id))
        .filter((job): job is NonNullable<typeof job> => Boolean(job))
    : [];
  const tabs = businessFlowAccess
    ? TABS
    : TABS.filter((item) => item === "All activity" || item === "My work posts");
  const visibleTab =
    !businessFlowAccess && (tab === "Applications" || tab === "Saved jobs") ? "All activity" : tab;
  const at = () => nowIso();

  const entries = useMemo<Entry[]>(() => {
    const apps: Entry[] = visibleApplications.map((app) => ({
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
          {!apiEnabled &&
            !["Withdrawn", "Not selected", "Interview scheduled"].includes(app.status) && (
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
    const posts: Entry[] = visibleListings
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
                    text: businessFlowAccess
                      ? "It stops appearing in Find work. You can post again any time."
                      : "It stops appearing on your workman profile. You can post again any time.",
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
    return [...apps, ...posts].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [visibleApplications, visibleListings, dispatch, getJob]);

  const shown = visibleTab === "All activity" ? entries : entries.filter((e) => e.kind === visibleTab);
  const counts: Record<Tab, number> = {
    "All activity": entries.length,
    Applications: visibleApplications.length,
    "My work posts": visibleListings.filter((l) => l.source === "user").length,
    "Saved jobs": saved.length,
  };
  const icon = (kind: Entry["kind"]) =>
    kind === "Applications" ? <BriefcaseBusiness size={17} /> : <UsersRound size={17} />;
  const cls = (kind: Entry["kind"]) =>
    kind === "Applications" ? "activity-job" : "activity-post";

  return (
    <PageFrame
      eyebrow="Your space"
      title="Activity"
      description="A clear view of the work, people and plans you’re moving forward."
    >
      <DemoNotice live={null}>
        Activity is saved locally in this browser for your demo. “Simulate” and “Mark as done” are
        demo controls standing in for other people.
      </DemoNotice>
      <div
        className="activity-stats"
        style={{ gridTemplateColumns: businessFlowAccess ? undefined : "minmax(0, 1fr)" }}
      >
        {businessFlowAccess && (
          <span>
            <strong>{counts.Applications}</strong>
            <small>Applications</small>
          </span>
        )}
        <span>
          <strong>{counts["My work posts"]}</strong>
          <small>Work posts</small>
        </span>
        {businessFlowAccess && (
          <span>
            <strong>{counts["Saved jobs"]}</strong>
            <small>Saved jobs</small>
          </span>
        )}
      </div>
      <div className="filter-tabs activity-tabs" role="tablist" aria-label="Activity type">
        {tabs.map((item) => (
          <Button
            key={item}
            role="tab"
            aria-selected={visibleTab === item}
            variant={visibleTab === item ? "default" : "outline"}
            size="sm"
            onClick={() => setTab(item)}
          >
            {item} <span className="tab-count">{counts[item]}</span>
          </Button>
        ))}
      </div>
      {visibleTab === "Saved jobs" ? (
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
            visibleTab === "All activity"
              ? "Your next step starts nearby."
              : `No ${tab.toLowerCase()} yet.`
          }
          text={
            businessFlowAccess
              ? "When you apply for a job or post work, you’ll find it here."
              : "Your work posts and service activity will appear here."
          }
          action={
            businessFlowAccess ? (
              <Button asChild>
                <Link to="/jobs">
                  Explore what’s nearby <ArrowRight size={15} />
                </Link>
              </Button>
            ) : undefined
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
