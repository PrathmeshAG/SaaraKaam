// Jobs board on the server: listings, applications, saved jobs, the business profile and its applicants.
import { proofOf } from "@/lib/server-sync";
import { YOU_ID, type ListingRecord } from "@/lib/admin-data";
import { api } from "@/lib/api";
import type { ClientModule } from "@/lib/modules";
import type { Application, Interview } from "@/lib/sabkaam";
import { emptyBusiness, type AdminBusiness, type AppState, type JobApplicant } from "@/lib/store";

type ServerListing = Omit<ListingRecord, "ownerId"> & { ownerId: string };
type ServerApplication = Application & {
  applicantId: string;
  applicantName: string;
  ownerId: string;
  decision: "" | "Shortlisted" | "Declined";
  resume?: import("@/lib/resume").Resume;
  resumeFileName?: string;
};
type JobsSnapshot = {
  listings: ServerListing[];
  applications: ServerApplication[];
  applicants: ServerApplication[];
  saved: string[];
  business: Partial<AppState["business"]> | null;
  jobCredits?: AppState["jobPostCredits"];
  freeFirstPostUsed?: boolean;
};

const asRecord = (l: ServerListing, mine: boolean): ListingRecord => ({
  ...l,
  ownerId: mine ? YOU_ID : l.ownerId,
});
/** Own listings and other people's public ones, plus the built-in samples. */
const mergeListings = (state: AppState, own: ListingRecord[], feed: ListingRecord[]) => {
  const ids = new Set(own.map((l) => l.id));
  return [
    ...own,
    ...feed.filter((l) => !ids.has(l.id)),
    ...state.listings.filter((l) => l.source === "seed"),
  ];
};

const post = (path: string, body: unknown = {}, method = "POST") => api(path, { method, body });

export const jobsModule: ClientModule = {
  name: "jobs",

  apply(state, x) {
    const s = x as JobsSnapshot;
    const own = s.listings.map((l) => asRecord(l, true));
    const feedOthers = state.listings.filter(
      (l) => l.source === "user" && l.ownerId !== YOU_ID && l.status === "Live",
    );
    const applicants: Record<string, JobApplicant[]> = {};
    const decisions: AppState["applicantDecisions"] = {};
    const invites: AppState["interviewInvites"] = {};
    for (const a of s.applicants) {
      if (a.status === "Withdrawn") continue;
      (applicants[a.jobId] ??= []).push({
        id: a.id,
        userId: a.applicantId,
        name: a.applicantName,
        headline: a.note ? a.note.slice(0, 80) : "No note added",
        experience: a.availability || "Availability not given",
        skills: a.expectedPay ? [`Expects ${a.expectedPay}`] : [],
        ...(a.resume ? { resume: a.resume } : {}),
        ...(a.resumeFileName ? { resumeFile: a.resumeFileName } : {}),
      });
      if (a.decision) decisions[a.id] = a.decision;
      if (a.interview) invites[a.id] = a.interview as Interview;
    }
    return {
      ...state,
      listings: mergeListings(state, own, feedOthers),
      applications: s.applications.map((a): Application => {
        const {
          applicantId: _i,
          applicantName: _n,
          ownerId: _o,
          decision: _d,
          resume: _r,
          resumeFileName: _f,
          ...rest
        } = a;
        return rest;
      }),
      savedJobs: s.saved,
      business: s.business
        ? { ...state.business, ...s.business, ready: Boolean(s.business.name) }
        : emptyBusiness(),
      jobPostCredits: s.jobCredits ?? null,
      freeFirstPostUsed: Boolean(s.freeFirstPostUsed),
      jobApplicants: applicants,
      applicantDecisions: decisions,
      interviewInvites: invites,
    };
  },

  applyAdmin(state, data) {
    const d = data as { listings: ServerListing[]; businesses?: AdminBusiness[] };
    const rows = d.listings.map((l) => asRecord(l, false));
    return {
      ...state,
      adminBusinesses: d.businesses ?? [],
      listings: [...rows, ...state.listings.filter((l) => l.source === "seed")],
    };
  },

  async load() {
    return api<{ listings: ServerListing[] }>("/jobs");
  },
  applyLoad(state, data) {
    const feed = (data as { listings: ServerListing[] }).listings.map((l) => asRecord(l, false));
    const own = state.listings.filter((l) => l.source === "user" && l.ownerId === YOU_ID);
    return { ...state, listings: mergeListings(state, own, feed) };
  },

  send(a, ctx) {
    const run = async (job: () => Promise<unknown>) => {
      await job();
      return true;
    };
    switch (a.type) {
      case "apply":
        return run(() =>
          post("/applications", {
            id: a.id,
            jobId: a.job.id,
            title: a.job.title,
            employer: a.job.employer,
            note: a.note,
            ...(a.details ?? {}),
          }),
        );
      case "withdrawApplication":
        return run(() => post(`/applications/${a.id}/withdraw`));
      case "advanceApplication":
        return run(() =>
          post(`/applications/${a.id}/advance`, a.interview ? { interview: a.interview } : {}),
        );
      case "respondInterview":
        return run(() =>
          post(`/applications/${a.id}/interview-response`, { response: a.response }),
        );
      case "inviteApplicant":
        if (
          !ctx.state.serverLive ||
          !Object.values(ctx.state.jobApplicants)
            .flat()
            .some((p) => p.id === a.key)
        )
          return undefined;
        return run(() =>
          post(`/applications/${a.key}/invite`, {
            date: a.interview.date,
            time: a.interview.time,
            message: a.interview.message,
            address: a.interview.address,
            mapsUrl: a.interview.mapsUrl,
            hrName: a.interview.hrName,
            hrPhone: a.interview.hrPhone,
            bring: a.interview.bring,
          }),
        );
      case "decideApplicant":
        if (
          !Object.values(ctx.state.jobApplicants)
            .flat()
            .some((p) => p.id === a.key)
        )
          return undefined;
        return run(() => post(`/applications/${a.key}/decide`, { decision: a.decision }));
      case "toggleSaved":
        return run(() => post("/me/saved", { id: a.id }));
      case "updateBusiness": {
        const { photos: _p, ready: _r, ...rest } = a.patch;
        return run(() => post("/me/business", rest, "PUT"));
      }
      case "publishListing":
        return run(() =>
          post("/listings/work", {
            id: a.id,
            title: a.title,
            workKind: a.workKind,
            people: a.people,
            when: a.when,
            location: a.location,
            budget: a.budget,
            skills: a.skills,
            category: a.category,
            description: a.description,
            suggestion: a.suggestion,
          }),
        );
      case "publishJob": {
        const { planId, expiresAt: _e, paymentId: _p, ...job } = a.job;
        return run(() =>
          post("/listings/job", {
            id: a.id,
            title: a.title,
            category: a.category,
            description: a.description,
            skills: a.skills,
            city: a.city,
            area: a.area,
            planId,
            method: a.payment?.method ?? "UPI",
            ...proofOf(a.payment ?? undefined),
            job,
          }),
        );
      }
      case "closeListing":
        return run(() => post(`/listings/${a.id}/close`));
      case "moderateListing":
        if (!ctx.admin) return undefined;
        return run(() =>
          api(`/admin/listings/${a.id}/moderate`, {
            body: { status: a.status, reason: a.reason },
            admin: true,
          }),
        );
      default:
        return undefined;
    }
  },
};
