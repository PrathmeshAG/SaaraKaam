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
  const [upiTouched, setUpiTouched] = useState(false);
  const [withdrawalsPage, setWithdrawalsPage] = useState(1);
  const balance = w?.balance ?? 0;
  const min = w?.minWithdrawal ?? 0;
  // Start with the whole balance filled in, so the button is ready to use as soon as the wallet can be withdrawn.
  useEffect(() => {
    if (!touched && balance >= min && min > 0) setAmount(String(balance));
  }, [balance, min, touched]);
  if (!w) return null;
  const n = Math.floor(Number(amount) || 0);
  const net = Math.max(0, n - w.fee);
  const problem =
    n && n < w.minWithdrawal
      ? `Smallest withdrawal is ${formatINR(w.minWithdrawal)}.`
      : n > w.balance
        ? "More than your wallet."
        : upi && !UPI.test(upi.trim())
          ? "UPI id looks wrong (name@bank)."
          : "";
  const showValidationError =
    (touched && n > 0 && (n < w.minWithdrawal || n > w.balance)) ||
    (upiTouched && Boolean(upi) && !UPI.test(upi.trim()));
  const payoutsNewestFirst = [...w.payouts].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const withdrawalsPageSize = 4;
  const withdrawalsPageCount = Math.max(1, Math.ceil(payoutsNewestFirst.length / withdrawalsPageSize));
  const currentWithdrawalsPage = Math.min(withdrawalsPage, withdrawalsPageCount);
  const visiblePayouts = payoutsNewestFirst.slice((currentWithdrawalsPage - 1) * withdrawalsPageSize, currentWithdrawalsPage * withdrawalsPageSize);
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
      setUpiTouched(false);
      setAmount("");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not request");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <section className="wallet-card worker-earn-wallet notranslate" aria-label="Worker wallet" translate="no">
      <div className="worker-earn-wallet-grid">
        <div className="worker-earn-wallet-summary">
          <div className="worker-earn-wallet-visual">
            <Illustration name="quick-payout" className="wallet-art" />
          </div>
          <div className="wallet-summary">
            <h3>Wallet balance</h3>
            <p className="wallet-balance">{formatINR(w.balance)}</p>
            <small>
              Visit charges are added here after the job is finished, or when the customer closes it
              after the visit.
            </small>
            {held > 0 && (
              <div className="wallet-held">
                <span>On hold until the job is finished</span>
                <strong>{formatINR(held)}</strong>
              </div>
            )}
          </div>
        </div>
        <div className="wallet-withdraw">
          <div className="worker-earn-withdraw-heading"><h3 className="wallet-panel-title">Withdraw to UPI</h3><p>Instant transfer to your linked UPI account</p></div>
          <div className="wallet-form">
            <div className="worker-earn-fields-row">
              <div className="worker-earn-amount-field">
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
              </div>
              <label className="wallet-field">
                <span className="wallet-label">Your UPI ID</span>
                <span className={`wallet-box ${upiTouched && upi && !UPI.test(upi.trim()) ? "is-bad" : ""}`}>
                  <Landmark size={17} aria-hidden="true" />
                  <input
                    type="text"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="name@bank, e.g. 9876543210@upi"
                    value={upi}
                    onChange={(e) => {
                      setUpiTouched(true);
                      setUpi(e.target.value);
                    }}
                  />
                </span>
              </label>
            </div>
            {w.balance < w.minWithdrawal && w.minWithdrawal > 0 && (
              <div className="worker-earn-min-progress">
                <span
                  role="progressbar"
                  aria-label="Wallet progress towards minimum withdrawal"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, (w.balance / w.minWithdrawal) * 100)}
                  style={{ width: `${Math.min(100, (w.balance / w.minWithdrawal) * 100)}%` }}
                />
              </div>
            )}
            <div className="worker-earn-withdraw-actions">
              <div className="worker-earn-withdraw-copy">
                {n > 0 && (
                  <small className="wallet-note">
                    Payout fee: <strong>{formatINR(w.fee)}</strong>. You receive:{" "}
                    <strong>{formatINR(net)}</strong>.
                  </small>
                )}
                {why && (
                  <div className="worker-earn-withdraw-guidance">
                    <small className={`wallet-note ${showValidationError ? "is-bad" : "worker-earn-note-neutral"}`}>{why}</small>
                  </div>
                )}
                <small className="wallet-note">
                  {w.auto && (w.autoMax ?? 0) > 0
                    ? `Withdrawals up to ${formatINR(w.autoMax ?? 0)} to a UPI ID we have paid you on before are sent by themselves, usually within a few minutes. A new UPI ID or a bigger amount is checked by our team first.`
                    : "Our team sends your money to your UPI ID after checking the request."}
                </small>
              </div>
              <Button
                loading={busy}
                disabled={!n || !upi.trim() || Boolean(problem)}
                onClick={() => void submit()}
              >
                {busy ? "Sending request…" : "Withdraw Funds →"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
      {true && (
        <section className="worker-dash-card wallet-history worker-earn-withdrawals" aria-label="Recent withdrawals">
          <div className="worker-earn-history-heading"><div><h3 className="wallet-panel-title">Recent withdrawals</h3><p>Your latest UPI payout activity</p></div><span>{payoutsNewestFirst.length}</span></div>
          {visiblePayouts.length > 0 ? <ul className="wallet-payouts">
            {visiblePayouts.map((p) => (
              <li key={p.id}>
                <span className="wallet-payout-meta">
                  {p.at.slice(0, 10)} · {p.upi}
                </span>
                <strong>
                  {formatINR(p.amount)}
                  <small className={`worker-payout-status ${p.status === "Paid" ? "is-success" : p.status === "Rejected" ? "is-rejected" : "is-pending"}`}>{p.status === "Paid" ? "Success" : PAYOUT_TEXT[p.status] ?? p.status}</small>
                  {p.note && <small>{p.note}</small>}
                </strong>
              </li>
            ))}
          </ul> : <p className="worker-earn-empty">Your completed and pending withdrawals will appear here.</p>}
          <div className="worker-earn-pagination" aria-label="Recent withdrawals pagination">
            <Button type="button" variant="outline" size="sm" disabled={currentWithdrawalsPage === 1} onClick={() => setWithdrawalsPage(currentWithdrawalsPage - 1)}>Previous</Button>
            <span aria-live="polite">Page {currentWithdrawalsPage} of {withdrawalsPageCount}</span>
            <Button type="button" variant="outline" size="sm" disabled={currentWithdrawalsPage === withdrawalsPageCount} onClick={() => setWithdrawalsPage(currentWithdrawalsPage + 1)}>Next</Button>
          </div>
        </section>
      )}
    </>
  );
}
