import { Camera, Check, Move } from "lucide-react";
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { ID_TYPES, type GovIdType, idExample, idHint } from "@/lib/govid";
import { compressIdPhoto, createAadhaarMaskDraft, maskAadhaarPhoto, type AadhaarMaskBox } from "@/lib/id-photo";
type Draft = { file: File; previewUrl: string; box: AadhaarMaskBox; autoDetected: boolean };
export function IdFields({ idType, onIdType, idNumber, onIdNumber, image, onImage, numberError, imageError }: {
  idType: GovIdType; onIdType: (t: GovIdType) => void; idNumber: string; onIdNumber: (n: string) => void;
  image: string; onImage: (dataUrl: string) => void; numberError?: string; imageError?: string;
}) {
  const pick = useRef<HTMLInputElement>(null), previewRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; box: AadhaarMaskBox; width: number; height: number } | null>(null);
  const [busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[draft,setDraft]=useState<Draft|null>(null);
  useEffect(()=>()=>{if(draft?.previewUrl)URL.revokeObjectURL(draft.previewUrl);},[draft?.previewUrl]);
  const choose=async(file:File|undefined)=>{
    if(!file)return;setBusy(true);setProblem("");onImage("");
    try{
      if(idType==="Aadhaar"){if(draft?.previewUrl)URL.revokeObjectURL(draft.previewUrl);setDraft({file,...await createAadhaarMaskDraft(file)});}
      else{if(draft?.previewUrl)URL.revokeObjectURL(draft.previewUrl);setDraft(null);onImage(await compressIdPhoto(file));}
    }catch(e){setProblem(e instanceof Error?e.message:"Could not use that picture.");}
    finally{setBusy(false);if(pick.current)pick.current.value="";}
  };
  const moveMask=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(!drag.current||!previewRef.current)return;const rect=previewRef.current.getBoundingClientRect(),d=drag.current;
    const x=Math.max(0,Math.min(1-d.box.width,d.box.x+(event.clientX-d.x)/d.width)),y=Math.max(0,Math.min(1-d.box.height,d.box.y+(event.clientY-d.y)/d.height));
    setDraft(cur=>cur?{...cur,box:{...cur.box,x,y}}:cur);
  };
  const confirmMask=async()=>{if(!draft)return;setBusy(true);setProblem("");try{const masked=await maskAadhaarPhoto(draft.file,draft.box);URL.revokeObjectURL(draft.previewUrl);setDraft(null);onImage(masked);}catch(e){setProblem(e instanceof Error?e.message:"Could not mask this photo.");}finally{setBusy(false);}};
  return <>
    <div className="grid gap-1 text-sm font-medium"><span>ID type <span className="text-destructive">*</span></span>
      <details className="worker-id-type-picker"><summary aria-label="Choose ID type">{idType}</summary>
        <div className="worker-id-type-options" role="listbox" aria-label="ID type">{ID_TYPES.map(t=><button key={t} type="button" role="option" aria-selected={idType===t} onClick={e=>{if(draft?.previewUrl)URL.revokeObjectURL(draft.previewUrl);setDraft(null);onImage("");onIdNumber("");setProblem("");onIdType(t);e.currentTarget.closest("details")?.removeAttribute("open");}}>{t}</button>)}</div>
      </details>
    </div>
    <label className="grid gap-1 text-sm font-medium">{idType==="Aadhaar"?"Last 4 Aadhaar digits":idType+" number"} <span className="text-destructive">*</span>
      <Input value={idNumber} maxLength={idType==="Aadhaar"?4:24} inputMode={idType==="Aadhaar"?"numeric":undefined} autoComplete="off" autoCapitalize="characters" placeholder={idType==="Aadhaar"?"1234":idExample(idType)} onChange={e=>onIdNumber(idType==="Aadhaar"?e.target.value.replace(/\D/g,"").slice(0,4):e.target.value)} aria-invalid={Boolean(numberError)}/>
      <span className="text-xs font-normal text-muted-foreground">{idType==="Aadhaar"?"Enter only the last 4 digits. Never type the full number.":idHint(idType)}</span>
      {numberError&&<em className="form-error" role="alert">{numberError}</em>}
    </label>
    <div className="grid gap-2 text-sm font-medium">{idType==="Aadhaar"?"Masked front-side Aadhaar photo":"Photo of the ID"} <span className="text-destructive">*</span>
      <input ref={pick} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="id-photo" onChange={e=>void choose(e.target.files?.[0])}/>
      <div className="flex flex-wrap items-center gap-3"><label htmlFor="id-photo" className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium"><Camera size={15}/>{busy?"Preparing…":image||draft?"Change photo":"Take or choose a photo"}</label>{image&&!draft&&<img src={image} alt="Masked ID photo preview" className="h-24 w-auto rounded-md border border-border object-contain"/>}</div>
      {draft&&<div className="grid gap-2">
        <p className="text-xs font-normal text-muted-foreground">{draft.autoDetected?"We found the Aadhaar number and covered its first 8 digits. Check the black box; drag it if needed.":"We could not identify the number confidently. Move the black box over the first 8 digits, then confirm."}</p>
        <div ref={previewRef} className="worker-aadhaar-mask-preview"><img src={draft.previewUrl} alt="Aadhaar front photo with a movable mask preview"/>
          <div className="worker-aadhaar-mask-box" role="slider" aria-label="Move black mask over first 8 Aadhaar digits" tabIndex={0} style={{left:`${draft.box.x*100}%`,top:`${draft.box.y*100}%`,width:`${draft.box.width*100}%`,height:`${draft.box.height*100}%`}}
            onPointerDown={e=>{const rect=previewRef.current?.getBoundingClientRect();if(!rect)return;drag.current={x:e.clientX,y:e.clientY,box:draft.box,width:rect.width,height:rect.height};e.currentTarget.setPointerCapture(e.pointerId);}}
            onPointerMove={moveMask} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}
            onKeyDown={e=>{const step=.01;if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();setDraft(cur=>cur?{...cur,box:{...cur.box,x:Math.max(0,Math.min(1-cur.box.width,cur.box.x+(e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0))),y:Math.max(0,Math.min(1-cur.box.height,cur.box.y+(e.key==="ArrowUp"?-step:e.key==="ArrowDown"?step:0)))}}:cur);}}}><Move size={14}/></div>
        </div>
        <div className="flex flex-wrap gap-2"><button type="button" className="worker-setup-add-row" disabled={busy} onClick={()=>void confirmMask()}><Check size={15}/>{busy?"Masking…":"Confirm masked photo"}</button><button type="button" className="text-sm underline" onClick={()=>{URL.revokeObjectURL(draft.previewUrl);setDraft(null);onImage("");}}>Choose another photo</button></div>
      </div>}
      {image&&idType==="Aadhaar"&&<span className="text-xs font-normal text-muted-foreground">Only the masked preview is sent. The original photo stays on this device.</span>}
      {idType!=="Aadhaar"&&<span className="text-xs font-normal text-muted-foreground">Upload a clear front-side photo in good light. Only our verification team can see it.</span>}
      {(problem||imageError)&&<em className="form-error" role="alert">{problem||imageError}</em>}
    </div>
  </>;
}
