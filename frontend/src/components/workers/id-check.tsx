import { Link } from "@tanstack/react-router";
import { BadgeCheck, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IdFields } from "@/components/workers/id-fields";
import { idProblem, normalizeId, type GovIdType } from "@/lib/govid";
import { api, apiEnabled } from "@/lib/api";
import { useDemoState } from "@/lib/demo-state";
import { myWorker, type IdType } from "@/lib/store";
import { getWorkerVerificationCardState } from "@/lib/verification-status";

/** The worker asks for an ID check. Proof is submitted to the private server endpoint. */
export function IdCheckCard({ verified, name = "" }: { verified: boolean; name?: string }) {
  const { state } = useDemoState();
  const v = state.verification;
  const [open, setOpen] = useState(false);
  const [idType, setIdType] = useState<IdType>("Aadhaar");
  const [idNumber, setIdNumber] = useState("");
  const [image, setImage] = useState("");
  const [selfie, setSelfie] = useState("");
  const [selfieConsent, setSelfieConsent] = useState(false);
  const [numberError, setNumberError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nameOnId = name;

  // Keep the page behind the dialog fixed and close only on Escape or the explicit X.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busy]);

  const cardState = getWorkerVerificationCardState({ verified, verification: v, serverLive: state.serverLive, apiEnabled });

  if (cardState === "checking")
    return <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700" role="status">Checking your ID verification status…</p>;
  if (cardState === "verified")
    return (
      <p className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900" role="status">
        <BadgeCheck size={16} /> Verified. Your ID is approved and your profile has the green tick.
      </p>
    );
  if (cardState === "submitted")
    return <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900" role="status">Under review. Our verification team will contact you if needed.</p>;
  if (cardState === "approved-unverified")
    return <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="status">Verification removed. Contact support to submit again.</p>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = idProblem(idType as GovIdType, idNumber);
    setNumberError(problem ?? "");
    if (problem) return;
    if (!image) return setError("Add a clear photo of the ID.");
    if (!selfie) return setError("Capture a live selfie with the front camera.");
    if (!selfieConsent) return setError("Please confirm the selfie consent.");
    if (nameOnId.trim().length < 2) return setError("Set your profile name first.");
    if (!apiEnabled) return setError("ID verification is available when connected to SaaraKaam. Please try again online.");
    setError("");
    setBusy(true);
    try {
      const proof = idType === "Aadhaar"
        ? { idType, idNumber: normalizeId(idNumber), nameOnId: nameOnId.trim(), maskedImage: image, maskConfirmed: true as const, liveSelfie: selfie, selfieConsent: true as const }
        : { idType, idNumber: normalizeId(idNumber), nameOnId: nameOnId.trim(), image, liveSelfie: selfie, selfieConsent: true as const };
      await api("/me/verification", { body: proof, timeoutMs: 45_000 });
      toast.success("ID sent for checking", { description: "Your ID photo and live selfie were received securely." });
      setOpen(false);
      window.dispatchEvent(new Event("sabkaam:token"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit your ID. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950">
        <div className="grid gap-1">
          <strong>{v?.status === "Rejected" ? "Your ID verification was rejected" : "Get your green ID verified tick"}</strong>
          {v?.status === "Rejected" && <p>{v.note || "The details did not match. Please check your ID details and try again."}</p>}
        </div>
        <Button size="sm" onClick={() => { setError(""); setOpen(true); }}>{v?.status === "Rejected" ? "Verify again" : "Verify now"}</Button>
      </div>
      {open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-0 sm:p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="worker-id-dialog-title"
            className="flex h-full max-h-full w-full flex-col overflow-hidden bg-background shadow-xl sm:h-auto sm:max-h-[min(92dvh,900px)] sm:max-w-2xl sm:rounded-xl"
          >
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
              <h2 id="worker-id-dialog-title" className="text-base font-semibold">Verify your ID</h2>
              <button type="button" aria-label="Close ID verification" disabled={busy} onClick={() => setOpen(false)} className="rounded-md p-2 hover:bg-muted disabled:opacity-50">
                <X size={20}/>
              </button>
            </header>
            <form onSubmit={submit} noValidate className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div className="grid gap-3 p-4 text-sm">
                <p className="text-muted-foreground">
                  Give the ID details and a clear photo of the ID. Only our verification team can see your ID photo and live selfie. Our team may also call you.
                </p>
                <IdFields
                  idType={idType as GovIdType}
                  onIdType={(value) => { setIdType(value as IdType); setIdNumber(""); setImage(""); setNumberError(""); }}
                  idNumber={idNumber}
                  onIdNumber={setIdNumber}
                  image={image}
                  onImage={setImage}
                  numberError={numberError}
                  selfie={selfie}
                  onSelfie={setSelfie}
                  selfieConsent={selfieConsent}
                  onSelfieConsent={setSelfieConsent}
                />
                <label className="grid gap-1 font-medium">
                  Name as written on the ID <span className="text-destructive">*</span>
                  <Input value={nameOnId} readOnly aria-readonly className="bg-muted" />
                  <span className="text-xs font-normal text-muted-foreground">
                    {v?.status === "Rejected"
                      ? "Must match your profile name and ID. Check your details before submitting again."
                      : "Must match your profile name. You can send your ID details only once. To change them later, contact support."}
                  </span>
                </label>
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className="flex justify-end border-t border-border pt-3">
                  <Button type="submit" disabled={busy}>{busy ? "Submitting securely…" : "Ask for ID check"}</Button>
                </div>
              </div>
            </form>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}

/** The worker's own submitted details and numbers. Read only. */
function ViewDetails({
  v,
  name,
}: {
  v: NonNullable<ReturnType<typeof useDemoState>["state"]["verification"]>;
  name: string;
}) {
  const { state } = useDemoState();
  const mine = myWorker(state);
  const total = state.bookings.filter((b) => mine && b.workerId === mine.id).length;
  return (
    <>
      <p>
        <strong>
          {v.status === "Approved" ? "ID approved" : v.status === "Rejected" ? "ID not approved" : "Waiting for ID check"}.
        </strong>{" "}
        {v.status === "Rejected" ? (
          <>
            {v.note || "The details did not match."} Your ID cannot be changed here. Please{" "}
            <Link to="/support" className="underline">contact support</Link>.
          </>
        ) : (
          <>The SaaraKaam team will call you on your profile number. Keep the original ID with you. You cannot change the details here; to change them, contact support.</>
        )}
      </p>
      <details>
        <summary className="cursor-pointer font-medium">View my details</summary>
        <dl className="mt-2 grid grid-cols-2 gap-1">
          <dt>Name</dt><dd>{name}</dd>
          <dt>ID</dt><dd>{v.idType} ending {v.idLast4}</dd>
          <dt>Status</dt><dd>{v.status}{v.decidedBy ? ` by ${v.decidedBy}` : ""}</dd>
          <dt>Total bookings</dt><dd>{total}</dd>
          <dt>Rating</dt><dd>{mine ? `${mine.rating} (${mine.reviews})` : "-"}</dd>
          <dt>Jobs done</dt><dd>{mine?.jobsDone ?? 0}</dd>
        </dl>
      </details>
    </>
  );
}
