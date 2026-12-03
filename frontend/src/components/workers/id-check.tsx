import { Link } from "@tanstack/react-router";
import { BadgeCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IdFields } from "@/components/workers/id-fields";
import { idProblem, normalizeId } from "@/lib/govid";
import { apiEnabled } from "@/lib/api";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { myWorker, type IdType } from "@/lib/store";

const TYPES: IdType[] = ["Aadhaar", "PAN", "Voter ID", "Driving licence", "Passport"];

/** The worker asks for an ID check. Staff call, look at the real document, then approve. No ID number or photo is kept. */
export function IdCheckCard({ verified, name = "" }: { verified: boolean; name?: string }) {
  const { state, dispatch } = useDemoState();
  const v = state.verification;
  const [idType, setIdType] = useState<IdType>("Aadhaar");
  const [idNumber, setIdNumber] = useState("");
  const [image, setImage] = useState("");
  const [numberError, setNumberError] = useState("");
  const nameOnId = name;
  const [error, setError] = useState("");

  // Before the first sync "no ID on file" is not known yet: show nothing rather than the form.
  if (!verified && !v && apiEnabled && !state.serverLive) return null;
  if (verified)
    return (
      <p className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
        <BadgeCheck size={16} /> Your ID is verified. The green tick shows on your profile.
      </p>
    );
  if (v)
    return (
      <div className="grid gap-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-900" role="status">
        <ViewDetails v={v} name={nameOnId} />
      </div>
    );
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = idProblem(idType, idNumber);
    setNumberError(problem ?? "");
    if (problem) return;
    if (!image) return setError("Add a clear photo of the ID.");
    if (nameOnId.trim().length < 2) return setError("Set your profile name first.");
    setError("");
    dispatch({
      type: "submitVerification",
      idType,
      idNumber: normalizeId(idNumber),
      image,
      nameOnId: nameOnId.trim(),
      at: nowIso(),
    });
    toast.success("ID sent for checking", { description: "We will call you soon." });
    setIdNumber("");
    setImage("");
  };
  return (
    <form
      className="grid gap-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-900"
      onSubmit={submit}
      noValidate
    >
      <strong>Get the green “ID verified” tick</strong>
      <p>
        Verified workers rank higher. Give the full ID number and a clear photo of the ID. They are stored
        encrypted and only our verification team can see them. Our team may also call you.
      </p>
      <IdFields
        idType={idType}
        onIdType={setIdType}
        idNumber={idNumber}
        onIdNumber={setIdNumber}
        image={image}
        onImage={setImage}
        numberError={numberError}
      />
      <label className="grid gap-1 font-medium">
        Name as written on the ID
        <Input value={nameOnId} readOnly aria-readonly className="bg-muted" />
        <span className="text-xs font-normal">
          Must be the same as your profile name (your Google sign-in name). You can send your ID
          details only once. To change them later you will have to contact support.
        </span>
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit">Ask for ID check</Button>
    </form>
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
            <Link to="/support" className="underline">
              contact support
            </Link>
            .
          </>
        ) : (
          <>
            The SaaraKaam team will call you on your profile number. Keep the original ID with you. You cannot change the details here; to
            change them, contact support.
          </>
        )}
      </p>
      <details>
        <summary className="cursor-pointer font-medium">View my details</summary>
        <dl className="mt-2 grid grid-cols-2 gap-1">
          <dt>Name</dt>
          <dd>{name}</dd>
          <dt>ID</dt>
          <dd>
            {v.idType} ending {v.idLast4}
          </dd>
          <dt>Status</dt>
          <dd>
            {v.status}
            {v.decidedBy ? ` by ${v.decidedBy}` : ""}
          </dd>
          <dt>Total bookings</dt>
          <dd>{total}</dd>
          <dt>Rating</dt>
          <dd>{mine ? `${mine.rating} (${mine.reviews})` : "-"}</dd>
          <dt>Jobs done</dt>
          <dd>{mine?.jobsDone ?? 0}</dd>
        </dl>
      </details>
    </>
  );
}
