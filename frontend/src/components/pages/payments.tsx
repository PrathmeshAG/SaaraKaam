import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  Download,
  Info,
  Printer,
  Receipt,
  Search,
  SquareArrowOutUpRight,
  Undo2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDemoState } from "@/lib/demo-state";
import type { Payment } from "@/lib/payments";
import { formatINR } from "@/lib/sabkaam";
import { EmptyState } from "./shared";
import "./payments-redesign.css";

type Tab = "all" | "paid" | "refunded" | "failed";
const PAGE_SIZE = 4;
const RANGES = [
  { label: "Last 7 Days", days: 7 },
  { label: "Last 30 Days", days: 30 },
  { label: "Last 90 Days", days: 90 },
  { label: "All time", days: 0 },
] as const;

const isRefund = (p: Payment) => p.kind === "refund" || p.status === "Refunded" || p.status === "Refund pending";
const partsOf = (p: Payment) => p.label.split(/\s[·•]\s/).map((x) => x.trim()).filter(Boolean);
const serviceOf = (p: Payment) => partsOf(p).find((x) => !/^refund$/i.test(x)) ?? p.label;
const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function PaymentsPage() {
  const { state, businessFlowAccess } = useDemoState();
  const [open, setOpen] = useState<Payment | null>(null);
  const [days, setDays] = useState<number>(30);
  const [method, setMethod] = useState("");
  const [service, setService] = useState("");
  const [sort, setSort] = useState<"new" | "old" | "high">("new");
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const all = state.payments;
  const methods = useMemo(() => [...new Set(all.map((p) => p.method).filter(Boolean))] as string[], [all]);
  const services = useMemo(() => [...new Set(all.map(serviceOf))], [all]);
  const bookingIds = useMemo(() => new Set(state.bookings.map((b) => b.id)), [state.bookings]);

  // Everything except the tab: the cards and tab counts describe this set.
  const base = useMemo(() => {
    const since = days ? Date.now() - days * 86_400_000 : 0;
    const q = query.trim().toLowerCase();
    return all.filter(
      (p) =>
        Date.parse(p.at) >= since &&
        (!method || p.method === method) &&
        (!service || serviceOf(p) === service) &&
        (!q || [p.ref, p.paymentId, p.orderId, p.label].some((v) => (v || "").toLowerCase().includes(q))),
    );
  }, [all, days, method, service, query]);

  const paidRows = base.filter((p) => p.status === "Paid");
  const refundRows = base.filter(isRefund);
  const failedRows = base.filter((p) => p.status === "Failed");
  const sum = (rows: Payment[]) => rows.reduce((s, p) => s + p.amount, 0);
  const refundedDone = base.filter((p) => p.status === "Refunded");
  const refunding = base.filter((p) => p.status === "Refund pending");
  const attempts = paidRows.length + failedRows.length;
  const firstAt = all.length ? all.reduce((a, p) => (p.at < a ? p.at : a), all[0]!.at) : "";

  const shown = useMemo(() => {
    const rows = tab === "paid" ? paidRows : tab === "refunded" ? refundRows : tab === "failed" ? failedRows : base;
    return [...rows].sort((a, b) =>
      sort === "high" ? b.amount - a.amount : sort === "old" ? Date.parse(a.at) - Date.parse(b.at) : Date.parse(b.at) - Date.parse(a.at),
    );
  }, [tab, base, paidRows, refundRows, failedRows, sort]);

  useEffect(() => setPage(1), [tab, days, method, service, sort, query]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const visible = shown.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);

  const downloadStatement = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      ["Date", "Description", "Type", "Status", "Method", "Amount (INR)", "Payment ID", "Order ID", "Reference"].map(esc).join(","),
      ...shown.map((p) =>
        [new Date(p.at).toISOString().slice(0, 10), p.label, isRefund(p) ? "Refund" : "Payment", p.status, p.method || "", isRefund(p) ? p.amount : -p.amount, p.paymentId, p.orderId, p.ref]
          .map(esc)
          .join(","),
      ),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "saarakaam-statement.csv" });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const TABS: [Tab, string, number][] = [
    ["all", "All Transactions", base.length],
    ["paid", "Paid", paidRows.length],
    ["refunded", "Refunded", refundRows.length],
    ["failed", "Failed", failedRows.length],
  ];

  return (
    <div className="notranslate pay2" translate="no">
      <PageFrame title="Payments & Receipts" hideHeading wide>
        <div className="pay2-head">
          <div>
            <p className="pay2-crumb">YOUR SPACE / PAYMENTS</p>
            <h1>Payments &amp; Receipts</h1>
            <p className="pay2-sub">Every payment, refund, and receipt in one place.</p>
          </div>
          <div className="pay2-tools">
            <label className="pay2-select">
              <CalendarDays size={15} />
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range">
                {RANGES.map((r) => <option key={r.days} value={r.days}>{r.label}</option>)}
              </select>
              <ChevronDown size={14} />
            </label>
            <label className="pay2-select">
              <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method">
                <option value="">All Methods</option>
                {methods.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <ChevronDown size={14} />
            </label>
            <button type="button" className="pay2-btn" onClick={downloadStatement} disabled={!shown.length}>
              <Download size={15} /> Download Statement
            </button>
            <label className="pay2-search">
              <Search size={15} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by booking ID…" aria-label="Search by booking ID" />
            </label>
          </div>
        </div>

        <section className="pay2-cards" aria-label="Payment summary">
          <article className="pay2-card">
            <div><small>Total Paid</small><strong>{formatINR(sum(paidRows))}</strong></div>
            <span className="pay2-ico is-teal"><SquareArrowOutUpRight size={20} /></span>
            <p><span>{paidRows.length} successful booking{paidRows.length === 1 ? "" : "s"}</span>{firstAt && <em>Active since {new Date(firstAt).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}</em>}</p>
          </article>
          <article className="pay2-card">
            <div><small>Refunded</small><strong>{formatINR(sum(refundedDone))}</strong></div>
            <span className="pay2-ico is-blue"><Undo2 size={20} /></span>
            <p><span>{refundedDone.length} refund{refundedDone.length === 1 ? "" : "s"} processed{refunding.length ? ` · ${formatINR(sum(refunding))} on the way` : ""}</span><em>Credited to original source</em></p>
          </article>
          <article className="pay2-card">
            <div><small>Failed Payments</small><strong>{failedRows.length}</strong></div>
            <span className={`pay2-ico ${failedRows.length ? "is-red" : "is-teal"}`}><CheckCircle2 size={20} /></span>
            <p><span>{failedRows.length ? `${failedRows.length} failed attempt${failedRows.length === 1 ? "" : "s"}` : "No failed transactions"}</span>{attempts > 0 && <em>{Math.round((paidRows.length / attempts) * 100)}% success rate</em>}</p>
          </article>
        </section>

        {all.length === 0 ? (
          <EmptyState
            title="No payments yet."
            text={businessFlowAccess ? "When you book a worker or post a job, the payment shows up here with a receipt." : "When you book a worker, the payment shows up here with a receipt."}
            action={<Button asChild><Link to="/workers">Browse workers <ArrowRight size={15} /></Link></Button>}
          />
        ) : (
          <>
            <div className="pay2-bar">
              <div className="pay2-tabs" role="tablist">
                {TABS.map(([key, label, n]) => (
                  <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "is-on" : ""} onClick={() => setTab(key)}>
                    {label} ({n})
                  </button>
                ))}
              </div>
              <div className="pay2-filters">
                <span>Filter by:</span>
                <label className="pay2-select is-plain">
                  <select value={service} onChange={(e) => setService(e.target.value)} aria-label="Filter by service">
                    <option value="">All services</option>
                    {services.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <ChevronDown size={14} />
                </label>
                <span>Sort:</span>
                <label className="pay2-select is-plain">
                  <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort">
                    <option value="new">Newest first</option>
                    <option value="old">Oldest first</option>
                    <option value="high">Highest amount</option>
                  </select>
                  <ChevronDown size={14} />
                </label>
              </div>
            </div>

            {visible.length === 0 ? (
              <p className="pay2-empty">No transactions match these filters. Try “All time” or clear the search.</p>
            ) : (
              <div className="pay2-list">
                {visible.map((p) => {
                  const refund = isRefund(p);
                  const parts = partsOf(p);
                  const title = refund && !/^refund$/i.test(parts[0] ?? "") ? ["Refund", ...parts].join(" • ") : parts.join(" • ");
                  const hasBooking = bookingIds.has(p.ref);
                  const details = hasBooking ? (
                    <Link key="d" to="/bookings/$bookingId" params={{ bookingId: p.ref }} className={`pay2-act ${refund ? "is-line" : ""}`}>View Details</Link>
                  ) : p.status !== "Failed" ? (
                    <button key="d" type="button" className={`pay2-act ${refund ? "is-line" : ""}`} onClick={() => setOpen(p)}>View Details</button>
                  ) : null;
                  const receipt = p.status !== "Failed" ? (
                    <button key="r" type="button" className={`pay2-act ${refund ? "" : "is-line"}`} onClick={() => setOpen(p)}>Receipt</button>
                  ) : null;
                  return (
                    <article key={p.id} className="pay2-row">
                      <span className="pay2-row-ico">{/cook/i.test(p.label) ? <ChefHat size={20} /> : <Receipt size={20} />}</span>
                      <span className="pay2-row-main">
                        <strong>{title}</strong>
                        <small>{p.method || "—"} • {dateText(p.at)} • {p.paymentId}</small>
                      </span>
                      <span className="pay2-row-note">
                        {p.note || (p.status === "Refund pending" ? "Refund started. It reaches your bank or UPI in about 5 to 7 working days." : "")}
                      </span>
                      <span className="pay2-row-amt">
                        <strong className={refund ? "is-in" : ""}>{refund ? "+" : p.status === "Failed" ? "" : "−"}{formatINR(p.amount)}</strong>
                        <em className={`pay2-chip is-${p.status === "Paid" ? "paid" : p.status === "Failed" ? "failed" : p.status === "Refund pending" ? "wait" : "refund"}`}>{p.status === "Refund pending" ? "Refund pending" : p.status}</em>
                      </span>
                      <span className="pay2-row-acts">{refund ? [details, receipt] : [receipt, details]}</span>
                    </article>
                  );
                })}
              </div>
            )}

            <div className="pay2-foot">
              <span>
                Showing {shown.length ? (cur - 1) * PAGE_SIZE + 1 : 0}–{Math.min(cur * PAGE_SIZE, shown.length)} of {shown.length} transaction{shown.length === 1 ? "" : "s"}
              </span>
              <div>
                <button type="button" className="pay2-pg" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>‹ Previous</button>
                <button type="button" className="pay2-pg" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>Next ›</button>
              </div>
            </div>
          </>
        )}

        <Dialog open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="pay2-dialog notranslate" translate="no">
            <DialogHeader className="sr-only">
              <DialogTitle>{open?.kind === "refund" ? "Refund receipt" : "Payment receipt"}</DialogTitle>
              <DialogDescription>Receipt for payment {open?.paymentId}</DialogDescription>
            </DialogHeader>
            {open && <ReceiptSheet p={open} onClose={() => setOpen(null)} />}
          </DialogContent>
        </Dialog>
      </PageFrame>
    </div>
  );
}

const STATUS_LOOK: Record<Payment["status"], { text: string; cls: string }> = {
  Paid: { text: "Paid", cls: "is-paid" },
  Failed: { text: "Failed", cls: "is-failed" },
  "Refund pending": { text: "Refund Processing", cls: "is-wait" },
  Refunded: { text: "Refund Completed", cls: "is-refund" },
};

/** A receipt that reads like a paper one: dark text on white, so it prints and saves to PDF properly. */
export function ReceiptSheet({ p, onClose }: { p: Payment; onClose?: () => void }) {
  const { state } = useDemoState();
  const refund = p.kind === "refund";
  const no = `SK-${(p.paymentId || p.id).replace(/[^A-Za-z0-9]/g, "").slice(-8).toUpperCase()}`;
  const look = STATUS_LOOK[p.status];
  const when = new Date(p.at);
  const date = when.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const time = when.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  const who = state.profile;
  const rows: [string, string][] = [
    ["Payment ID", p.paymentId || "—"],
    ...(p.orderId ? ([["Order ID", p.orderId]] as [string, string][]) : []),
    ...(p.ref ? ([[refund ? "Refund for" : "Reference", p.ref]] as [string, string][]) : []),
  ];
  const support = /\.example$/.test(state.adminSettings.supportEmail) || !state.adminSettings.supportEmail ? "" : state.adminSettings.supportEmail;
  return (
    <div className="invoice-print rc notranslate" translate="no">
      <header className="rc-head">
        <div className="rc-brand">
          <span className="rc-logo"><img src="/logo-symbol.png" alt="" width={24} height={24} /></span>
          <div>
            <strong>SaaraKaam</strong>
            <small>Local people, good work.</small>
          </div>
        </div>
        <div className="rc-no">
          <small>{refund ? "REFUND RECEIPT" : "PAYMENT RECEIPT"}</small>
          <strong>{no}</strong>
          <small>{date}, {time}</small>
        </div>
      </header>
      <div className="rc-tear" aria-hidden="true" />

      <div className="rc-body">
        <section className="rc-amount">
          <div>
            <small>{refund ? "REFUND AMOUNT" : "AMOUNT PAID"}</small>
            <p>{formatINR(p.amount)}</p>
          </div>
          <span className={`pay2-chip ${look.cls}`}>{p.status !== "Failed" && <Check size={12} />} {look.text}</span>
        </section>

        <section className="rc-who">
          <div>
            <small>{refund ? "REFUNDED TO" : "PAID BY"}</small>
            <strong>{who.name || "Customer"}</strong>
            {who.phone && <span>{who.phone}</span>}
            {who.email && <span className="break-all">{who.email}</span>}
          </div>
          <div>
            <small>METHOD</small>
            <strong>{refund ? "Original payment method" : p.method || "—"}</strong>
            {refund && p.method && <span>{p.method} (Refund processed)</span>}
          </div>
        </section>

        <table className="rc-table">
          <thead>
            <tr><th>DESCRIPTION</th><th>AMOUNT</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>{p.label}{p.ref && <small>Booking ID: {p.ref}</small>}</td>
              <td>{formatINR(p.amount)}</td>
            </tr>
            <tr className="is-total">
              <td>{refund ? "Total refunded" : "Total paid"}</td>
              <td>{formatINR(p.amount)}</td>
            </tr>
          </tbody>
        </table>

        <dl className="rc-ids">
          {rows.filter(([k]) => k !== "Reference" && k !== "Refund for").map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>

        {p.note && <p className="rc-note"><Info size={14} /> <span>{p.note}</span></p>}

        <footer className="rc-foot">
          <p>
            {refund
              ? "Refunds go back to the original payment method and typically take 5 to 7 working days to reflect in your bank account."
              : "This is a computer-generated receipt and needs no signature."}
          </p>
          <p>
            {support
              ? <>Need help? Contact support at <strong>{support}</strong> with your Payment ID.</>
              : "Questions about this payment? Use Help & support in the app and quote the Payment ID."}
          </p>
        </footer>

        <button type="button" className="rc-print print:hidden" onClick={() => window.print()}>
          <Printer size={14} /> Print or Save as PDF
        </button>
        {onClose && (
          <p className="rc-close print:hidden">
            <button type="button" onClick={onClose}>Close Receipt</button> <span>or</span> <button type="button" onClick={onClose}>Done</button>
          </p>
        )}
      </div>
    </div>
  );
}
