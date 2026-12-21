import { useState } from "react";
import { api } from "@/lib/api";
import { IdPhotoEditor } from "@/components/shared-id-editor";
import { apiEnabled } from "@/lib/api";
import { toast } from "sonner";
import { EmptyState, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { YOU_ID } from "@/lib/admin-data";
import type { VerificationRow } from "@/lib/store";

type OpenedWorker = {
  name: string;
  trade: string;
  city: string;
  area: string;
  rating: number;
  reviews: number;
  jobsDone: number;
  bookings: number;
  photo?: string;
};
type Opened = {
  idType: string;
  idLast4: string;
  /** The full number and the photo (as a picture address). Older checks have neither. */
  idNumber?: string;
  image?: string;
  selfie?: string;
  imageMaskStatus?: "Pending" | "Confirmed";
  nameOnId: string;
  phone: string;
  nameMatches: boolean;
  worker?: OpenedWorker | null;
};

function Row({ row }: { row: VerificationRow }) {
  const { dispatch } = useDemoState();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<null | Opened>(
    row.idLast4 && !apiEnabled
      ? {
          idType: row.idType,
          idLast4: row.idLast4,
          nameOnId: row.nameOnId ?? "",
          phone: row.phone ?? "",
          nameMatches: true,
        }
      : null,
  );
  const [busy, setBusy] = useState(false);
  const [maskStatus, setMaskStatus] = useState<"Pending" | "Confirmed" | undefined>();
  const reveal = async () => {
    if (!apiEnabled) return;
    setBusy(true);
    try {
      const r = await api<{ details: Opened; worker: OpenedWorker | null }>(
        `/admin/verifications/${row.id}/open`,
        { body: {}, admin: true },
      );
      setOpen({ ...r.details, worker: r.worker });
      setMaskStatus(r.details.imageMaskStatus);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open");
    } finally {
      setBusy(false);
    }
  };
  const reviewMask = async (decision: "confirm" | "reupload") => {
    if (!apiEnabled) return;
    setBusy(true);
    try {
      await api(`/admin/verifications/${row.id}/mask-review`, { body: { decision, note: note.trim() }, admin: true });
      if (decision === "confirm") { setMaskStatus("Confirmed"); toast.success("Aadhaar mask confirmed"); }
      else { toast.success("Unmasked image deleted; worker asked to upload again."); window.dispatchEvent(new Event("sabkaam:admin-token")); }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not review mask"); }
    finally { setBusy(false); }
  };
  const [editing, setEditing] = useState(false);
  const [last4, setLast4] = useState("");
  const saveMask = async (image: string) => {
    if (!/^\\d{4}$/.test(last4)) return void toast.error("Aakhri 4 digits likhein");
    setBusy(true);
    try {
      await api(`/admin/verifications/${row.id}/remask`, { body: { image, last4 }, admin: true });
      setOpen((o) => (o ? { ...o, image, idLast4: last4, imageMaskStatus: "Pending" } : o));
      setMaskStatus("Pending");
      setEditing(false);
      toast.success("Masked photo saved. Ab check karke Confirm masked dabayein.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); }
    finally { setBusy(false); }
  };
  const decide = async (decision: "approve" | "reject") => {
    if (decision === "reject" && note.trim().length < 3)
      return void toast.error("Write the reason first so the worker knows what to fix");
    if (apiEnabled) {
      setBusy(true);
      try {
        await api(`/admin/verifications/${row.id}/decide`, { body: { decision, note: note.trim() }, admin: true });
        toast.success(decision === "approve" ? `${row.workerName} is ID verified` : "Check rejected");
        window.dispatchEvent(new Event("sabkaam:admin-token"));
      } catch (e) { toast.error(e instanceof Error ? e.message : "Could not decide"); }
      finally { setBusy(false); }
      return;
    }
    dispatch({ type: "decideVerification", id: row.id, decision, note: note.trim(), at: nowIso() });
    toast.success(decision === "approve" ? `${row.workerName} is ID verified` : "Check rejected");
    setNote("");
  };
  return (
    <article className="moderation-card">
      <header>
        <strong>{row.workerName}</strong>
        <small>
          <Time iso={row.submittedAt} mode="ago" />
        </small>
      </header>
      {!open ? (
        <div className="flex items-center gap-3">
          <p className="text-sm">
            {row.idType} check. Details stay hidden until you open them (your name is saved as the
            reviewer).
          </p>
          <Button size="sm" onClick={reveal} disabled={busy}>
            {busy ? "Opening…" : "Review details"}
          </Button>
        </div>
      ) : (
        <>
          <p>
            {open.idType}{" "}
            {open.idNumber ? (
              <strong className="select-all tracking-wide">{open.idNumber}</strong>
            ) : (
              <>
                ending <strong>{open.idLast4}</strong> {open.idType === "Aadhaar" ? "(only the last 4 digits are stored)" : "(full number is not available)"}
              </>
            )}{" "}
            · name on ID: {open.nameOnId}{" "}
            {open.nameMatches ? (
              "(matches profile)"
            ) : (
              <strong className="text-red-700">(does NOT match profile)</strong>
            )}
          </p>
          {open.worker && (
            <p className="text-sm">
              Profile: {open.worker.name} · {open.worker.trade} · {open.worker.area},{" "}
              {open.worker.city} · {open.worker.bookings} bookings · rating {open.worker.rating} (
              {open.worker.reviews}) · {open.worker.jobsDone} jobs done
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            {open.worker?.photo && <figure><img src={open.worker.photo} alt="Worker profile photo" className="max-h-64 w-full rounded-md border border-border object-contain"/><figcaption className="mt-1 text-xs text-muted-foreground">Profile photo</figcaption></figure>}
            {open.selfie && <figure><img src={open.selfie} alt="Private live selfie for identity review" className="max-h-64 w-full rounded-md border border-border object-contain"/><figcaption className="mt-1 text-xs text-muted-foreground">Live selfie · admin only</figcaption></figure>}
            {open.image && <figure><img src={open.image} alt={`Private ID photo of ${row.workerName}`} className="max-h-64 w-full rounded-md border border-border object-contain"/><figcaption className="mt-1 text-xs text-muted-foreground">{open.idType === "Aadhaar" ? "Masked Aadhaar front · admin-only private response" : "ID photo · admin-only private response"}</figcaption></figure>}
          </div>
          <p>
            Call: <strong>{open.phone || "no number on profile"}</strong>. Compare the live selfie with the profile photo and ID photo. Confirm the name and last 4 digits; the Aadhaar number's first 8 digits are not available.
          </p>
        </>
      )}
      {open?.idType === "Aadhaar" && (
        <div className="grid gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <strong className="text-sm text-amber-950">Agar poora Aadhaar number ya bina chhupa photo dikhe to turant Reject karo.</strong>
          <p className="text-sm text-amber-900">Browser auto-mask is not proof. Approve only after you have visually checked the image and confirmed the mask.</p>
          <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Image mask review: {maskStatus ?? open.imageMaskStatus ?? "Pending"}</span>
          <Button size="sm" variant="outline" disabled={busy || maskStatus === "Confirmed"} onClick={() => void reviewMask("confirm")}>Confirm masked</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void reviewMask("reupload")}>Unmasked — delete & request re-upload</Button>
          <Button size="sm" variant="outline" disabled={busy || !open.image} onClick={() => { setLast4(open.idLast4); setEditing(true); }}>Mask &amp; Save</Button>
          </div>
          {editing && open.image && (
            <div className="grid gap-2">
              <label className="grid max-w-40 gap-1 text-sm">Aakhri 4 digits
                <Input value={last4} inputMode="numeric" maxLength={4} onChange={(e) => setLast4(e.target.value.replace(/\\D/g, ""))} />
              </label>
              <IdPhotoEditor src={open.image} mode="mask" onSave={(url) => void saveMask(url)} onCancel={() => setEditing(false)} />
            </div>
          )}
        </div>
      )}
      <div className="moderation-actions">
        <Input
          aria-label={`Reason for ${row.workerName}`}
          placeholder="Reason (needed to reject)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button size="sm" disabled={!open || busy || (open.idType === "Aadhaar" && maskStatus !== "Confirmed" && open.imageMaskStatus !== "Confirmed")} onClick={() => void decide("approve")}>
          Approve
        </Button>
        <Button size="sm" variant="outline" disabled={!open || busy} onClick={() => void decide("reject")}>
          Reject
        </Button>
      </div>
    </article>
  );
}

/** Support only: clears an ID on file so the worker can give a corrected one. */
function AllowNewId({ row }: { row: VerificationRow }) {
  const [busy, setBusy] = useState(false);
  if (!apiEnabled) return null;
  const run = async () => {
    if (!window.confirm(`Clear the ID on file for ${row.workerName}? They will be asked to give it again.`)) return;
    setBusy(true);
    try {
      await api(`/admin/verifications/${row.id}/reset`, { body: {}, admin: true });
      toast.success("ID cleared", { description: `${row.workerName} can give a new ID now.` });
      window.dispatchEvent(new Event("sabkaam:admin-token")); // reload the admin data
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not clear the ID");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="sm" variant="outline" className="ml-2" onClick={run} disabled={busy}>
      {busy ? "Clearing…" : "Allow a new ID"}
    </Button>
  );
}

/** ID checks waiting for staff. */
export function IdChecks() {
  const { state } = useDemoState();
  const own = state.verification;
  const demoRows: VerificationRow[] =
    own?.status === "Submitted"
      ? [
          {
            ...own,
            id: YOU_ID,
            workerId: YOU_ID,
            workerName: state.workers.find((w) => w.ownerId === YOU_ID)?.name ?? "You",
            phone: state.workers.find((w) => w.ownerId === YOU_ID)?.contact.phone ?? "",
          },
        ]
      : [];
  const rows = (state.adminLive ? state.adminVerifications : demoRows).filter(
    (r) => r.status === "Submitted",
  );
  const decided = (state.adminLive ? state.adminVerifications : [])
    .filter((r) => r.status !== "Submitted")
    .slice(0, 10);
  if (rows.length === 0 && decided.length === 0) return <section className="admin-card"><h2>ID checks</h2><EmptyState title="No identity checks yet." text="Government ID submissions appear here when a worker completes verification." /></section>;
  return (
    <section className="admin-card">
      <h2>ID checks waiting ({rows.length})</h2>
      <div className="moderation-list">
        {rows.map((r) => (
          <Row key={r.id} row={r} />
        ))}
      </div>
      {decided.length > 0 && (
        <ul className="mt-3 text-sm">
          {decided.map((r) => (
            <li key={r.id}>
              {r.workerName}: {r.status} by <strong>{r.decidedBy || "admin"}</strong>
              {r.note ? ` (${r.note})` : ""}
              <AllowNewId row={r} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
