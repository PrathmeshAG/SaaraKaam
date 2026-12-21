export type PaymentFunnelData = {
  from: string; days: number; asked: number; accepted: number; paid: number; completed: number;
  unpaid: number; waiting: number; noReply: number; declined: number;
};
const pct = (part: number, whole: number) => whole > 0 ? Math.round((part / whole) * 100) : 0;
export function PaymentFunnel({ data }: { data: PaymentFunnelData }) {
  const steps = [
    { label: "Requests sent", value: data.asked, of: data.asked, note: "" },
    { label: "Accepted by a worker", value: data.accepted, of: data.asked, note: "of requests" },
    { label: "Paid by the customer", value: data.paid, of: data.accepted, note: "of accepted" },
    { label: "Visit done and completed", value: data.completed, of: data.paid, note: "of paid" },
  ];
  const decided = data.paid + data.unpaid;
  const lost = [
    { label: "Worker did not answer", value: data.noReply },
    { label: "Worker declined", value: data.declined },
    { label: "Accepted, never paid in time", value: data.unpaid },
    { label: "Accepted, still inside the payment window", value: data.waiting },
  ];
  return <section className="admin-card" aria-label="Where bookings are lost">
    <h3>Where bookings are lost</h3>
    {data.asked === 0 ? <p className="muted-text">No bookings counted yet. Numbers start filling in as customers send requests.</p> : <>
      <p className="muted-text">Counted from {data.from} ({data.days} {data.days === 1 ? "day" : "days"}). A request sent to several workers at once counts once.</p>
      <ol className="grid gap-2">{steps.map((step) => <li key={step.label} className="grid gap-1">
        <div className="flex justify-between gap-3 text-sm"><span>{step.label}</span><strong>{step.value}{step.note ? ` · ${pct(step.value, step.of)}% ${step.note}` : ""}</strong></div>
        <progress className="admin-quota-row" style={{ width: "100%", height: 6 }} max={Math.max(1, data.asked)} value={step.value} aria-label={step.label} />
      </li>)}</ol>
      <h4 className="mt-4 text-sm font-semibold">Lost along the way</h4>
      <ul className="grid gap-1 text-sm">{lost.map((row) => <li key={row.label} className="flex justify-between gap-3"><span>{row.label}</span><strong>{row.value}</strong></li>)}</ul>
      <p className="mt-3 text-sm"><strong>Payment drop-off:</strong>{" "}{decided > 0 ? `${pct(data.unpaid, decided)}% of customers whose worker accepted did not pay (${data.unpaid} of ${decided}).` : "No accepted booking has reached its payment deadline yet."}</p>
      {data.asked < 30 && <p className="muted-text">With fewer than 30 requests, a few bookings swing these numbers a lot. Wait before changing prices.</p>}
    </>}
  </section>;
}
