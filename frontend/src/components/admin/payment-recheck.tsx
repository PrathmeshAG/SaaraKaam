// "Check with Razorpay": asks the server what really happened to one payment. The server only confirms a booking
// that was waiting or completes a missing ledger row; it never refunds. Staff decide anything else.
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
};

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
        </div>
      )}
    </div>
  );
}
