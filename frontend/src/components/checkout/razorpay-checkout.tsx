import {
  AlertCircle,
  CreditCard,
  Landmark,
  Lock,
  ShieldCheck,
  Smartphone,
  Wallet,
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { type CheckoutResult, GATEWAY_MODE, simulatePayment } from "@/lib/gateway";
import {
  BANKS,
  TEST_HINTS,
  UPI_APPS,
  WALLETS,
  type PaymentMethod,
  cardBrand,
  formatCardNumber,
  formatExpiry,
  isValidUpiId,
  luhnValid,
  validCvv,
  validExpiry,
} from "@/lib/payments";
import { formatINR } from "@/lib/sabkaam";

const METHODS: { key: PaymentMethod; label: string; icon: typeof Smartphone }[] = [
  { key: "UPI", label: "UPI", icon: Smartphone },
  { key: "Card", label: "Card", icon: CreditCard },
  { key: "Netbanking", label: "Netbanking", icon: Landmark },
  { key: "Wallet", label: "Wallet", icon: Wallet },
];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  amount: number;
  /** What the person is paying for, e.g. "Plumber · Suresh Nikose". */
  title: string;
  /** Extra lines shown under the amount (advance, fee, GST…). */
  lines?: { label: string; value: string }[];
  onSuccess: (result: Extract<CheckoutResult, { ok: true }>) => void;
  onFailure?: (result: Extract<CheckoutResult, { ok: false }>) => void;
};

/**
 * A Razorpay-style checkout (UPI, card, netbanking, wallet) running in test mode.
 * It validates every field the way the real one does and never stores card details:
 * they live in this component's state only while the sheet is open.
 */
export function CheckoutSheet({
  open,
  onOpenChange,
  amount,
  title,
  lines = [],
  onSuccess,
  onFailure,
}: Props) {
  const uid = useId();
  const [method, setMethod] = useState<PaymentMethod>("UPI");
  const [upi, setUpi] = useState("");
  const [card, setCard] = useState({ number: "", name: "", expiry: "", cvv: "" });
  const [bank, setBank] = useState<string>(BANKS[0]);
  const [wallet, setWallet] = useState<string>(WALLETS[0]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const alive = useRef(true);
  const [mobile, setMobile] = useState(false);
  const [qr, setQr] = useState("");
  const [launched, setLaunched] = useState(false);
  const [showId, setShowId] = useState(false);
  useEffect(() => {
    setMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
  }, []);
  // Demo payee. When live payments are switched on, this link and QR come from the gateway order.
  const upiLink = `upi://pay?pa=saarakaam@demo&pn=SaaraKaam&am=${amount}&cu=INR&tn=${encodeURIComponent(title.slice(0, 40))}`;
  useEffect(() => {
    if (!open || mobile || method !== "UPI") return;
    let live = true;
    QRCode.toDataURL(upiLink, {
      margin: 1,
      width: 220,
      color: { dark: "#01345e", light: "#ffffff" },
    })
      .then((url) => live && setQr(url))
      .catch(() => live && setQr(""));
    return () => {
      live = false;
    };
  }, [open, mobile, method, upiLink]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Wipe everything typed whenever the sheet closes.
  useEffect(() => {
    if (!open) {
      setUpi("");
      setCard({ number: "", name: "", expiry: "", cvv: "" });
      setErrors({});
      setFailure("");
      setBusy(false);
      setLaunched(false);
      setShowId(false);
    }
  }, [open]);

  const brand = cardBrand(card.number);
  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (method === "UPI" && !isValidUpiId(upi))
      next["upi"] = "Enter a valid UPI ID, like name@bank.";
    if (method === "Card") {
      if (!luhnValid(card.number)) next["number"] = "Enter a valid card number.";
      if (card.name.trim().length < 2) next["name"] = "Enter the name on the card.";
      if (!validExpiry(card.expiry)) next["expiry"] = "Use a future date, MM/YY.";
      if (!validCvv(card.cvv, brand)) next["cvv"] = brand === "Amex" ? "4 digits." : "3 digits.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const pay = async () => {
    if (busy || !validate()) return;
    setBusy(true);
    setFailure("");
    const value =
      method === "UPI"
        ? upi
        : method === "Card"
          ? card.number
          : method === "Netbanking"
            ? bank
            : wallet;
    const result = await simulatePayment({ amount, description: title }, { method, value });
    if (!alive.current) return;
    setBusy(false);
    if (result.ok) {
      onOpenChange(false);
      onSuccess(result);
    } else {
      setFailure(result.reason);
      onFailure?.(result);
    }
  };

  /** UPI by QR or by the phone's UPI app. Payments are demo for now, so this confirms like a real return. */
  const payUpiDemo = async (value: string) => {
    if (busy) return;
    setBusy(true);
    setFailure("");
    const result = await simulatePayment(
      { amount, description: title },
      { method: "UPI", value },
      1400,
    );
    if (!alive.current) return;
    setBusy(false);
    setLaunched(false);
    if (result.ok) {
      onOpenChange(false);
      onSuccess(result);
    } else {
      setFailure(result.reason);
      onFailure?.(result);
    }
  };
  const payUpiRef = useRef(payUpiDemo);
  payUpiRef.current = payUpiDemo;
  // Coming back from the UPI app: check the payment and finish.
  useEffect(() => {
    if (!launched) return;
    const back = () => {
      if (document.visibilityState === "visible") void payUpiRef.current("upi-app");
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [launched]);

  const err = (key: string) =>
    errors[key] ? (
      <p className="mt-1 text-xs text-destructive" role="alert">
        {errors[key]}
      </p>
    ) : null;

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent
        className="max-w-[560px] gap-0 overflow-hidden p-0 notranslate"
        translate="no"
        aria-describedby={`${uid}-d`}
      >
        <div className="flex items-start justify-between bg-primary py-4 pl-5 pr-12 text-primary-foreground">
          <div>
            <DialogTitle className="text-base font-semibold">SaaraKaam checkout</DialogTitle>
            <DialogDescription
              id={`${uid}-d`}
              className="mt-0.5 text-xs text-primary-foreground/75"
            >
              {title}
            </DialogDescription>
          </div>
          <div className="text-right">
            <div className="text-xl font-bold leading-none">{formatINR(amount)}</div>
            <span className="mt-1 inline-block rounded bg-amber-300/90 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-950">
              {GATEWAY_MODE === "test" ? "Test mode" : "Secure"}
            </span>
          </div>
        </div>
        {lines.length > 0 && (
          <dl className="grid gap-1 border-b border-border bg-muted/50 px-5 py-3 text-xs">
            {lines.map((l) => (
              <div key={l.label} className="flex justify-between">
                <dt className="text-muted-foreground">{l.label}</dt>
                <dd className="font-medium">{l.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="grid grid-cols-[116px_1fr] max-sm:grid-cols-1">
          <div
            role="tablist"
            aria-label="Payment method"
            className="flex border-r border-border bg-muted/40 max-sm:overflow-x-auto max-sm:border-b max-sm:border-r-0 sm:flex-col"
          >
            {METHODS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={method === key}
                disabled={busy}
                onClick={() => {
                  setMethod(key);
                  setErrors({});
                  setFailure("");
                }}
                className={`flex items-center gap-2 px-3 py-3 text-left text-sm font-medium max-sm:flex-1 max-sm:justify-center ${
                  method === key
                    ? "bg-card text-primary shadow-[inset_3px_0_0_var(--primary)] max-sm:shadow-none max-sm:underline"
                    : "text-muted-foreground hover:bg-card/60"
                }`}
              >
                <Icon size={16} /> {label}
              </button>
            ))}
          </div>
          <div className="min-h-[238px] p-5" role="tabpanel">
            {method === "UPI" && (
              <div>
                {mobile ? (
                  <div className="upi-mobile">
                    <p className="mb-3 text-sm font-medium">Choose your UPI app</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[...UPI_APPS, "Any UPI app"].map((app, i) => (
                        <button
                          key={app}
                          type="button"
                          className="upi-app-button"
                          disabled={busy}
                          onClick={() => {
                            setLaunched(true);
                            window.location.href = upiLink;
                          }}
                        >
                          <span
                            className="upi-dot"
                            style={{
                              background: ["#4285f4", "#5f259f", "#00b9f1", "#f58220", "#01345e"][
                                i
                              ],
                            }}
                          >
                            {app.charAt(0)}
                          </span>
                          {app}
                        </button>
                      ))}
                    </div>
                    {launched && (
                      <div className="upi-wait" role="status">
                        <span className="btn-spinner is-dark" aria-hidden="true" />
                        {busy
                          ? "Checking your payment…"
                          : "Finish the payment in your UPI app, then come back here."}
                        {!busy && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void payUpiDemo("upi-app")}
                          >
                            I have paid
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="upi-qr">
                    <div className="upi-qr-box">
                      {qr ? (
                        <img
                          src={qr}
                          alt={`UPI QR code to pay ₹${amount}`}
                          width={200}
                          height={200}
                        />
                      ) : (
                        <span className="btn-spinner is-dark" aria-hidden="true" />
                      )}
                    </div>
                    <div className="upi-qr-text">
                      <p className="font-semibold">Scan to pay with any UPI app</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Open Google Pay, PhonePe, Paytm or any UPI app on your phone and scan this
                        code.
                      </p>
                      <Button
                        className="mt-3"
                        size="sm"
                        loading={busy}
                        onClick={() => void payUpiDemo("qr-scan")}
                      >
                        {busy ? "Checking payment…" : "I have paid (demo)"}
                      </Button>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  className="mt-4 text-xs underline"
                  onClick={() => setShowId((v) => !v)}
                >
                  {showId ? "Hide UPI ID" : "Pay with a UPI ID instead"}
                </button>
                {showId && (
                  <div className="mt-2">
                    <label htmlFor={`${uid}-upi`} className="text-sm font-medium">
                      UPI ID
                    </label>
                    <Input
                      id={`${uid}-upi`}
                      value={upi}
                      onChange={(e) => setUpi(e.target.value.slice(0, 80))}
                      placeholder="mobile@upi"
                      autoComplete="off"
                      inputMode="email"
                      aria-invalid={Boolean(errors["upi"])}
                      className="mt-1.5"
                    />
                    {err("upi")}
                  </div>
                )}
              </div>
            )}
            {method === "Card" && (
              <div className="grid gap-3">
                <div>
                  <label htmlFor={`${uid}-cn`} className="text-sm font-medium">
                    Card number{" "}
                    {card.number && (
                      <span className="font-normal text-muted-foreground">· {brand}</span>
                    )}
                  </label>
                  <Input
                    id={`${uid}-cn`}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="1234 5678 9012 3456"
                    value={card.number}
                    onChange={(e) => setCard({ ...card, number: formatCardNumber(e.target.value) })}
                    aria-invalid={Boolean(errors["number"])}
                    className="mt-1.5"
                  />
                  {err("number")}
                </div>
                <div>
                  <label htmlFor={`${uid}-nm`} className="text-sm font-medium">
                    Name on card
                  </label>
                  <Input
                    id={`${uid}-nm`}
                    autoComplete="off"
                    value={card.name}
                    maxLength={40}
                    onChange={(e) =>
                      setCard({ ...card, name: e.target.value.replace(/[^A-Za-z .]/g, "") })
                    }
                    aria-invalid={Boolean(errors["name"])}
                    className="mt-1.5"
                  />
                  {err("name")}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor={`${uid}-ex`} className="text-sm font-medium">
                      Expiry
                    </label>
                    <Input
                      id={`${uid}-ex`}
                      inputMode="numeric"
                      placeholder="MM/YY"
                      autoComplete="off"
                      value={card.expiry}
                      onChange={(e) => setCard({ ...card, expiry: formatExpiry(e.target.value) })}
                      aria-invalid={Boolean(errors["expiry"])}
                      className="mt-1.5"
                    />
                    {err("expiry")}
                  </div>
                  <div>
                    <label htmlFor={`${uid}-cv`} className="text-sm font-medium">
                      CVV
                    </label>
                    <Input
                      id={`${uid}-cv`}
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      value={card.cvv}
                      onChange={(e) =>
                        setCard({ ...card, cvv: e.target.value.replace(/\D/g, "").slice(0, 4) })
                      }
                      aria-invalid={Boolean(errors["cvv"])}
                      className="mt-1.5"
                    />
                    {err("cvv")}
                  </div>
                </div>
              </div>
            )}
            {method === "Netbanking" && (
              <div>
                <label htmlFor={`${uid}-bk`} className="text-sm font-medium">
                  Choose your bank
                </label>
                <select
                  id={`${uid}-bk`}
                  className="full-select mt-1.5"
                  value={bank}
                  onChange={(e) => setBank(e.target.value)}
                >
                  {BANKS.map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
                <p className="mt-3 text-xs text-muted-foreground">
                  You will sign in on your bank&rsquo;s own page to approve.
                </p>
              </div>
            )}
            {method === "Wallet" && (
              <fieldset>
                <legend className="text-sm font-medium">Choose a wallet</legend>
                <div className="mt-2 grid gap-2">
                  {WALLETS.map((w) => (
                    <label
                      key={w}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-muted"
                    >
                      <input
                        type="radio"
                        name={`${uid}-w`}
                        checked={wallet === w}
                        onChange={() => setWallet(w)}
                      />{" "}
                      {w}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {failure && (
              <div
                className="mt-3 flex gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive"
                role="alert"
              >
                <AlertCircle size={15} className="mt-0.5 shrink-0" /> {failure} Try again or pick
                another method.
              </div>
            )}
          </div>
        </div>
        <div className="border-t border-border px-5 py-4">
          {(method !== "UPI" || showId) && (
            <Button className="w-full" size="lg" onClick={pay} loading={busy}>
              {busy ? (
                "Processing payment…"
              ) : (
                <>
                  <Lock size={15} /> Pay {formatINR(amount)}
                </>
              )}
            </Button>
          )}
          <div className="mt-3 flex items-start gap-2 rounded-md bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900">
            <ShieldCheck size={14} className="mt-0.5 shrink-0" />
            <span>
              <strong>Test mode — no real money moves.</strong> Try UPI{" "}
              <code>{TEST_HINTS.upiSuccess}</code> (pass) or <code>{TEST_HINTS.upiFail}</code>{" "}
              (fail); card <code>{TEST_HINTS.cardSuccess}</code> (pass) or{" "}
              <code>{TEST_HINTS.cardFail}</code> (fail), any future expiry, any CVV. Card details
              are never saved.
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
