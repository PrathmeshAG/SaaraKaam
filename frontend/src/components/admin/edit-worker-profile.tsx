import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { TRADES, type TradeKey, type Worker } from "@/lib/workers";
type Draft = { name:string; city:string; area:string; trade:TradeKey; headline:string; bio:string; skills:string; languages:string; workingDays:string; hours:string; serviceAreas:string };
const makeDraft = (w:Worker):Draft => ({ name:w.name, city:w.city, area:w.area, trade:w.trade, headline:w.headline, bio:w.bio, skills:w.skills.join(", "), languages:w.languages.join(", "), workingDays:w.workingDays, hours:w.hours, serviceAreas:w.serviceAreas.join(", ") });
const split = (v:string) => v.split(",").map(x=>x.trim()).filter(Boolean);
export function AdminEditWorkerProfile({worker}:{worker:Worker}) {
 const [open,setOpen]=useState(false),[review,setReview]=useState(false),[busy,setBusy]=useState(false),[reason,setReason]=useState("");
 const [draft,setDraft]=useState(()=>makeDraft(worker)); const original=makeDraft(worker);
 const update=(key:keyof Draft,value:string)=>setDraft(old=>({...old,[key]:value}));
 const next={name:draft.name.trim(),city:draft.city.trim(),area:draft.area.trim(),trade:draft.trade,headline:draft.headline.trim(),bio:draft.bio.trim(),skills:split(draft.skills),languages:split(draft.languages),workingDays:draft.workingDays.trim(),hours:draft.hours.trim(),serviceAreas:split(draft.serviceAreas)};
 const previous={name:original.name,city:original.city,area:original.area,trade:original.trade,headline:original.headline,bio:original.bio,skills:split(original.skills),languages:split(original.languages),workingDays:original.workingDays,hours:original.hours,serviceAreas:split(original.serviceAreas)};
 const changed=(Object.keys(next) as (keyof typeof next)[]).filter(key=>JSON.stringify(next[key])!==JSON.stringify(previous[key]));
 const close=()=>{setOpen(false);setReview(false);setReason("");setDraft(makeDraft(worker));};
 const save=async()=>{setBusy(true);try{await api(`/admin/users/${encodeURIComponent(worker.ownerId)}/profile`,{method:"PATCH",admin:true,body:{...next,reason:reason.trim()}});toast.success("Worker profile updated. Audit log saved.");close();window.location.reload();}catch(error){toast.error(error instanceof Error?error.message:"Could not update worker profile.");}finally{setBusy(false);}};
 return <><Button size="sm" variant="outline" onClick={()=>setOpen(true)}>Edit profile</Button>{open&&<div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3"><section role="dialog" aria-modal="true" aria-labelledby="edit-worker-profile-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-background p-5 shadow-2xl">
 <div className="mb-4 flex items-start justify-between gap-3"><div><h2 id="edit-worker-profile-title" className="text-lg font-semibold">Edit worker profile</h2><p className="text-sm text-muted-foreground">{worker.name} · {worker.city}</p></div><Button size="sm" variant="ghost" onClick={close}>Close</Button></div>
 {!review?<div className="grid gap-3 sm:grid-cols-2">
 <label className="grid gap-1 text-sm">Name<Input value={draft.name} maxLength={60} onChange={e=>update("name",e.target.value)}/></label>
 <label className="grid gap-1 text-sm">City<Input value={draft.city} maxLength={40} onChange={e=>update("city",e.target.value)}/></label>
 <label className="grid gap-1 text-sm">Area / locality<Input value={draft.area} maxLength={60} onChange={e=>update("area",e.target.value)}/></label>
 <label className="grid gap-1 text-sm">Category<select className="h-10 rounded-md border bg-background px-3" value={draft.trade} onChange={e=>update("trade",e.target.value as TradeKey)}>{TRADES.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
 <label className="grid gap-1 text-sm sm:col-span-2">Headline<Input value={draft.headline} maxLength={100} onChange={e=>update("headline",e.target.value)}/></label>
 <label className="grid gap-1 text-sm sm:col-span-2">Bio<Textarea value={draft.bio} maxLength={600} onChange={e=>update("bio",e.target.value)}/></label>
 <label className="grid gap-1 text-sm">Skills (comma-separated)<Input value={draft.skills} onChange={e=>update("skills",e.target.value)}/></label>
 <label className="grid gap-1 text-sm">Languages (comma-separated)<Input value={draft.languages} onChange={e=>update("languages",e.target.value)}/></label>
 <label className="grid gap-1 text-sm">Service areas (comma-separated)<Input value={draft.serviceAreas} onChange={e=>update("serviceAreas",e.target.value)}/></label>
 <label className="grid gap-1 text-sm">Working days<Input value={draft.workingDays} maxLength={40} onChange={e=>update("workingDays",e.target.value)}/></label>
 <label className="grid gap-1 text-sm">Hours<Input value={draft.hours} maxLength={40} onChange={e=>update("hours",e.target.value)}/></label>
 <label className="grid gap-1 text-sm sm:col-span-2">Mandatory reason<Textarea value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} placeholder="Why is support making this correction?"/></label>
 <div className="flex justify-end sm:col-span-2"><Button disabled={!changed.length||draft.name.trim().length<2||!draft.city.trim()||reason.trim().length<5} onClick={()=>setReview(true)}>Review changes ({changed.length})</Button></div>
 </div>:<div className="grid gap-4"><p className="text-sm text-muted-foreground">Confirm each change. Account identity, verification, role, payment, wallet, plan and business-flow data cannot be edited here.</p>
 <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm"><thead><tr><th className="p-2 text-left">Field</th><th className="p-2 text-left">Old value</th><th className="p-2 text-left">New value</th></tr></thead><tbody>{changed.map(key=><tr key={key} className="border-t"><td className="p-2 font-medium">{key}</td><td className="p-2">{String(previous[key])}</td><td className="p-2">{String(next[key])}</td></tr>)}</tbody></table></div>
 <p className="rounded-lg bg-muted p-3 text-sm"><strong>Reason:</strong> {reason.trim()}</p><div className="flex justify-between"><Button variant="outline" onClick={()=>setReview(false)}>Back to edit</Button><Button disabled={busy||!changed.length} onClick={save}>{busy?"Saving…":"Confirm & save"}</Button></div></div>}
 </section></div>}</>;
}
