import { Camera, RefreshCw, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { ID_TYPES, type GovIdType, idExample, idHint } from "@/lib/govid";
import { compressIdPhoto, createAadhaarMaskDraft } from "@/lib/id-photo";
import "./id-fields.css";
export function IdFields({ idType, onIdType, idNumber, onIdNumber, image, onImage, numberError, imageError, selfie, onSelfie, selfieConsent, onSelfieConsent, selfieError, consentError, onProcessingChange }: {
  idType: GovIdType; onIdType: (t: GovIdType) => void; idNumber: string; onIdNumber: (n: string) => void;
  image: string; onImage: (dataUrl: string) => void; numberError?: string; imageError?: string;
  selfie: string; onSelfie: (dataUrl: string) => void; selfieConsent: boolean; onSelfieConsent: (value: boolean) => void;
  selfieError?: string; consentError?: string; onProcessingChange?: (value: boolean) => void;
}) {
  const pick = useRef<HTMLInputElement>(null), manualPick = useRef<HTMLInputElement>(null), videoRef = useRef<HTMLVideoElement>(null), streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const [progress, setProgress] = useState(0), [manualMaskOpen, setManualMaskOpen] = useState(false), [manualMaskConfirmed, setManualMaskConfirmed] = useState(false);
  useEffect(() => () => { streamRef.current?.getTracks().forEach(track => track.stop()); }, []);
  useEffect(() => { if (cameraOpen && videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current; }, [cameraOpen]);
  const processing = (value: boolean) => { setBusy(value); onProcessingChange?.(value); };
  const stopCamera = () => { streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null; setCameraOpen(false); };
  const startCamera = async () => {
    setProblem("");
    if (!navigator.mediaDevices?.getUserMedia) { setProblem("Camera is not available in this browser."); return; }
    try { streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: "user" }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false }); setCameraOpen(true); }
    catch { setProblem("Allow access to the front camera, then try again."); }
  };
  const captureSelfie = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) { setProblem("Wait for the front camera to start, then capture."); return; }
    const scale = Math.min(1, 1000 / Math.max(video.videoWidth, video.videoHeight)), canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale)); canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext("2d"); if (!ctx) { setProblem("This browser could not prepare the selfie."); return; }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    let result = "";
    for (const quality of [.82, .7, .58, .46]) { const data = canvas.toDataURL("image/jpeg", quality); if (Math.floor(((data.length - data.indexOf(",") - 1) * 3) / 4) <= 400000) { result = data; break; } }
    if (!result) { setProblem("The selfie is too large. Move closer and try again."); return; }
    onSelfie(result); setProblem(""); stopCamera();
  };
  const choose = async (file?: File) => {
    if (!file) return;
    processing(true); setProblem(""); setProgress(0); onImage("");
    try {
      setManualMaskOpen(false); setManualMaskConfirmed(false);
      if (idType === "Aadhaar") { const result = await createAadhaarMaskDraft(file, setProgress, event => console.warn("[Aadhaar OCR diagnostic]", event)); onImage(result.image); onIdNumber(result.last4); }
      else onImage(await compressIdPhoto(file));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not process this photo.";
      setProblem(message);
    } finally { processing(false); if (pick.current) pick.current.value = ""; }
  };
  const chooseManualMasked = async (file?: File) => {
    if (!file) return;
    if (!manualMaskConfirmed) { setProblem("Pehle confirm karein ki first 8 digits poori tarah black box se cover hain."); return; }
    processing(true); setProblem(""); onImage("");
    try {
      onImage(await compressIdPhoto(file));
      setManualMaskOpen(false);
      setProblem("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not process this photo.");
    } finally {
      processing(false);
      if (manualPick.current) manualPick.current.value = "";
    }
  };
  return <>
    <label className="grid gap-1 text-sm font-medium">ID type <span className="text-destructive">*</span>
      <select aria-label="ID type" className="settings-select w-full" value={idType} onChange={e => { const value = e.target.value as GovIdType; onImage(""); onIdNumber(""); setProblem(""); setManualMaskOpen(false); setManualMaskConfirmed(false); onIdType(value); }}>
        {ID_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
      </select>
    </label>
    <label className="grid gap-1 text-sm font-medium">{idType === "Aadhaar" ? "Last 4 Aadhaar digits" : idType + " number"} <span className="text-destructive">*</span>
      <Input value={idNumber} maxLength={idType === "Aadhaar" ? 4 : 24} inputMode={idType === "Aadhaar" ? "numeric" : undefined} autoComplete="off" autoCapitalize="characters" placeholder={idType === "Aadhaar" ? "1234" : idExample(idType)} onChange={e => onIdNumber(idType === "Aadhaar" ? e.target.value.replace(/\D/g, "").slice(0, 4) : e.target.value)} aria-invalid={Boolean(numberError)} />
      <span className="text-xs font-normal text-muted-foreground">{idType === "Aadhaar" ? "Auto-filled after a successful scan. If you use manual masking, enter the last four digits yourself." : idHint(idType)}</span>
      {numberError && <em className="form-error" role="alert">{numberError}</em>}
    </label>
    <div className="grid gap-2 text-sm font-medium">{idType === "Aadhaar" ? "Masked front-side Aadhaar photo" : "Photo of the ID"} <span className="text-destructive">*</span>
      <input ref={pick} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" id="id-photo" onChange={e => void choose(e.target.files?.[0])} />
      {idType === "Aadhaar" && <input ref={manualPick} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e => void chooseManualMasked(e.target.files?.[0])} />}
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="id-photo" className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium"><Camera size={15} />{busy ? "Aadhaar chhupa rahe hain..." : image ? "Change photo" : "Take or choose a photo"}</label>
        {image && <img src={image} alt="Masked ID photo preview" className="h-24 w-auto rounded-md border border-border object-contain" />}
      </div>
      {busy && <div className="grid gap-1" role="status" aria-live="polite"><progress className="w-full" max={100} value={progress} /><span className="text-xs font-normal text-muted-foreground">Aadhaar chhupa rahe hain... {progress}%</span></div>}
      {problem && <div className="grid gap-2">
        <em className="form-error" role="alert">{problem}</em>
        <button type="button" className="worker-id-secondary" disabled={busy} onClick={() => pick.current?.click()}>Dobara try karein</button>
        {idType === "Aadhaar" && <div className="grid gap-2 rounded-lg border border-border p-3">
          <button type="button" className="worker-id-secondary" disabled={busy} onClick={() => setManualMaskOpen(value => !value)}>Manual masking fallback</button>
          {manualMaskOpen && <>
            <p className="text-xs font-normal text-muted-foreground">Phone ke photo editor mein Aadhaar number ke first 8 digits par solid, opaque black box lagayein. Last 4 digits visible rakhein, edited copy save karein, phir wahi copy select karein. Original photo upload nahi hogi.</p>
            <label className="flex items-start gap-2 text-xs font-normal">
              <input type="checkbox" checked={manualMaskConfirmed} onChange={e => setManualMaskConfirmed(e.target.checked)} className="mt-0.5" />
              I confirm the first 8 Aadhaar digits are fully covered with a solid black box and only the last 4 remain visible.
            </label>
            <button type="button" className="worker-id-camera" disabled={busy || !manualMaskConfirmed} onClick={() => manualPick.current?.click()}>Choose manually masked photo</button>
          </>}
        </div>}
      </div>}
      {image && idType === "Aadhaar" && <span className="text-xs font-normal text-muted-foreground">Only the masked photo is uploaded. The original stays on this device. For manual masking, enter the last 4 digits above.</span>}
      {idType !== "Aadhaar" && <span className="text-xs font-normal text-muted-foreground">Upload a clear front-side photo in good light. Only our verification team can see it.</span>}
      {imageError && <em className="form-error" role="alert">{imageError}</em>}
      <section className="grid gap-2 rounded-lg border border-border p-3">
        <div className="flex items-center gap-2 text-sm font-semibold"><Video size={16} /> Live selfie <span className="text-destructive">*</span></div>
        <p className="text-xs font-normal text-muted-foreground">Take a live photo with your front camera. Gallery uploads are not allowed. Only verification admins can view it.</p>
        {selfie ? <div className="flex items-center gap-3"><img src={selfie} alt="Your captured live selfie" className="h-24 w-24 rounded-lg border border-border object-cover" /><button type="button" className="worker-id-camera" onClick={() => { onSelfie(""); void startCamera(); }}><RefreshCw size={14} /> Retake selfie</button></div>
          : cameraOpen ? <div className="grid gap-2"><video ref={videoRef} autoPlay muted playsInline className="w-full max-w-sm rounded-lg bg-black" /><div className="grid grid-cols-2 gap-2"><button type="button" className="worker-id-camera" onClick={captureSelfie}><Camera size={14} /> Capture selfie</button><button type="button" className="worker-id-secondary" onClick={stopCamera}>Cancel</button></div></div>
          : <button type="button" className="worker-id-camera" onClick={() => void startCamera()}><Camera size={14} /> Open front camera</button>}
        {selfieError && <em className="form-error" role="alert">{selfieError}</em>}
        <label className="flex items-start gap-2 text-xs font-normal"><input type="checkbox" checked={selfieConsent} onChange={e => onSelfieConsent(e.target.checked)} className="mt-0.5" />I consent to SaaraKaam using this live selfie only to verify my identity. <span className="text-destructive">*</span></label>
        {consentError && <em className="form-error" role="alert">{consentError}</em>}
      </section>
    </div>
  </>;
}
