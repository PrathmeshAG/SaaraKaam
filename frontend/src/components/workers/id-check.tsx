import { Link } from "@tanstack/react-router";
import { BadgeCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { myWorker, type IdType } from "@/lib/store";

const TYPES: IdType[] = ["Aadhaar", "PAN", "Voter ID", "Driving licence", "Passport"];

/** The worker asks for an ID check. Staff call, look at the real document, then approve. No ID number or photo is kept. */
export function IdCheckCard({ verified, name = "" }: { verified: boolean; name?: string }) {
  const { state, dispatch } = useDemoState();
  const v = state.verification;
  const [idType, setIdType] = useState<IdType>("Aadhaar");
  const [last4, setLast4] = useState("");
  const nameOnId = name;
  const [error, setError] = useState("");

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
    if (!/^[0-9A-Za-z]{4}$/.test(last4)) return setError("Enter the last 4 characters of the ID.");
    if (nameOnId.trim().length < 2) return setError("Set your profile name first.");
    setError("");
    dispatch({
      type: "submitVerification",
      idType,
      idLast4: last4.toUpperCase(),
      nameOnId: nameOnId.trim(),
      at: nowIso(),
    });
    toast.success("ID check requested", { description: "We will call you soon." });
    setLast4("");
  };
  return (
    <form
      className="grid gap-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-900"
      onSubmit={submit}
      noValidate
    >
      <strong>Get the green “ID verified” tick</strong>
      <p>
        Verified workers rank higher. Tell us which ID you have. We never ask for the full number or
        a photo here; our team will call you and look at the original ID.
      </p>
      <label className="grid gap-1 font-medium">
        ID type
        <select
          className="settings-select"
          value={idType}
          onChange={(e) => setIdType(e.target.value as IdType)}
        >
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 font-medium">
        Last 4 characters of the ID
        <Input
          value={last4}
          maxLength={4}
          inputMode="text"
          autoComplete="off"
          onChange={(e) => setLast4(e.target.value)}
        />
      </label>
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
