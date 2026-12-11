import { AdminDataTable } from "@/components/admin/data-table";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { StatusChip, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { api, apiEnabled } from "@/lib/api";
import { categoryCounts, uid } from "@/lib/store";
import type { CategoryEntry } from "@/lib/admin-data";

export function AdminCategories() {
  const { state, dispatch } = useDemoState();
  const counts = categoryCounts(state);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newIcon, setNewIcon] = useState("briefcase");
  const [newImage, setNewImage] = useState("");
  const [addError, setAddError] = useState("");
  const [editing, setEditing] = useState<CategoryEntry | null>(null);
  const [editName, setEditName] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [editIcon, setEditIcon] = useState("");
  const [editImage, setEditImage] = useState("");
  const [editError, setEditError] = useState("");
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});
  const pending = state.suggestions.filter((s) => s.status === "Pending");
  const done = state.suggestions.filter((s) => s.status !== "Pending");
  const exists = (name: string, ignore?: string) =>
    state.categories.some(
      (c) => c.id !== ignore && c.name.toLowerCase() === name.trim().toLowerCase(),
    );

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newName.trim().length < 3) return setAddError("Enter a category name (at least 3 characters).");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(newSlug.trim())) return setAddError("Enter a valid lowercase slug using hyphens.");
    if (!newIcon.trim()) return setAddError("Enter an icon name.");
    if (!(newImage.trim().startsWith("https://") || newImage.trim().startsWith("http://"))) return setAddError("Enter a valid category image URL.");
    if (exists(newName)) return setAddError("That category already exists.");
    setAddError("");
    try {
      if (apiEnabled) {
        await api("/admin/categories", { method: "POST", admin: true, body: {
          name: newName.trim(), slug: newSlug.trim(), icon: newIcon.trim(), image: newImage.trim(),
        } });
        window.dispatchEvent(new Event("sabkaam:admin-token"));
      } else {
        dispatch({ type: "addCategory", id: uid("cat"), name: newName, at: nowIso() });
      }
      toast.success(`“${newName.trim()}” added`);
      setNewName(""); setNewSlug(""); setNewIcon("briefcase"); setNewImage("");
    } catch (error) {
      setAddError(error instanceof Error ? error.message : "Category could not be added. Try again.");
    }
  };
  const rename = async () => {
    if (!editing) return;
    if (editName.trim().length < 3) return setEditError("Enter at least 3 characters.");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(editSlug.trim())) return setEditError("Use a lowercase slug with hyphens.");
    if (exists(editName, editing.id)) return setEditError("That name is already used.");
    try {
      if (apiEnabled) {
        await api(`/admin/categories/${encodeURIComponent(editing.id)}`, { method: "POST", admin: true, body: {
          name: editName.trim(), slug: editSlug.trim(), ...(editIcon.trim() ? { icon: editIcon.trim() } : {}),
          ...(editImage.trim() ? { image: editImage.trim() } : {}),
        } });
        window.dispatchEvent(new Event("sabkaam:admin-token"));
      } else {
        dispatch({ type: "renameCategory", id: editing.id, name: editName.trim(), at: nowIso() });
      }
      toast.success("Category details updated");
      setEditing(null);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Category could not be updated. Try again.");
    }
  };
  const removeCategory = async (category: CategoryEntry) => {
    if (!window.confirm(`Delete “${category.name}”? It will be hidden from the app. Existing listings and worker records will be preserved.`)) return;
    try {
      if (apiEnabled) {
        await api(`/admin/categories/${encodeURIComponent(category.id)}`, { method: "DELETE", admin: true });
        window.dispatchEvent(new Event("sabkaam:admin-token"));
      }
      dispatch({ type: "setCategoryEnabled", id: category.id, enabled: false, at: nowIso() });
      toast.success(`“${category.name}” deleted (archived)`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Category could not be deleted.");
    }
  };

  return (
    <>
      <section className="admin-card">
        <h2>
          Suggestions to review <span className="tab-count">{pending.length}</span>
        </h2>
        {pending.length === 0 && (
          <p className="muted-text">
            No pending suggestions. They come from posts people publish under Hire someone.
          </p>
        )}
        <div className="moderation-list">
          {pending.map((s) => {
            const target = mergeTargets[s.id] ?? s.parent;
            return (
              <article key={s.id} className="moderation-card">
                <div className="moderation-main">
                  <div className="moderation-title">
                    <strong>{s.name}</strong>
                    <StatusChip status="Pending" />
                  </div>
                  <p>
                    Under {s.parent} · asked by {s.requestedBy} · from “{s.from}” ·{" "}
                    <Time iso={s.createdAt} mode="ago" />
                  </p>
                </div>
                <div className="moderation-actions">
                  <Button
                    size="sm"
                    onClick={() => {
                      dispatch({
                        type: "resolveSuggestion",
                        id: s.id,
                        decision: "approve",
                        mergeInto: "",
                        at: nowIso(),
                      });
                      toast.success(`“${s.name}” is now a category`);
                    }}
                  >
                    Approve
                  </Button>
                  <select
                    aria-label={`Merge ${s.name} into`}
                    className="settings-select compact"
                    value={target}
                    onChange={(event) =>
                      setMergeTargets({ ...mergeTargets, [s.id]: event.target.value })
                    }
                  >
                    {state.categories
                      .filter((c) => c.enabled)
                      .map((c) => (
                        <option key={c.id}>{c.name}</option>
                      ))}
                  </select>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      dispatch({
                        type: "resolveSuggestion",
                        id: s.id,
                        decision: "merge",
                        mergeInto: target,
                        at: nowIso(),
                      });
                      toast(`Merged into ${target}`);
                    }}
                  >
                    Merge
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      dispatch({
                        type: "resolveSuggestion",
                        id: s.id,
                        decision: "reject",
                        mergeInto: "",
                        at: nowIso(),
                      });
                      toast("Suggestion rejected");
                    }}
                  >
                    Reject
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
        {done.length > 0 && (
          <details className="admin-history">
            <summary>Reviewed ({done.length})</summary>
            {done.map((s) => (
              <div key={s.id} className="ticket-row">
                <span>
                  <strong>{s.name}</strong>
                  <small>
                    {s.status === "Merged" ? `Merged into ${s.mergedInto}` : s.requestedBy}
                  </small>
                </span>
                <StatusChip status={s.status} />
              </div>
            ))}
          </details>
        )}
      </section>
      <section className="admin-card">
        <div className="admin-card-head">
          <h2>All categories</h2>
          <form className="inline-add" onSubmit={add} noValidate>
            <Input aria-label="New category name" placeholder="Category name" value={newName}
              onChange={(event) => {
                const value = event.target.value;
                setNewName(value);
                setNewSlug(value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
                setAddError("");
              }} aria-invalid={Boolean(addError)} />
            <Input aria-label="Category slug" placeholder="category-slug" value={newSlug} onChange={(event) => setNewSlug(event.target.value)} />
            <Input aria-label="Category icon" placeholder="Icon name" value={newIcon} onChange={(event) => setNewIcon(event.target.value)} />
            <Input aria-label="Category image URL" placeholder="https://… image URL" value={newImage} onChange={(event) => setNewImage(event.target.value)} />
            <Button type="submit" size="sm">
              <Plus size={14} /> Add
            </Button>
          </form>
        </div>
        {addError && (
          <p className="form-error" role="alert">
            {addError}
          </p>
        )}
        <AdminDataTable label="Categories">
          <table className="data-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Source</th>
                <th>Live listings</th>
                <th>Visible in app</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {state.categories.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.name}</strong>
                  </td>
                  <td>{c.source === "core" ? "Core" : "Community"}</td>
                  <td>{counts[c.name] ?? 0}</td>
                  <td>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={c.enabled}
                      aria-label={`${c.name} visible`}
                      className={`toggle-switch ${c.enabled ? "on" : ""}`}
                      onClick={() =>
                        dispatch({
                          type: "setCategoryEnabled",
                          id: c.id,
                          enabled: !c.enabled,
                          at: nowIso(),
                        })
                      }
                    >
                      <span />
                    </button>
                  </td>
                  <td className="row-actions">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit ${c.name}`}
                      onClick={() => {
                        setEditing(c);
                        setEditName(c.name);
                        setEditSlug(c.slug ?? c.id);
                        setEditIcon(c.icon ?? "");
                        setEditImage(c.image ?? "");
                        setEditError("");
                      }}
                    >
                      <Pencil size={14} />
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => void removeCategory(c)} disabled={!c.enabled}>
                      <Trash2 size={14} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminDataTable>
      </section>
      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit category</DialogTitle>
            <DialogDescription>Update the public category name, URL slug, icon and image.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <label className="grid gap-1 text-sm">Category name
              <Input aria-label="Category name" value={editName} onChange={(event) => setEditName(event.target.value)} aria-invalid={Boolean(editError)} />
            </label>
            <label className="grid gap-1 text-sm">URL slug
              <Input aria-label="Category slug" value={editSlug} onChange={(event) => setEditSlug(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">Icon name
              <Input aria-label="Category icon" value={editIcon} onChange={(event) => setEditIcon(event.target.value)} placeholder="e.g. sparkles" />
            </label>
            <label className="grid gap-1 text-sm">Image URL
              <Input aria-label="Category image URL" value={editImage} onChange={(event) => setEditImage(event.target.value)} placeholder="https://…" />
            </label>
          </div>
          {editError && (
            <p className="form-error" role="alert">
              {editError}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={rename}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
