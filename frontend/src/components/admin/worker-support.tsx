// Everything support needs for one worker: contact (masked), starting prices and hours (editable with a reason),
// photos (staff can remove one), lead credits (owners only), wallet and withdrawals (read only), bookings,
// the ID on file (reason needed to view) and notes. Money is shown here but never changed here.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { IdViewer } from "@/components/admin/id-viewer";
import {
  MaskedContact,
  Section,
  SupportNotes,
  type SupportNote,
} from "@/components/admin/support-parts";
import { StatusChip, Time } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { WorkingHoursPicker } from "@/components/workers/working-hours";
import { api } from "@/lib/api";
import { formatINR, refCode } from "@/lib/sabkaam";
import { WEEKDAY_OPTIONS, isValidHours } from "@/lib/workers";

type WorkerSupportView = {
  worker: {
    id: string;
    ownerId: string;
    name: string;
    trade: string;
    headline: string;
    city: string;
    area: string;
    status: string;
    reason: string;
    verified: boolean;
    accepting: boolean;
    createdAt: string;
    plan: string;
    planLeft: number;
    proUntil: string;
    leadCredits: number;
    rating: number;
    reviews: number;
    jobsDone: number;
    failedJobs: number;
    noShows: number;
    jobPrices: Record<string, number>;
    dayRate: number;
    workingDays: string;
    hours: string;
    photo: string;
    portfolioCount: number;
  };
  contact: { accountPhone: string; listedPhone: string; email: string };
  wallet: {
    balance: number;
    payouts: {
      id: string;
      amount: number;
      fee: number;
      net: number;
      status: string;
      requestedAt: string;
      upi: string;
      note: string;
    }[];
  };
  bookings: {
    id: string;
    service: string;
    customer: string;
    status: string;
    total: number;
    visitCharge: number;
    released: number;
    updatedAt: string;
  }[];
  bookingsByStatus: Record<string, number>;
  verification: {
    id: string;
    status: string;
    idType: string;
    idLast4: string;
    tries: number;
    submittedAt: string;
    decidedAt: string;
  } | null;
  notes: SupportNote[];
  canAdjustCredits: boolean;
  canChangePhone: boolean;
};

const reasonOk = (reason: string) => reason.trim().length >= 10;
const label = (slug: string) => slug.replace(/-/g, " ");

/** Starting prices, working days and hours. Only fields that changed are sent, with the reason. */
function PricingHoursEditor({
  view,
  base,
  onSaved,
}: {
  view: WorkerSupportView;
  base: string;
  onSaved: () => void;
}) {
  const w = view.worker;
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(w.jobPrices).map(([k, v]) => [k, String(v)])),
  );
  const [days, setDays] = useState(w.workingDays);
  const [hours, setHours] = useState(w.hours);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const nextPrices: Record<string, number> = {};
  for (const [k, v] of Object.entries(prices)) {
    const n = Number(v);
    if (v.trim() && Number.isInteger(n) && n >= 1 && n <= 100_000) nextPrices[k] = n;
  }
  const pricesBad = Object.entries(prices).some(
    ([, v]) => v.trim() && !(Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 100_000),
  );
  const body: Record<string, unknown> = {};
  if (JSON.stringify(nextPrices) !== JSON.stringify(w.jobPrices)) body["jobPrices"] = nextPrices;
  if (days !== w.workingDays) body["workingDays"] = days;
  if (hours !== w.hours) body["hours"] = hours;
  const changed = Object.keys(body).length > 0;
  const days2 = (WEEKDAY_OPTIONS as readonly string[]).includes(w.workingDays)
    ? [...WEEKDAY_OPTIONS]
    : [w.workingDays, ...WEEKDAY_OPTIONS];

  const save = async () => {
    setBusy(true);
    try {
      await api(`${base}/pricing-hours`, {
        method: "PATCH",
        admin: true,
        body: { ...body, reason: reason.trim() },
      });
      toast.success("Saved. The change is in the activity log.");
      setReason("");
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3 rounded-lg border border-border p-3">
      {Object.keys(w.jobPrices).length === 0 ? (
        <p className="text-muted-foreground">
          No starting prices set yet. The worker adds them from their own page.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.keys(w.jobPrices).map((slug) => (
            <label key={slug} className="grid gap-1 text-xs font-medium text-muted-foreground">
              {label(slug)} (₹)
              <Input
                inputMode="numeric"
                aria-label={`Starting price for ${label(slug)}`}
                value={prices[slug] ?? ""}
                onChange={(e) =>
                  setPrices((old) => ({
                    ...old,
                    [slug]: e.target.value.replace(/\D/g, "").slice(0, 6),
                  }))
                }
              />
            </label>
          ))}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">
          Working days
          <select className="full-select" value={days} onChange={(e) => setDays(e.target.value)}>
            {days2.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <WorkingHoursPicker value={hours} onChange={setHours} />
      </div>
      <label className="grid gap-1 text-sm font-medium">
        Reason (saved in the log)
        <Textarea
          value={reason}
          maxLength={500}
          placeholder="At least 10 characters. For example: worker asked us on a call."
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <div>
        <Button
          size="sm"
          disabled={busy || !changed || pricesBad || !isValidHours(hours) || !reasonOk(reason)}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </div>
  );
}

/** Profile photo and work photos. Staff can remove one with a reason; the worker is told. */
function PhotoModeration({
  base,
  hasPhoto,
  count,
  onSaved,
}: {
  base: string;
  hasPhoto: boolean;
  count: number;
  onSaved: () => void;
}) {
  const [photos, setPhotos] = useState<{ photo: string; portfolio: string[] } | null>(null);
  const [target, setTarget] = useState<
    { kind: "photo" } | { kind: "portfolio"; index: number } | null
  >(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const loadPhotos = async () =>
    setPhotos(await api<{ photo: string; portfolio: string[] }>(`${base}/photos`, { admin: true }));

  const remove = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await api(`${base}/remove-photo`, {
        method: "POST",
        admin: true,
        body:
          target.kind === "photo"
            ? { target: "photo", reason: reason.trim() }
            : { target: "portfolio", index: target.index, reason: reason.trim() },
      });
      toast.success("Photo removed and the worker was told.");
      setTarget(null);
      setReason("");
      await loadPhotos();
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove the photo.");
    } finally {
      setBusy(false);
    }
  };

  if (!hasPhoto && count === 0) return <p className="text-muted-foreground">No photos uploaded.</p>;
  if (!photos)
    return (
      <div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void loadPhotos().catch(() => toast.error("Could not load the photos."))}
        >
          Show photos ({(hasPhoto ? 1 : 0) + count})
        </Button>
      </div>
    );
  const tile = (src: string, name: string, t: NonNullable<typeof target>) => (
    <figure key={name} className="grid gap-1">
      <img
        src={src}
        alt={name}
        className="h-28 w-full rounded-md border border-border object-cover"
      />
      <Button size="sm" variant="outline" onClick={() => setTarget(t)}>
        Remove
      </Button>
    </figure>
  );
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.photo && tile(photos.photo, "Profile photo", { kind: "photo" })}
        {photos.portfolio.map((src, index) =>
          tile(src, `Work photo ${index + 1}`, { kind: "portfolio", index }),
        )}
      </div>
      {target && (
        <div className="grid gap-2 rounded-lg bg-muted p-3">
          <p className="font-medium">
            Remove{" "}
            {target.kind === "photo" ? "the profile photo" : `work photo ${target.index + 1}`}?
          </p>
          <Input
            aria-label="Reason for removing the photo"
            value={reason}
            maxLength={500}
            placeholder="Reason, at least 10 characters (saved in the log)"
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !reasonOk(reason)} onClick={() => void remove()}>
              {busy ? "Removing…" : "Yes, remove"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setTarget(null);
                setReason("");
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Owners only: add or take back lead credits. Always with a reason, never below zero. */
function LeadCredits({
  base,
  credits,
  onSaved,
}: {
  base: string;
  credits: number;
  onSaved: () => void;
}) {
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const n = Number(delta);
  const valid = Number.isInteger(n) && n !== 0 && Math.abs(n) <= 50;
  const apply = async () => {
    setBusy(true);
    try {
      await api(`${base}/lead-credits`, {
        method: "POST",
        admin: true,
        body: { delta: n, reason: reason.trim() },
      });
      toast.success("Lead credits updated.");
      setDelta("");
      setReason("");
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2 rounded-lg border border-border p-3">
      <p>
        Lead credits now: <strong>{credits}</strong>. Use a plus number to add and a minus number to
        take back (up to 50 at a time).
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Credits to add or remove"
          className="w-28"
          inputMode="numeric"
          placeholder="e.g. 5 or -5"
          value={delta}
          onChange={(e) => setDelta(e.target.value.replace(/[^\d-]/g, "").slice(0, 3))}
        />
        <Input
          aria-label="Reason for changing lead credits"
          className="max-w-sm"
          value={reason}
          maxLength={500}
          placeholder="Reason, at least 10 characters (saved in the log)"
          onChange={(e) => setReason(e.target.value)}
        />
        <Button
          size="sm"
          disabled={busy || !valid || !reasonOk(reason)}
          onClick={() => void apply()}
        >
          Apply
        </Button>
      </div>
    </div>
  );
}

/** Owners only: change the number customers reach the worker on, or the number on the worker's account. */
function PhoneChange({ base, onSaved }: { base: string; onSaved: () => void }) {
  const [target, setTarget] = useState<"listedPhone" | "accountPhone">("listedPhone");
  const [phone, setPhone] = useState("");
  const [again, setAgain] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const valid = /^[6-9]\d{9}$/.test(phone) && phone === again;
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 10);

  const apply = async () => {
    setBusy(true);
    try {
      await api(`${base}/change-phone`, {
        method: "POST",
        admin: true,
        body: { target, phone, confirmPhone: again, reason: reason.trim() },
      });
      toast.success("Number changed. The worker was told.");
      setPhone("");
      setAgain("");
      setReason("");
      setConfirming(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change the number.");
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-2 rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">
        Only for a real problem, such as a lost SIM that you checked by call. One change a day per
        worker. The new number must not be used by anyone else. The worker is told, and the log
        keeps both numbers masked.
      </p>
      <label className="grid gap-1 text-sm font-medium">
        Which number
        <select
          className="full-select"
          value={target}
          onChange={(e) => {
            setTarget(e.target.value as typeof target);
            setConfirming(false);
          }}
        >
          <option value="listedPhone">Number shown to customers</option>
          <option value="accountPhone">Account phone</option>
        </select>
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          aria-label="New phone number"
          inputMode="numeric"
          placeholder="New 10-digit number"
          value={phone}
          onChange={(e) => {
            setPhone(digits(e.target.value));
            setConfirming(false);
          }}
        />
        <Input
          aria-label="New phone number again"
          inputMode="numeric"
          placeholder="Type it again"
          value={again}
          onChange={(e) => {
            setAgain(digits(e.target.value));
            setConfirming(false);
          }}
        />
      </div>
      <Input
        aria-label="Reason for changing the number"
        value={reason}
        maxLength={500}
        placeholder="Reason, at least 10 characters (saved in the log)"
        onChange={(e) => {
          setReason(e.target.value);
          setConfirming(false);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {confirming ? (
          <>
            <Button size="sm" disabled={busy} onClick={() => void apply()}>
              {busy ? "Changing…" : "Yes, change the number"}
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
            disabled={!valid || !reasonOk(reason)}
            onClick={() => setConfirming(true)}
          >
            Change number
          </Button>
        )}
      </div>
    </div>
  );
}

export function WorkerSupport({ workerId }: { workerId: string }) {
  const [data, setData] = useState<WorkerSupportView | null>(null);
  const [error, setError] = useState("");
  const base = `/admin/workers/${encodeURIComponent(workerId)}`;

  const load = useCallback(async () => {
    try {
      setData(await api<WorkerSupportView>(`${base}/support`, { admin: true }));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the details.");
    }
  }, [base]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const reveal = (what: "accountPhone" | "listedPhone" | "email") => async (reason: string) =>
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
  const w = data.worker;
  const v = data.verification;

  return (
    <div className="grid gap-5 text-sm">
      <Section title="Summary">
        <p className="flex flex-wrap items-center gap-2">
          <StatusChip status={w.status} />
          <span>
            {w.trade} · {w.area}, {w.city} · {w.verified ? "ID verified" : "not ID verified"} ·{" "}
            {w.accepting ? "taking bookings" : "not taking bookings"}
          </span>
        </p>
        <p className="text-xs text-muted-foreground">
          {w.jobsDone} jobs done · rating {w.rating.toFixed(1)} ({w.reviews}) · {w.failedJobs}{" "}
          failed · {w.noShows} no-shows · plan {w.plan || "none"}
          {w.planLeft ? ` (${w.planLeft} left)` : ""} · joined{" "}
          <Time iso={w.createdAt} mode="date" />
        </p>
        {w.reason && (
          <p className="rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
            Team note on status: {w.reason}
          </p>
        )}
      </Section>

      <Section title="Contact">
        <MaskedContact
          label="Number shown to customers"
          masked={data.contact.listedPhone}
          kind="phone"
          reveal={reveal("listedPhone")}
        />
        <MaskedContact
          label="Account phone"
          masked={data.contact.accountPhone}
          kind="phone"
          reveal={reveal("accountPhone")}
        />
        <MaskedContact
          label="Email"
          masked={data.contact.email}
          kind="email"
          reveal={reveal("email")}
        />
      </Section>

      <Section title="Starting prices and hours">
        <PricingHoursEditor
          key={`${w.workingDays}|${w.hours}|${JSON.stringify(w.jobPrices)}`}
          view={data}
          base={base}
          onSaved={() => void load()}
        />
      </Section>

      <Section title="Photos">
        <PhotoModeration
          base={base}
          hasPhoto={Boolean(w.photo)}
          count={w.portfolioCount}
          onSaved={() => void load()}
        />
      </Section>

      {data.canAdjustCredits && (
        <Section title="Lead credits (owner only)">
          <LeadCredits
            key={w.leadCredits}
            base={base}
            credits={w.leadCredits}
            onSaved={() => void load()}
          />
        </Section>
      )}

      {data.canChangePhone && (
        <Section title="Change phone number (owner only)">
          <PhoneChange base={base} onSaved={() => void load()} />
        </Section>
      )}

      <Section title="Wallet and withdrawals (read only)">
        <p>
          Wallet balance: <strong>{formatINR(data.wallet.balance)}</strong>.{" "}
          {data.canAdjustCredits ? "" : `Lead credits: ${w.leadCredits}.`}
        </p>
        {data.wallet.payouts.length === 0 ? (
          <p className="text-muted-foreground">No withdrawals yet.</p>
        ) : (
          <ul className="grid gap-1.5">
            {data.wallet.payouts.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2.5"
              >
                <span>
                  {formatINR(p.amount)} requested · fee {formatINR(p.fee)} · to receive{" "}
                  {formatINR(p.net)} · {p.upi}
                  <small className="block text-xs text-muted-foreground">
                    <Time iso={p.requestedAt} />
                    {p.note ? ` · ${p.note}` : ""}
                  </small>
                </span>
                <StatusChip status={p.status} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Bookings (latest ${data.bookings.length})`}>
        {data.bookings.length === 0 ? (
          <p className="text-muted-foreground">No bookings yet.</p>
        ) : (
          <ul className="grid gap-1.5">
            {data.bookings.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2.5"
              >
                <span>
                  {b.service} · {b.customer} · {formatINR(b.total)}
                  <small className="block text-xs text-muted-foreground">
                    {refCode("BK", b.id)} · visit charge {formatINR(b.visitCharge)}
                    {b.released ? ` · released ${formatINR(b.released)}` : ""}
                  </small>
                </span>
                <StatusChip status={b.status} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Government ID">
        {v ? (
          <IdViewer verificationId={v.id} status={v.status} idType={v.idType} idLast4={v.idLast4} />
        ) : (
          <p className="text-muted-foreground">No ID on file for this worker.</p>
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

/** The "Support" button on a worker row. Opens everything above in a dialog. */
export function WorkerSupportButton({ workerId, name }: { workerId: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Support
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{name}</DialogTitle>
          </DialogHeader>
          {open && <WorkerSupport workerId={workerId} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
