import { Camera, Check, Move, RefreshCw, Video } from "lucide-react";
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import "./id-fields.css";
import { ID_TYPES, type GovIdType, idExample, idHint } from "@/lib/govid";
import { compressIdPhoto, createAadhaarMaskDraft, maskAadhaarPhoto, type AadhaarMaskBox } from "@/lib/id-photo";
type Draft = { file: File; previewUrl: string; box: AadhaarMaskBox; autoDetected: boolean };
export function IdFields({ idType, onIdType, idNumber, onIdNumber, image, onImage, numberError, imageError, selfie, onSelfie, selfieConsent, onSelfieConsent, selfieError, consentError, onMaskConfirmationPending }: {
  idType: GovIdType; onIdType: (t: GovIdType) => void; idNumber: string; onIdNumber: (n: string) => void;
  image: string; onImage: (dataUrl: string) => void; numberError?: string; imageError?: string;
  selfie: string; onSelfie: (dataUrl: string) => void; selfieConsent: boolean; onSelfieConsent: (value: boolean) => void;
  selfieError?: string; consentError?: string; onMaskConfirmationPending: (pending: boolean) => void;
}) {
  const pick = useRef<HTMLInputElement>(null), previewRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const drag = useRef<{ x: number; y: number; box: AadhaarMaskBox; width: number; height: number } | null>(null);
  const [busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[draft,setDraft]=useState<Draft|null>(null);
  useEffect(()=>()=>{if(draft?.previewUrl)URL.revokeObjectURL(draft.previewUrl);streamRef.current?.getTracks().forEach(track=>track.stop());},[draft?.previewUrl]);
  useEffect(()=>{if(cameraOpen&&videoRef.current&&streamRef.current)videoRef.current.srcObject=streamRef.current;},[cameraOpen]);
  const stopCamera=()=>{streamRef.current?.getTracks().forEach(track=>track.stop());streamRef.current=null;setCameraOpen(false);};
  const startCamera=async()=>{
    setProblem("");
    if(!navigator.mediaDevices?.getUserMedia){setProblem("This browser cannot access a live camera. Use a supported mobile or desktop browser.");return;}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:"user"},width:{ideal:1280},height:{ideal:1280}},audio:false});
      streamRef.current=stream;setCameraOpen(true);
    }catch{setProblem("Allow access to the front camera, then try again. Gallery upload is not available for a live selfie.");}
  };
  const captureSelfie=()=>{
    const video=videoRef.current;if(!video||!video.videoWidth||!video.videoHeight){setProblem("Wait for the front camera to start, then capture.");return;}
    let side=1000,result="";
    for(let round=0;round<5;round+=1,side=Math.round(side*.75)){
      const scale=Math.min(1,side/Math.max(video.videoWidth,video.videoHeight)),canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
      const ctx=canvas.getContext("2d");if(!ctx){setProblem("This browser could not prepare the selfie.");return;}
      ctx.drawImage(video,0,0,canvas.width,canvas.height);
      for(const quality of [.82,.7,.58,.46]){const data=canvas.toDataURL("image/jpeg",quality);if(Math.floor(((data.length-data.indexOf(",")-1)*3)/4)<=400000){result=data;break;}}
      if(result)break;
    }
    if(!result){setProblem("The selfie is too large. Move closer and try again.");return;}
    onSelfie(result);setProblem("");stopCamera();
  };
  const choose=async(file:File|undefined)=>{
    if(!file)return;setBusy(true);setProblem("");onImage("");onMaskConfirmationPending(false);
    try{
      if(idType==="Aadhaar"){if(draft?.previewUrl)URL.revokeObjectURL(draft.previewUrl);setDraft({file,...await createAadhaarMaskDraft(file)});onMaskConfirmationPending(true);}
      else{if(draft?.previewUrl)URL.revokeObjectURL(draft.previewUrl);setDraft(null);onMaskConfirmationPending(false);onImage(await compressIdPhoto(file));}
    }catch(e){setProblem(e instanceof Error?e.message:"Could not use that picture.");}
    finally{setBusy(false);if(pick.current)pick.current.value="";}
  };
  const moveMask=(event:ReactPointerEvent<HTMLDivElement>)=>{
    if(!drag.current||!previewRef.current)return;const rect=previewRef.current.getBoundingClientRect(),d=drag.current;
    const x=Math.max(0,Math.min(1-d.box.width,d.box.x+(event.clientX-d.x)/d.width)),y=Math.max(0,Math.min(1-d.box.height,d.box.y+(event.clientY-d.y)/d.height));
    setDraft(cur=>cur?{...cur,box:{...cur.box,x,y}}:cur);
  };
  const confirmMask=async()=>{if(!draft)return;setBusy(true);setProblem("");try{const masked=await maskAadhaarPhoto(draft.file,draft.box);URL.revokeObjectURL(draft.previewUrl);setDraft(null);onMaskConfirmationPending(false);onImage(masked);}catch(e){setProblem(e instanceof Error?e.message:"Could not mask this photo.");}finally{setBusy(false);}};
  return <>
    <label className="grid gap-1 text-sm font-medium">ID type <span className="text-destructive">*</span>
      <select aria-label="ID type" className="settings-select w-full" value={idType} onChange={e=>{const value=e.target.value as GovIdType;if(draft?.previewUrl)URL.revokeObjectURL(draft.previewUrl);setDraft(null);onMaskConfirmationPending(false);onImage("");onIdNumber("");setProblem("");onIdType(value);}}>
        {ID_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
      </select>
    </label>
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
        <div className="flex flex-wrap gap-2"><button type="button" className="worker-id-action-primary" disabled={busy} onClick={()=>void confirmMask()}><Check size={16}/><span>{busy?"Masking…":"Confirm masked photo"}</span></button><button type="button" className="worker-id-action-secondary" disabled={busy} onClick={()=>{URL.revokeObjectURL(draft.previewUrl);setDraft(null);onMaskConfirmationPending(false);onImage("");}}>Choose another photo</button></div>
      </div>}
      {image&&idType==="Aadhaar"&&<span className="text-xs font-normal text-muted-foreground">Only the masked preview is sent. The original photo stays on this device.</span>}
      {idType!=="Aadhaar"&&<span className="text-xs font-normal text-muted-foreground">Upload a clear front-side photo in good light. Only our verification team can see it.</span>}
      {(problem||imageError)&&<em className="form-error" role="alert">{problem||imageError}</em>}
            <section className="grid gap-2 rounded-lg border border-border p-3">
        <div className="flex items-center gap-2 text-sm font-semibold"><Video size={16}/> Live selfie <span className="text-destructive">*</span></div>
        <p className="text-xs font-normal text-muted-foreground">Take a live photo with your front camera. Gallery uploads are not allowed. Only verification admins can view it.</p>
        {selfie ? <div className="flex items-center gap-3">
          <img src={selfie} alt="Your captured live selfie" className="h-24 w-24 rounded-lg border border-border object-cover"/>
          <button type="button" className="worker-id-action-primary" onClick={()=>{onSelfie("");void startCamera();}}><RefreshCw size={16}/><span>Retake selfie</span></button>
        </div> : cameraOpen ? <div className="grid gap-2">
          <video ref={videoRef} autoPlay muted playsInline className="w-full max-w-sm rounded-lg bg-black"/>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="worker-id-action-primary" onClick={captureSelfie}><Camera size={16}/><span>Capture selfie</span></button>
            <button type="button" className="worker-id-action-secondary" onClick={stopCamera}>Cancel</button>
          </div>
        </div> : <button type="button" className="worker-id-action-primary" onClick={()=>void startCamera()}><Camera size={16}/><span>Open front camera</span></button>}
        {selfieError&&<em className="form-error" role="alert">{selfieError}</em>}
        <label className="flex items-start gap-2 text-xs font-normal">
          <input type="checkbox" checked={selfieConsent} onChange={e=>onSelfieConsent(e.target.checked)} className="mt-0.5"/>
          I consent to SaaraKaam using this live selfie only to verify my identity. <span className="text-destructive">*</span>
        </label>
        {consentError&&<em className="form-error" role="alert">{consentError}</em>}
      </section>

    </div>
  </>;
}
