// Public legal pages and careers. Server mode reads the admin-edited text; demo mode shows the built-in draft.
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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

type LegalDoc = { title: string; body: string; version: number; updatedAt: string };

const draftPages = (): Record<string, LegalDoc> =>
  Object.fromEntries(
    DEFAULT_PAGES.map((p) => [
      p.id,
      {
        title: p.title,
        body: fillPage(p.body, {
          companyName: "SaaraKaam",
          companyAddress: "Company address to be confirmed",
          gstin: "To be confirmed",
          jurisdiction: "To be confirmed",
          grievanceName: "Grievance Officer to be appointed",
          grievanceEmail: "To be published",
          grievancePhone: "To be published",
          freeCancelHours: 2,
        }),
        version: p.version,
        updatedAt: "",
      },
    ]),
  );

/** One public legal centre. Old /legal/:slug links remain valid and open the selected policy. */
export function LegalPage({ slug }: { slug?: string }) {
  const isHub = !slug || slug === "index";
  const [pages, setPages] = useState<Record<string, LegalDoc>>(draftPages);
  const [loading, setLoading] = useState(apiEnabled);
  useEffect(() => {
    if (!apiEnabled) return;
    let live = true;
    const ids = isHub ? [...SLUGS] : [slug!];
    Promise.all(
      ids.map(async (id) => {
        try {
          const page = await api<LegalDoc>(`/legal/${id}`);
          return [id, page] as const;
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (!live) return;
      setPages((current) => ({
        ...current,
        ...Object.fromEntries(results.filter((x): x is NonNullable<typeof x> => x !== null)),
      }));
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [slug]);

  const selected = !isHub && slug ? pages[slug] : null;
  const validSlug = isHub || SLUGS.includes(slug as (typeof SLUGS)[number]);
  return (
    <PageFrame
      eyebrow="Policies & legal"
      title={!isHub ? (selected?.title ?? "Policy not found") : "Policies & Legal Centre"}
      description={
        !isHub
          ? "All SaaraKaam policies are available from this central page."
          : "Everything about using SaaraKaam, payments, privacy and support—together in one place."
      }
    >
      <div className="mb-4 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
        <strong>Policy review notice</strong>
        <p className="mt-1">These policy drafts need final company details and review by an India-qualified lawyer before public launch. Do not treat draft text as legal advice.</p>
      </div>
      <nav className="chip-row mb-4" aria-label="Legal pages">
        <Link to="/legal/$slug" params={{ slug: "index" }} className={isHub ? "chip active" : "chip"}>All policies</Link>
        {SLUGS.map((id) => (
          <Link key={id} to="/legal/$slug" params={{ slug: id }} className={slug === id ? "chip active" : "chip"}>
            {DEFAULT_PAGES.find((p) => p.id === id)?.title}
          </Link>
        ))}
        <Link to="/careers" className="chip">Careers</Link>
      </nav>
      {!validSlug ? (
        <p>This policy does not exist. <Link to="/legal/$slug" params={{ slug: "index" }}>View all policies</Link>.</p>
      ) : !isHub ? (
        selected ? <Prose text={selected.body} /> : <p>{loading ? "Loading policy…" : "This policy is not available."}</p>
      ) : (
        <div className="grid gap-3">
          {SLUGS.map((id) => {
            const page = pages[id];
            return (
              <details key={id} className="rounded-xl border border-border bg-card p-4" open={id === "terms"}>
                <summary className="cursor-pointer list-none font-semibold">{page.title}<span className="float-right text-muted-foreground">＋</span></summary>
                <div className="mt-3 border-t border-border pt-3">
                  {loading && !page.updatedAt ? <p className="text-sm text-muted-foreground">Loading latest policy…</p> : null}
                  <Prose text={page.body} />
                  <Link to="/legal/$slug" params={{ slug: id }} className="mt-3 inline-flex text-sm font-semibold text-primary">Open this policy separately →</Link>
                </div>
              </details>
            );
          })}
        </div>
      )}
    </PageFrame>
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
  );
}
