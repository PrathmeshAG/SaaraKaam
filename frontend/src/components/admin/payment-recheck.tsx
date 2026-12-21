// "Check with Razorpay": asks the server what really happened to one payment. The check itself only confirms a booking
// that was waiting or completes a missing ledger row. When the money was taken but no booking uses it, an owner can
// send it back from here, with a reason and a second click to confirm. Everyone else is told to ask an owner.
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/sabkaam";

export type RecheckResult = {
  verdict:
    | "demo"
    | "not-found"
    | "not-captured"
    | "no-booking"
    | "mismatch"
    | "ok"
    | "recovered"
    | "stray";
  message: string;
  action: string;
  razorpay: { id: string; status: string; amount: number; orderId: string; method: string } | null;
  booking: { id: string; status: string; total: number; orderId: string; txn: string } | null;
  canRefund?: boolean;
};

/** Owner only: send an unused payment back to the customer. Asks twice, because it cannot be undone. */
function StrayRefund({
  bookingId,
  paymentId,
  amount,
}: {
  bookingId: string;
  paymentId: string;
  amount: number;
}) {
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");

  const send = async () => {
    setBusy(true);
    try {
      const r = await api<{ amount: number; status: string; already: boolean }>(
        "/admin/payments/refund-stray",
        {
          method: "POST",
          admin: true,
          body: { bookingId, paymentId, reason: reason.trim() },
        },
      );
      toast.success("Refund sent.");
      setDone(
        r.already
          ? "This payment was already refunded. Nothing more was sent."
          : r.status === "Refunded"
            ? `${formatINR(r.amount)} was sent back to the customer.`
            : `${formatINR(r.amount)} is on its way back. Razorpay can take a few minutes to confirm.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send the refund.");
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  if (done) return <p className="mt-3 border-t border-amber-300 pt-3 font-medium">{done}</p>;
  return (
    <div className="mt-3 grid gap-2 border-t border-amber-300 pt-3">
      <p className="font-medium">Send {formatINR(amount)} back to the customer?</p>
      <Input
        aria-label="Reason for the refund"
        value={reason}
        maxLength={300}
        placeholder="Reason, at least 10 characters (saved in the log)"
        onChange={(e) => {
          setReason(e.target.value);
          setConfirming(false);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {confirming ? (
          <>
            <Button size="sm" disabled={busy} onClick={() => void send()}>
              {busy ? "Sending…" : `Yes, refund ${formatINR(amount)}`}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            disabled={reason.trim().length < 10}
            onClick={() => setConfirming(true)}
          >
            Refund {formatINR(amount)}
          </Button>
        )}
      </div>
    </div>
  );
}

const GOOD = new Set(["ok", "recovered"]);
const WARN = new Set(["stray", "mismatch"]);

export function PaymentRecheck({
  bookingId,
  paymentId = "",
  onDone,
}: {
  bookingId?: string;
  paymentId?: string;
  onDone?: () => void;
}) {
  const [pid, setPid] = useState(paymentId);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RecheckResult | null>(null);

  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const body: { bookingId?: string; paymentId?: string } = {};
      if (bookingId) body.bookingId = bookingId;
      if (pid.trim()) body.paymentId = pid.trim();
      const r = await api<RecheckResult>("/admin/payments/recheck", {
        method: "POST",
        admin: true,
        body,
      });
      setResult(r);
      if (r.verdict === "recovered") {
        toast.success("Booking confirmed from the Razorpay payment.");
        onDone?.();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not check this payment.");
    } finally {
      setBusy(false);
    }
  };

  const tone = result
    ? GOOD.has(result.verdict)
      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
      : WARN.has(result.verdict)
        ? "border-amber-300 bg-amber-50 text-amber-950"
        : "border-border bg-muted"
    : "";

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Razorpay payment id"
          className="max-w-xs"
          placeholder="Razorpay payment id (optional)"
          value={pid}
          maxLength={120}
          onChange={(e) => setPid(e.target.value)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={busy || (!bookingId && !pid.trim())}
          onClick={() => void run()}
        >
          {busy ? "Checking…" : "Check with Razorpay"}
        </Button>
      </div>
      {result && (
        <div className={`rounded-lg border p-3 text-sm ${tone}`} role="status">
          <p className="font-medium">{result.message}</p>
          {result.razorpay && (
            <p className="mt-1 text-xs">
              Razorpay: {result.razorpay.status} · {formatINR(result.razorpay.amount)} ·{" "}
              {result.razorpay.method || "method unknown"} · order {result.razorpay.orderId}
            </p>
          )}
          {result.booking && (
            <p className="mt-1 text-xs">
              Booking: {result.booking.status} · {formatINR(result.booking.total)}
            </p>
          )}
          {result.verdict === "stray" &&
            result.razorpay &&
            (result.booking?.id ?? bookingId) &&
            (result.canRefund ? (
              <StrayRefund
                bookingId={(result.booking?.id ?? bookingId) as string}
                paymentId={result.razorpay.id}
                amount={result.razorpay.amount}
              />
            ) : (
              <p className="mt-3 border-t border-amber-300 pt-3 text-xs">
                Only an owner can send this payment back. Ask an owner to open this check.
              </p>
            ))}
        </div>
      )}
    </div>
  );
}
