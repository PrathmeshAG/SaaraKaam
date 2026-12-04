// Staff: edit the legal pages and manage career openings.
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";
import { type CareerRow, type LegalPage, useExtra } from "@/lib/sync-extras";

const refresh = () => window.dispatchEvent(new Event("sabkaam:admin-token"));
const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Failed");
const TYPES = ["Full-time", "Part-time", "Internship", "Contract"];

function PageEditor({ p }: { p: LegalPage }) {
  const [title, setTitle] = useState(p.title);
  const [body, setBody] = useState(p.body);
  return (
    <details className="admin-card" style={{ marginBottom: 8 }}>
      <summary>
        <strong>{p.title}</strong>{" "}
        <small>
          v{p.version}
          {p.updatedBy ? ` · ${p.updatedBy}` : ""}
        </small>
      </summary>
      <div className="grid gap-2" style={{ marginTop: 8 }}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea
          className="full-select"
          style={{ minHeight: 320, padding: 10, fontFamily: "monospace" }}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <small className="text-muted-foreground">
          Use ## for headings, - for lists, **bold**.{" "}
          {
            "{{companyName}} {{companyAddress}} {{gstin}} {{jurisdiction}} {{grievanceName}} {{grievanceEmail}} {{grievancePhone}} {{freeCancelHours}}"
          }{" "}
          are filled from Settings. Have a lawyer read changes.
        </small>
        <Button
          size="sm"
          onClick={() =>
            void api(`/admin/legal/${p.id}`, { method: "PUT", body: { title, body }, admin: true })
              .then(() => {
                toast.success("Saved");
                refresh();
              })
              .catch(fail)
          }
        >
          Save new version
        </Button>
      </div>
    </details>
  );
}

function CareerForm({ c, onDone }: { c?: CareerRow; onDone: () => void }) {
  const [f, setF] = useState({
    title: c?.title ?? "",
    department: c?.department ?? "",
    city: c?.city ?? "",
    type: c?.type ?? "Full-time",
    description: c?.description ?? "",
    apply: c?.apply ?? "",
    open: c?.open ?? true,
  });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const save = () =>
    api(c ? `/admin/careers/${c.id}` : "/admin/careers", {
      method: c ? "PUT" : "POST",
      body: f,
      admin: true,
    })
      .then(() => {
        toast.success("Saved");
        refresh();
        onDone();
      })
      .catch(fail);
  return (
    <div className="grid gap-2" style={{ marginTop: 8 }}>
      <Input
        placeholder="Job title"
        value={f.title}
        onChange={(e) => set({ title: e.target.value })}
      />
      <div className="grid grid-cols-3 gap-2">
        <Input
          placeholder="Team (Support)"
          value={f.department}
          onChange={(e) => set({ department: e.target.value })}
        />
        <Input
          placeholder="City"
          list="sk-city-list"
          value={f.city}
          onChange={(e) => set({ city: e.target.value })}
        />
        <select
          className="full-select"
          value={f.type}
          onChange={(e) => set({ type: e.target.value })}
        >
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <textarea
        className="full-select"
        style={{ minHeight: 90, padding: 10 }}
        placeholder="What the person will do"
        value={f.description}
        onChange={(e) => set({ description: e.target.value })}
      />
      <Input
        placeholder="How to apply (email or link)"
        value={f.apply}
        onChange={(e) => set({ apply: e.target.value })}
      />
      <label className="check-row">
        <input type="checkbox" checked={f.open} onChange={(e) => set({ open: e.target.checked })} />{" "}
        Open (shown on the Careers page)
      </label>
      <Button size="sm" onClick={() => void save()}>
        Save opening
      </Button>
    </div>
  );
}

export function AdminLegalCareers() {
  const data = useExtra<{ pages: LegalPage[]; careers: CareerRow[] }>("admin:content");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState("");
  if (!data)
    return (
      <section className="admin-card">
        <EmptyState
          title="Connect to the server."
          text="Legal pages and careers are edited when SaaraKaam runs with its server."
        />
      </section>
    );
  return (
    <>
      <section className="admin-card">
        <h2>Legal pages</h2>
        <p className="text-xs text-muted-foreground">
          Starting texts are drafts. Fill Company details in Settings, then have a lawyer review
          each page.
        </p>
        {data.pages.length === 0 ? (
          <EmptyState title="No legal pages returned." text="Check the admin data sync and retry to load the current policy pages." />
        ) : data.pages.map((p) => (
          <PageEditor key={`${p.id}-${p.version}`} p={p} />
        ))}
      </section>
      <section className="admin-card">
        <div className="admin-toolbar">
          <h2>Careers</h2>
          <Button size="sm" onClick={() => setAdding(!adding)}>
            {adding ? "Close" : "Add opening"}
          </Button>
        </div>
        {adding && <CareerForm onDone={() => setAdding(false)} />}
        {data.careers.length === 0 && !adding && (
          <EmptyState title="No openings." text="Add one to show it on the Careers page." />
        )}
        {data.careers.map((c) => (
          <div
            key={c.id}
            style={{ borderTop: "1px solid rgba(128,128,128,.25)", padding: "10px 0" }}
          >
            <strong>{c.title}</strong>{" "}
            <small>
              {c.department} · {c.city} · {c.type} · {c.open ? "Open" : "Closed"}
            </small>
            <span style={{ float: "right", display: "flex", gap: 6 }}>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setEditing(editing === c.id ? "" : c.id)}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (window.confirm("Delete this opening?"))
                    void api(`/admin/careers/${c.id}`, { method: "DELETE", admin: true })
                      .then(() => {
                        toast.success("Deleted");
                        refresh();
                      })
                      .catch(fail);
                }}
              >
                Delete
              </Button>
            </span>
            {editing === c.id && <CareerForm c={c} onDone={() => setEditing("")} />}
          </div>
        ))}
      </section>
    </>
  );
}
