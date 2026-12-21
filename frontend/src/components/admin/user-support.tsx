// Everything support needs to know about one person: contact (masked), bookings, payments, the fraud check and notes.
import { useCallback, useEffect, useState } from "react";
import {
  MaskedContact,
  Section,
  SupportNotes,
  type SupportNote,
} from "@/components/admin/support-parts";
import { StatusChip, Time } from "@/components/pages/shared";
import { api } from "@/lib/api";
import { formatINR, refCode } from "@/lib/sabkaam";

type UserSupportView = {
  person: {
    id: string;
    name: string;
    status: string;
    city: string;
    locality: string;
    joinedAt: string;
    verified: boolean;
    roleLabel: string;
    workerId: string;
    phone: string;
    email: string;
    teamNote: string;
    acceptedTermsAt: string;
    referralCredit: number;
  };
  bookings: {
    id: string;
    service: string;
    provider: string;
    status: string;
    total: number;
    date: string;
    createdAt: string;
  }[];
  payments: {
    id: string;
    kind: string;
    label: string;
    amount: number;
    status: string;
    method: string;
    at: string;
    ref: string;
  }[];
  fraud: { level: string; score: number; reasons: string[]; status: string } | null;
  notes: SupportNote[];
};

export function UserSupport({ userId }: { userId: string }) {
  const [data, setData] = useState<UserSupportView | null>(null);
  const [error, setError] = useState("");
  const base = `/admin/users/${encodeURIComponent(userId)}`;

  const load = useCallback(async () => {
    try {
      setData(await api<UserSupportView>(`${base}/support`, { admin: true }));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the details.");
    }
  }, [base]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const reveal = (what: "phone" | "email") => async (reason: string) =>
    (
      await api<{ value: string }>(`${base}/reveal-contact`, {
        method: "POST",
        admin: true,
        body: { what, reason },
      })
    ).value;

  if (error)
    return <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading support details…</p>;
  const { person: p } = data;

  return (
    <div className="grid gap-4 border-t border-border pt-3 text-sm">
      <Section title="Contact">
        <MaskedContact label="Phone" masked={p.phone} kind="phone" reveal={reveal("phone")} />
        <MaskedContact label="Email" masked={p.email} kind="email" reveal={reveal("email")} />
        <p className="text-xs text-muted-foreground">
          {p.locality ? `${p.locality}, ` : ""}
          {p.city || "No city"} · joined <Time iso={p.joinedAt} mode="date" />
          {p.workerId ? " · also a worker" : ""}
          {p.referralCredit ? ` · referral credit ${formatINR(p.referralCredit)}` : ""}
        </p>
      </Section>

      {data.fraud && (
        <Section title="Fraud check">
          <p className="rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
            {data.fraud.level} risk ({data.fraud.status}): {data.fraud.reasons.join(" ")}
          </p>
        </Section>
      )}

      <Section title={`Bookings (latest ${data.bookings.length})`}>
        {data.bookings.length === 0 ? (
          <p className="text-muted-foreground">No bookings as a customer.</p>
        ) : (
          <ul className="grid gap-1.5">
            {data.bookings.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2.5"
              >
                <span>
                  {b.service} · {b.provider} · {formatINR(b.total)}
                  <small className="block text-xs text-muted-foreground">
                    {refCode("BK", b.id)} · {b.date}
                  </small>
                </span>
                <StatusChip status={b.status} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Payments (latest ${data.payments.length})`}>
        {data.payments.length === 0 ? (
          <p className="text-muted-foreground">No payments.</p>
        ) : (
          <ul className="grid gap-1.5">
            {data.payments.map((x) => (
              <li
                key={x.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2.5"
              >
                <span>
                  {x.label} · {x.kind === "refund" ? "−" : ""}
                  {formatINR(x.amount)} · {x.method || "—"}
                  <small className="block text-xs text-muted-foreground">
                    <Time iso={x.at} />
                  </small>
                </span>
                <StatusChip status={x.kind === "refund" ? "Refunded" : x.status} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Internal notes (only staff see these)">
        <SupportNotes
          notes={data.notes}
          onAdd={async (text) => {
            const r = await api<{ notes: SupportNote[] }>(`${base}/notes`, {
              method: "POST",
              admin: true,
              body: { text },
            });
            setData((old) => (old ? { ...old, notes: r.notes } : old));
          }}
        />
      </Section>
    </div>
  );
}
