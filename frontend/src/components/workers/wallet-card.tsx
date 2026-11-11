// The worker's wallet: visit charges released after the visit code, and withdrawals to UPI.
import { Illustration } from "@/components/illustration";
import { useEffect, useState } from "react";
import { Landmark } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/lib/api";
import { formatINR } from "@/lib/sabkaam";
import { useDemoState } from "@/lib/demo-state";
import { type WalletInfo, useExtra } from "@/lib/sync-extras";

const UPI = /^[A-Za-z0-9._-]{2,40}@[A-Za-z][A-Za-z0-9]{1,20}$/;
/** What the worker reads for each stage of a withdrawal. */
const PAYOUT_TEXT: Record<string, string> = {
  Requested: "Waiting for approval",
  Processing: "Being sent to your UPI",
  Paid: "Paid",
  Rejected: "Rejected, money is back in your wallet",
};

export function WalletCard() {
  const w = useExtra<WalletInfo>("wallet");
  const { state } = useDemoState();
  // Visit charges for visits already done, but the job is not finished yet. They move to the wallet at the end.
  const held = state.workRequests
    .filter(
      (r) =>
        r.visitedAt !== "" &&
        ["Accepted", "Quote sent", "In progress", "Awaiting confirmation", "Disputed"].includes(
          r.status,
        ),
    )
    .reduce((sum, r) => sum + (r.advancePaid || 0), 0);
  const [amount, setAmount] = useState("");
  const [upi, setUpi] = useState(() => {
    try {
      return window.localStorage.getItem("sk-payout-upi") ?? "";
    } catch {
      return "";
    }
  });
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const balance = w?.balance ?? 0;
  const min = w?.minWithdrawal ?? 0;
  // Start with the whole balance filled in, so the button is ready to use as soon as the wallet can be withdrawn.
  useEffect(() => {
    if (!touched && balance >= min && min > 0) setAmount(String(balance));
  }, [balance, min, touched]);
  if (!w) return null;
  const n = Math.floor(Number(amount) || 0);
  const net = Math.max(0, n - w.fee - w.gst);
  const problem =
    n && n < w.minWithdrawal
      ? `Smallest withdrawal is ${formatINR(w.minWithdrawal)}.`
      : n > w.balance
        ? "More than your wallet."
        : upi && !UPI.test(upi.trim())
          ? "UPI id looks wrong (name@bank)."
          : "";
  const why = busy
    ? ""
    : problem ||
      (w.balance < w.minWithdrawal
        ? `You can withdraw once your wallet has ${formatINR(w.minWithdrawal)} or more.`
        : !n
          ? "Enter the amount to withdraw."
          : !upi.trim()
            ? "Enter your UPI ID to withdraw."
            : "");
  const submit = async () => {
    setBusy(true);
    try {
      await api("/me/payouts", {
        body: {
          id: `po_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
          amount: n,
          upi: upi.trim(),
        },
      });
      try {
        window.localStorage.setItem("sk-payout-upi", upi.trim());
      } catch {
        /* the shortcut is optional */
      }
      toast.success("Withdrawal requested. Staff pay it to your UPI soon.");
      setTouched(false);
      setAmount("");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not request");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="activity-card" style={{ marginBottom: 16 }}>
      <Illustration name="quick-payout" className="mb-3 h-28 w-full" />
      <h3 style={{ margin: 0 }}>Wallet</h3>
      <p style={{ fontSize: "1.8rem", fontWeight: 700, margin: "4px 0" }}>{formatINR(w.balance)}</p>
      <small>
        Each visit charge is added here once the job is finished, or when the customer closes it
        after the visit.
      </small>
      {held > 0 && (
        <div className="wallet-held">
          <span>On hold until the job is finished</span>
          <strong>{formatINR(held)}</strong>
        </div>
      )}
      <div className="wallet-form">
        <label className="wallet-field">
          <span className="wallet-label">Amount to withdraw</span>
          <span className="wallet-box">
            <b aria-hidden="true">₹</b>
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder={`Min ${formatINR(w.minWithdrawal).replace("₹", "")}`}
              value={amount}
              onChange={(e) => {
                setTouched(true);
                setAmount(e.target.value.replace(/\D/g, "").slice(0, 6));
              }}
            />
          </span>
        </label>
        {w.balance >= w.minWithdrawal && (
          <button
            type="button"
            className="wallet-all"
            onClick={() => {
              setTouched(true);
              setAmount(String(w.balance));
            }}
          >
            Withdraw all {formatINR(w.balance)}
          </button>
        )}
        <label className="wallet-field">
          <span className="wallet-label">Your UPI ID</span>
          <span className={`wallet-box ${upi && !UPI.test(upi.trim()) ? "is-bad" : ""}`}>
            <Landmark size={17} aria-hidden="true" />
            <input
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="name@bank, e.g. 9876543210@upi"
              value={upi}
              onChange={(e) => setUpi(e.target.value)}
            />
          </span>
        </label>
        {n > 0 && !problem && (
          <small className="wallet-note">
            Transfer fee {formatINR(w.fee)} + GST {formatINR(w.gst)}. You receive about{" "}
            <strong>{formatINR(net)}</strong>.
          </small>
        )}
        {why && (
          <small className={`wallet-note ${n && !problem ? "is-warn" : "is-bad"}`}>{why}</small>
        )}
        <Button
          loading={busy}
          disabled={!n || !upi.trim() || Boolean(problem)}
          onClick={() => void submit()}
        >
          {busy ? "Sending request…" : "Withdraw"}
        </Button>
      </div>
      {w.payouts.length > 0 && (
        <ul
          className="wallet-payouts"
          style={{ margin: "14px 0 0", paddingLeft: 0, listStyle: "none", display: "grid", gap: 6 }}
        >
          {w.payouts.map((p) => (
            <li
              key={p.id}
              style={{ display: "flex", justifyContent: "space-between", fontSize: ".85rem" }}
            >
              <span>
                {p.at.slice(0, 10)} · {p.upi}
              </span>
              <span>
                {formatINR(p.amount)} · {PAYOUT_TEXT[p.status] ?? p.status}
                {p.note ? ` (${p.note})` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
