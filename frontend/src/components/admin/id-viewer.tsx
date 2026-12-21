// Support view of a worker's government ID that is already on file. It asks for a reason first, shows the details,
// and hides them again by itself after two minutes. Every opening is written to the activity log by the server.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

export const ID_VIEW_SECONDS = 120;

type Details = {
  idType: string;
  idLast4: string;
  idNumber: string;
  image: string;
  selfie: string;
  nameOnId: string;
  nameMatches: boolean;
  imageMaskStatus?: string;
};

const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

export function IdViewer({
  verificationId,
  status,
  idType,
  idLast4,
}: {
  verificationId: string;
  status: string;
  idType: string;
  idLast4: string;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState<Details | null>(null);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (!details) return;
    setLeft(ID_VIEW_SECONDS);
    const timer = window.setInterval(() => {
      setLeft((n) => {
        if (n <= 1) {
          window.clearInterval(timer);
          setDetails(null);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [details]);

  const view = async () => {
    setBusy(true);
    try {
      const r = await api<{ details: Details }>(
        `/admin/verifications/${encodeURIComponent(verificationId)}/view`,
        {
          method: "POST",
          admin: true,
          body: { reason: reason.trim() },
        },
      );
      setDetails(r.details);
      setAsking(false);
      setReason("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the ID.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-2 rounded-lg border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>{idType}</strong> ending {idLast4 || "—"} · {status}
        </span>
        {!details && (
          <Button size="sm" variant="outline" onClick={() => setAsking(!asking)}>
            View ID details
          </Button>
        )}
      </div>
      {asking && !details && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Reason for viewing the ID"
            className="max-w-xs"
            placeholder="Why do you need to see this ID? (saved in the log)"
            value={reason}
            maxLength={200}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button size="sm" disabled={busy || reason.trim().length < 5} onClick={() => void view()}>
            {busy ? "Opening…" : "View"}
          </Button>
        </div>
      )}
      {details && (
        <div className="grid gap-2" role="region" aria-label="Government ID details">
          <p>
            Name on ID: <strong>{details.nameOnId}</strong>{" "}
            {details.nameMatches ? "(matches the profile)" : "(does not match the profile)"}
            {details.idNumber ? (
              <>
                {" · "}Number: <strong className="select-all">{details.idNumber}</strong>
              </>
            ) : (
              details.idType === "Aadhaar" && " · Only the last 4 digits are stored for Aadhaar."
            )}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {details.selfie && (
              <img
                src={details.selfie}
                alt="Live selfie"
                className="max-h-56 w-full rounded-md border border-border object-contain"
              />
            )}
            {details.image && (
              <img
                src={details.image}
                alt="ID photo"
                className="max-h-56 w-full rounded-md border border-border object-contain"
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>This hides itself in {clock(left)}.</span>
            <Button size="sm" variant="outline" onClick={() => setDetails(null)}>
              Hide now
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
