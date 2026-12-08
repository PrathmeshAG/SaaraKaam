// Public legal pages and careers. Server mode reads the admin-edited text; demo mode shows the built-in draft.
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SocialLinks } from "@/components/social-links";
import { PageFrame } from "@/components/sabkaam-shell";
import { api, apiEnabled } from "@/lib/api";
import { DEFAULT_PAGES, fillPage } from "@/lib/legal-defaults";

const SLUGS = ["terms", "privacy", "refund", "disclaimer", "rules", "grievance"] as const;
const inline = (t: string) =>
  t
    .split(/(\*\*[^*]+\*\*)/g)
    .map((p, i) => (p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p));

/** A tiny, safe renderer: ## headings, - lists, **bold**, paragraphs. No HTML is ever inserted. */
export function Prose({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length)
      blocks.push(
        <ul key={`l${blocks.length}`}>
          {list.map((x, i) => (
            <li key={i}>{inline(x)}</li>
          ))}
        </ul>,
      );
    list = [];
  };
  for (const line of text.split("\n")) {
    if (/^\s*[-•]\s+/.test(line)) list.push(line.replace(/^\s*[-•]\s+/, ""));
    else {
      flush();
      if (line.startsWith("## ")) blocks.push(<h2 key={blocks.length}>{line.slice(3)}</h2>);
      else if (line.trim()) blocks.push(<p key={blocks.length}>{inline(line)}</p>);
    }
  }
  flush();
  return <div className="prose-page">{blocks}</div>;
}

export function LegalPage({ slug }: { slug: string }) {
  const draft = DEFAULT_PAGES.find((p) => p.id === slug);
  const [page, setPage] = useState<{
    title: string;
    body: string;
    version: number;
    updatedAt: string;
  } | null>(
    draft
      ? {
          title: draft.title,
          body: fillPage(draft.body, {
            companyName: "SaaraKaam",
            companyAddress: "To be confirmed",
            jurisdiction: "To be confirmed",
            grievanceName: "To be appointed",
            grievanceEmail: "To be published",
            grievancePhone: "To be published",
            freeCancelHours: 2,
          }),
          version: 1,
          updatedAt: "",
        }
      : null,
  );
  const [missing, setMissing] = useState(!draft);
  // "loading": the latest text is on its way. "stale": it could not be fetched, so only the built-in copy is on screen.
  const [status, setStatus] = useState<"loading" | "live" | "stale">(apiEnabled ? "loading" : "live");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!apiEnabled) return;
    setStatus("loading");
    api<{ title: string; body: string; version: number; updatedAt: string }>(`/legal/${slug}`)
      .then((p) => {
        setPage(p);
        setMissing(false);
        setStatus("live");
      })
      .catch(() => setStatus("stale"));
  }, [slug, tries]);
  return (
    <div className="notranslate" translate="no">
    <PageFrame
      eyebrow="Legal"
      title={page?.title ?? "Not found"}
      description="Clear information about using SaaraKaam, payments, privacy and your rights."
    >
      <section className="legal-page-shell">
      <div className="legal-page-meta">
        <span className="legal-review-note">Policy information</span>
        <span className="legal-version">Version {page?.version ?? 1}{page?.updatedAt ? ` · Updated ${page.updatedAt.slice(0, 10)}` : " · Draft for review"}</span>
      </div>
      <nav className="legal-nav" aria-label="Policies and legal pages">
        {SLUGS.map((s) => (
          <Link
            key={s}
            to="/legal/$slug"
            params={{ slug: s }}
            className={s === slug ? "legal-nav-link active" : "legal-nav-link"}
          >
            {DEFAULT_PAGES.find((p) => p.id === s)?.title.split(" &")[0]}
          </Link>
        ))}
        <Link to="/careers" className={slug === "careers" ? "legal-nav-link active" : "legal-nav-link"}>
          Careers
        </Link>
      </nav>
      {status === "loading" && (
        <p className="text-sm text-muted-foreground" role="status">
          Loading the latest version…
        </p>
      )}
      {status === "stale" && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900" role="alert">
          We could not load the latest version, possibly because of a weak connection. What is shown below is a built-in copy and its
          company and contact details may be missing or out of date.{" "}
          <button type="button" className="underline" onClick={() => setTries((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      <article className="legal-document">
        {status === "loading" ? null : missing || !page ? <p>This page does not exist.</p> : <Prose text={page.body} />}
      </article>
      <p className="legal-help-note">Questions about this policy? <Link to="/support">Contact SaaraKaam support</Link>.</p>
      <SocialLinks />
      </section>
    </PageFrame>
    </div>
  );
}

type Career = {
  id: string;
  title: string;
  department: string;
  city: string;
  type: string;
  description: string;
  apply: string;
};
export function CareersPage() {
  const [rows, setRows] = useState<Career[]>([]);
  const [filters, setFilters] = useState<{
    departments: string[];
    cities: string[];
    types: string[];
  }>({ departments: [], cities: [], types: [] });
  const [f, setF] = useState({ department: "", city: "", type: "" });
  const [state, setState] = useState<"loading" | "ok" | "offline">(
    apiEnabled ? "loading" : "offline",
  );
  useEffect(() => {
    if (!apiEnabled) return;
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api<{ careers: Career[]; filters: typeof filters }>(`/careers${q ? `?${q}` : ""}`)
      .then((r) => {
        setRows(r.careers);
        setFilters((old) => (q ? old : r.filters));
        setState("ok");
      })
      .catch(() => setState("offline"));
  }, [f]);
  const pick = (key: keyof typeof f, label: string, options: string[]) => (
    <select
      aria-label={label}
      className="settings-select"
      value={f[key]}
      onChange={(e) => setF({ ...f, [key]: e.target.value })}
    >
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );
  return (
    <div className="notranslate" translate="no">
    <PageFrame
      eyebrow="Work with us"
      title="Careers at SaaraKaam"
      description="Help build local work for every city."
    >
      <div
        className="filter-row"
        style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}
      >
        {pick("department", "All teams", filters.departments)}
        {pick("city", "All cities", filters.cities)}
        {pick("type", "All types", filters.types)}
      </div>
      {state === "offline" && <p>Openings show here once SaaraKaam is connected to its server.</p>}
      {state === "ok" && !rows.length && <p>No openings match right now. Check back soon.</p>}
      <div className="stack" style={{ display: "grid", gap: 12 }}>
        {rows.map((c) => (
          <article
            key={c.id}
            className="card"
            style={{ padding: 16, border: "1px solid var(--border, #ddd)", borderRadius: 14 }}
          >
            <h3 style={{ margin: 0 }}>{c.title}</h3>
            <p style={{ margin: "4px 0", opacity: 0.7 }}>
              {c.department} · {c.city} · {c.type}
            </p>
            <p>{c.description}</p>
            <p>
              <strong>Apply:</strong> {c.apply}
            </p>
          </article>
        ))}
      </div>
    </PageFrame>
    </div>
  );
}
