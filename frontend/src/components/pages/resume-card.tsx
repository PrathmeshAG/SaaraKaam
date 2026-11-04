// The job seeker's basic resume: filled once, attached to every application.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import { EDUCATION, type Resume, checkResume, emptyResume } from "@/lib/resume";

const KEY = "sab-kaam-resume";
const readLocal = (): Resume | null => {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Resume | null;
  } catch {
    return null;
  }
};
// One shared copy so every place that shows the resume updates the moment it is saved.
let latest: Resume | null | undefined;
const subs = new Set<() => void>();
const publish = (r: Resume | null) => {
  latest = r;
  subs.forEach((f) => f());
};
if (typeof window !== "undefined") window.addEventListener("sabkaam:token", () => publish(null));
/** The saved resume (server or this browser) and a way to save it. */
export function useResume() {
  const { state } = useDemoState();
  const fromServer =
    (state.extras["content"] as { resume: Resume | null } | undefined)?.resume ?? null;
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    if (!state.serverLive && latest === undefined) publish(readLocal());
    return () => void subs.delete(f);
  }, [state.serverLive]);
  const resume = state.serverLive ? (latest ?? fromServer) : (latest ?? null);
  const save = async (r: Resume) => {
    if (state.serverLive) await api("/me/resume", { method: "PUT", body: r });
    else {
      try {
        window.localStorage.setItem(KEY, JSON.stringify(r));
      } catch {
        /* storage blocked */
      }
    }
    publish(r);
  };
  return { resume, save };
}

export type ResumeFileInfo = { name: string; mime: string; size: number; at: string };
const FILE_KEY = "sab-kaam-resume-file";
let latestFile: ResumeFileInfo | null | undefined;
const MAX_BYTES = 500_000;
/** The uploaded PDF/Word resume. Applying needs one. */
export function useResumeFile() {
  const { state } = useDemoState();
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    return () => void subs.delete(f);
  }, []);
  const fromServer =
    (state.extras["content"] as { resumeFile?: ResumeFileInfo | null } | undefined)?.resumeFile ??
    null;
  let local: ResumeFileInfo | null = null;
  if (!state.serverLive && latestFile === undefined && typeof window !== "undefined") {
    try {
      latestFile = JSON.parse(
        window.localStorage.getItem(FILE_KEY) ?? "null",
      ) as ResumeFileInfo | null;
    } catch {
      latestFile = null;
    }
  }
  if (!state.serverLive) local = latestFile ?? null;
  const file = state.serverLive ? (latestFile ?? fromServer) : local;
  const upload = async (f: File) => {
    if (!/\.(pdf|docx?)$/i.test(f.name))
      throw new Error("Choose a PDF or Word file (.pdf, .doc, .docx).");
    if (f.size > MAX_BYTES) throw new Error("The file is too big. Keep it under 500 KB.");
    let info: ResumeFileInfo = {
      name: f.name.slice(0, 80),
      mime: f.type,
      size: f.size,
      at: new Date().toISOString(),
    };
    if (state.serverLive) {
      const buf = new Uint8Array(await f.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000)
        bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      const res = await api<{ resumeFile: ResumeFileInfo }>("/me/resume-file", {
        method: "PUT",
        body: { name: f.name, data: btoa(bin) },
      });
      info = res.resumeFile;
    } else {
      try {
        window.localStorage.setItem(FILE_KEY, JSON.stringify(info));
      } catch {
        /* storage blocked */
      }
    }
    latestFile = info;
    subs.forEach((fn) => fn());
  };
  return { file, upload };
}

const csv = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
export function ResumeEditor({
  onSaved,
  compact = false,
}: {
  onSaved?: () => void;
  compact?: boolean;
}) {
  const { resume, save } = useResume();
  const [f, setF] = useState<Resume>(resume ?? emptyResume());
  const [skills, setSkills] = useState((resume?.skills ?? []).join(", "));
  const [langs, setLangs] = useState((resume?.languages ?? ["Hindi"]).join(", "));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Resume>) => setF((x) => ({ ...x, ...p }));
  const submit = async () => {
    const r = checkResume({ ...f, skills: csv(skills), languages: csv(langs) });
    if (!r.ok) return setError(r.error);
    setError("");
    setBusy(true);
    try {
      await save(r.resume);
      toast.success("Resume saved");
      onSaved?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-3" role="group" aria-label="Your resume">
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-sm font-medium">
          Full name
          <Input
            value={f.fullName}
            maxLength={60}
            onChange={(e) => set({ fullName: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Age
          <Input
            inputMode="numeric"
            value={f.age || ""}
            onChange={(e) => set({ age: Number(e.target.value.replace(/\D/g, "").slice(0, 2)) })}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Education
          <select
            className="full-select"
            value={f.education}
            onChange={(e) => set({ education: e.target.value })}
          >
            <option value="">Select</option>
            {EDUCATION.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Years of work
          <Input
            inputMode="numeric"
            value={f.experienceYears || ""}
            onChange={(e) =>
              set({ experienceYears: Number(e.target.value.replace(/\D/g, "").slice(0, 2)) })
            }
          />
        </label>
      </div>
      <label className="grid gap-1 text-sm font-medium">
        Last job (optional)
        <Input
          value={f.lastJob}
          maxLength={80}
          placeholder="e.g. Helper at a grocery shop"
          onChange={(e) => set({ lastJob: e.target.value })}
        />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Skills, comma separated
        <Input
          value={skills}
          placeholder="Billing, Cleaning, Driving"
          onChange={(e) => setSkills(e.target.value)}
        />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Languages
        <Input value={langs} onChange={(e) => setLangs(e.target.value)} />
      </label>
      {!compact && (
        <label className="grid gap-1 text-sm font-medium">
          About you (optional)
          <textarea
            className="full-select"
            style={{ minHeight: 70, padding: 10 }}
            maxLength={400}
            value={f.about}
            onChange={(e) => set({ about: e.target.value })}
          />
        </label>
      )}
      <label className="grid gap-1 text-sm font-medium">
        Link to your own resume (optional, https)
        <Input
          value={f.link}
          placeholder="https://drive.google.com/…"
          onChange={(e) => set({ link: e.target.value })}
        />
      </label>
      <small className="text-muted-foreground">
        Do not write phone numbers here. The shop sees this when you apply.
      </small>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Button type="button" onClick={() => void submit()} disabled={busy}>
        {busy ? "Saving…" : "Save resume"}
      </Button>
    </div>
  );
}

export function ResumeSummary({ r }: { r: Resume }) {
  return (
    <div className="text-sm">
      <strong>{r.fullName}</strong>, {r.age} · {r.education} · {r.experienceYears} yr work
      {r.lastJob && <div>Last job: {r.lastJob}</div>}
      {r.skills.length > 0 && <div>Skills: {r.skills.join(", ")}</div>}
      {r.languages.length > 0 && <div>Languages: {r.languages.join(", ")}</div>}
      {r.about && <div>“{r.about}”</div>}
      {r.link && (
        <a className="underline" href={r.link} target="_blank" rel="noopener noreferrer">
          Resume link
        </a>
      )}
    </div>
  );
}

/** Profile page card. */
export function ResumeCard() {
  const { resume } = useResume();
  const [edit, setEdit] = useState(false);
  return (
    <section className="detail-section" style={{ marginTop: 18 }}>
      <h3>My resume</h3>
      <p className="text-xs text-muted-foreground">
        Fill once. It is attached to every job you apply for.
      </p>
      {resume && !edit ? (
        <>
          <ResumeSummary r={resume} />
          <Button className="mt-2" size="sm" variant="outline" onClick={() => setEdit(true)}>
            Edit resume
          </Button>
        </>
      ) : (
        <ResumeEditor onSaved={() => setEdit(false)} />
      )}
    </section>
  );
}
