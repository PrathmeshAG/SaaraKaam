import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, API_BASE, getAdminToken } from "@/lib/api";
import { invalidateCategoriesCache, type ServiceCategory } from "@/lib/use-categories";
import { TRADES } from "@/lib/workers";

type CategoryDraft = Omit<ServiceCategory, "id">;
const blank: CategoryDraft = { slug: "", name: "", group: "Home services", subtitle: "", keywords: [], imageUrl: "", icon: "✦", popular: false, order: 100, active: true, pricingLike: "" };
const slugify = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function webpBlob(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 900 / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image conversion is unavailable in this browser.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not convert image to WebP.")), "image/webp", 0.82));
  if (blob.size > 300 * 1024) throw new Error("Converted WebP is over 300 KB. Choose a smaller image.");
  return blob;
}

export function ServiceCategoriesAdmin() {
  const [items, setItems] = useState<ServiceCategory[]>([]);
  const [draft, setDraft] = useState<CategoryDraft>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("All");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [keywordText, setKeywordText] = useState("");
  const [jobTypeText, setJobTypeText] = useState("");
  const groups = useMemo(() => ["All", ...Array.from(new Set(items.map((item) => item.group)))], [items]);

  const load = async () => {
    try {
      const result = await api<{ items: ServiceCategory[] }>("/api/admin/service-categories", { admin: true });
      setItems(result.items);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not load service categories."); }
  };
  useEffect(() => { void load(); }, []);

  const reset = () => { setDraft({ ...blank, order: items.length * 10 + 10 }); setEditing(null); setKeywordText(""); setJobTypeText(""); };
  const save = async () => {
    if (!draft.name.trim() || !draft.group.trim()) { toast.error("Name and group are required."); return; }
    setBusy(true);
    try {
      const body = {
        name: draft.name, group: draft.group, subtitle: draft.subtitle, keywords: keywordText.split(",").map((word) => word.trim()).filter(Boolean),
        jobTypes: jobTypeText.split(",").map((word) => word.trim()).filter(Boolean),
        imageUrl: draft.imageUrl, icon: draft.icon, popular: draft.popular, order: draft.order, active: draft.active,
        ...(draft.pricingLike ? { pricingLike: draft.pricingLike } : {}),
      };
      if (editing) await api(`/api/admin/service-categories/${encodeURIComponent(editing)}`, { method: "PATCH", admin: true, body });
      else await api("/api/admin/service-categories", { method: "POST", admin: true, body: { ...body, slug: draft.slug } });
      toast.success(editing ? "Service category updated." : "Service category added.");
      reset(); await load(); invalidateCategoriesCache();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not save category."); }
    finally { setBusy(false); }
  };
  const uploadImage = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const blob = await webpBlob(file);
      const response = await fetch(`${API_BASE}/api/admin/service-categories/image`, { method: "POST", headers: { "content-type": "image/webp", authorization: `Bearer ${getAdminToken()}` }, body: blob });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Image upload failed.");
      setDraft((old) => ({ ...old, imageUrl: result.url! }));
      toast.success("Image uploaded to R2.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Image upload failed."); }
    finally { setUploading(false); }
  };
  const patch = async (slug: string, values: Partial<ServiceCategory>) => {
    try {
      await api(`/api/admin/service-categories/${encodeURIComponent(slug)}`, { method: "PATCH", admin: true, body: values });
      await load(); invalidateCategoriesCache();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Update failed."); }
  };
  const move = async (index: number, delta: number) => {
    const ordered = [...items].sort((a,b) => a.order-b.order);
    const next = index + delta;
    if (next < 0 || next >= ordered.length) return;
    [ordered[index], ordered[next]] = [ordered[next]!, ordered[index]!];
    try {
      await api("/api/admin/service-categories/reorder", { method: "POST", admin: true, body: { slugs: ordered.map((item) => item.slug) } });
      await load(); invalidateCategoriesCache();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Reorder failed."); }
  };
  const filtered = items.filter((item) => (group === "All" || item.group === group) && `${item.name} ${item.slug} ${item.keywords.join(" ")}`.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>a.order-b.order);

  return <div className="grid gap-5">
    <section className="admin-card">
      <div className="admin-card-head"><div><h2>{editing ? "Edit service category" : "Add service category"}</h2><p className="muted-text">Worker service categories only. Hire Someone categories remain separate.</p></div>{editing && <Button variant="outline" onClick={reset}>Cancel edit</Button>}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Name<Input value={draft.name} onChange={(e)=>setDraft((old)=>({...old,name:e.target.value,...(!editing?{slug:slugify(e.target.value)}:{})}))} placeholder="e.g. RO technician"/></label>
        <label className="grid gap-1 text-sm">Slug (stable after creation)<Input value={draft.slug} readOnly={Boolean(editing)} onChange={(e)=>setDraft((old)=>({...old,slug:e.target.value}))}/></label>
        <label className="grid gap-1 text-sm">Group (existing or new)<Input value={draft.group} onChange={(e)=>setDraft((old)=>({...old,group:e.target.value}))} list="service-category-groups"/><datalist id="service-category-groups">{groups.filter((item)=>item!=="All").map((item)=><option key={item} value={item}/>)}</datalist></label>
        <label className="grid gap-1 text-sm">Subtitle<Input value={draft.subtitle ?? ""} onChange={(e)=>setDraft((old)=>({...old,subtitle:e.target.value}))}/></label>
        <label className="grid gap-1 text-sm sm:col-span-2">Keywords (comma-separated)<Input value={keywordText} onChange={(e)=>setKeywordText(e.target.value)} placeholder="repair, service, technician"/></label>
        <label className="grid gap-1 text-sm sm:col-span-2">Registration job types / chips (comma-separated)<Input value={jobTypeText} onChange={(e)=>setJobTypeText(e.target.value)} placeholder="Tap repair, Pipe fitting, Drain cleaning"/></label>
        <label className="grid gap-1 text-sm">Icon / emoji<Input value={draft.icon ?? ""} onChange={(e)=>setDraft((old)=>({...old,icon:e.target.value}))}/></label>
        <label className="grid gap-1 text-sm">Pricing like<select className="h-10 rounded-md border bg-background px-3" value={draft.pricingLike ?? ""} onChange={(e)=>setDraft((old)=>({...old,pricingLike:e.target.value}))}><option value="">Generic default</option>{TRADES.map((trade)=><option key={trade.key} value={trade.key}>{trade.label}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Image (WebP, max 900px / 300 KB)<input type="file" accept="image/*" disabled={uploading} onChange={(e)=>void uploadImage(e.target.files?.[0])}/>{uploading && <small>Converting and uploading…</small>}{draft.imageUrl && <div className="flex items-center gap-3"><img src={draft.imageUrl} alt="Category preview" className="h-16 w-16 rounded-lg object-cover"/><Button type="button" size="sm" variant="outline" onClick={()=>setDraft((old)=>({...old,imageUrl:""}))}>Remove image</Button></div>}</label>
        <div className="flex flex-wrap items-center gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={draft.popular} onChange={(e)=>setDraft((old)=>({...old,popular:e.target.checked}))}/>Popular</label><label className="flex items-center gap-2"><input type="checkbox" checked={draft.active} onChange={(e)=>setDraft((old)=>({...old,active:e.target.checked}))}/>Active</label></div>
      </div>
      <div className="mt-4 flex justify-end"><Button disabled={busy||uploading||!draft.name.trim()||!draft.slug.trim()} onClick={()=>void save()}>{busy?"Saving…":editing?"Save changes":"Add service category"}</Button></div>
    </section>
    <section className="admin-card">
      <div className="admin-card-head"><h2>Service categories ({items.length})</h2><Input className="max-w-xs" placeholder="Search categories…" value={search} onChange={(e)=>setSearch(e.target.value)}/></div>
      <div className="mb-3 flex flex-wrap gap-2">{groups.map((item)=><Button key={item} size="sm" variant={group===item?"default":"outline"} onClick={()=>setGroup(item)}>{item}</Button>)}</div>
      <div className="divide-y">{filtered.map((item)=>{const index=items.slice().sort((a,b)=>a.order-b.order).findIndex((x)=>x.slug===item.slug);return <div key={item.slug} className="flex flex-wrap items-center gap-3 py-3">
        {item.imageUrl?<img src={item.imageUrl} alt="" className="h-12 w-12 rounded-lg object-cover"/>:<span className="flex h-12 w-12 items-center justify-center rounded-lg bg-muted">{item.icon||"✦"}</span>}
        <div className="min-w-0 flex-1"><strong>{item.name}</strong><p className="text-xs text-muted-foreground">{item.group} · {item.slug} · {item.pricingLike||"generic"}</p>{(item.jobTypes?.length ?? 0) > 0 && <p className="text-xs text-muted-foreground">Job types: {item.jobTypes!.join(" · ")}</p>}</div>
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={item.popular} onChange={(e)=>void patch(item.slug,{popular:e.target.checked})}/>Popular</label>
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={item.active} onChange={(e)=>void patch(item.slug,{active:e.target.checked})}/>Active</label>
        <Button size="sm" variant="outline" onClick={()=>void move(index,-1)}>↑</Button><Button size="sm" variant="outline" onClick={()=>void move(index,1)}>↓</Button>
        <Button size="sm" variant="outline" onClick={()=>{setEditing(item.slug);setDraft({...item});setKeywordText(item.keywords.join(", "));setJobTypeText((item.jobTypes ?? []).join(", "));}}>Edit</Button>
      </div>;})}</div>
    </section>
  </div>;
}
