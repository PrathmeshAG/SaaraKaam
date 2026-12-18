import { apiEnabled } from "@/lib/api";
import { Download, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/pages/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminSettings } from "@/lib/admin-data";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { platformChargeBreakdown } from "@/lib/payments";
import { formatINR } from "@/lib/sabkaam";

type Errors = Partial<Record<"email" | "banner" | "money", string>>;
type NumKey =
  | "platformCharge"
  | "leadPackPrice"
  | "leadPackCredits"
  | "freeLeads"
  | "newWorkerVisits"
  | "payWindowMins"
  | "freeCancelHours"
  | "workerResponseMins"
  | "scheduledResponseMins"
  | "confirmHours"
  | "proPrice"
  | "proWeekPrice"
  | "referralCredit"
  | "firstListingOffPct"
  | "minWithdrawal"
  | "payoutFee"
  | "autoPayoutMax";
const NUM_FIELDS: {
  key: NumKey;
  label: string;
  hint: string;
  min: number;
  max: number;
  suffix: string;
}[] = [
  {
    key: "platformCharge",
    label: "Customer platform charge",
    hint: "Paid by the customer on every booking after a worker accepts (includes GST)",
    min: 0,
    max: 500,
    suffix: "₹",
  },
  {
    key: "leadPackPrice",
    label: "Worker customer pack price",
    hint: "What a worker pays for a pack of customers (before GST)",
    min: 0,
    max: 5000,
    suffix: "₹",
  },
  {
    key: "leadPackCredits",
    label: "Customers per pack",
    hint: "How many customers one pack covers",
    min: 1,
    max: 50,
    suffix: "",
  },
  {
    key: "freeLeads",
    label: "Free first customers",
    hint: "Customers a new worker gets free",
    min: 0,
    max: 20,
    suffix: "",
  },
  {
    key: "newWorkerVisits",
    label: "New worker = first … jobs",
    hint: "How many first visits are free for a new worker. On these, customers pay only the platform charge",
    min: 0,
    max: 50,
    suffix: "jobs",
  },
  {
    key: "payWindowMins",
    label: "Customer pay window",
    hint: "Minutes a customer has to pay after a worker accepts",
    min: 2,
    max: 120,
    suffix: "min",
  },
  {
    key: "freeCancelHours",
    label: "Free cancel before visit",
    hint: "Hours before the visit up to which the visit charge is refunded",
    min: 0,
    max: 72,
    suffix: "hours",
  },
  {
    key: "workerResponseMins",
    label: "Reply window (urgent)",
    hint: "Minutes a worker has to accept an urgent request. 10 is the most allowed",
    min: 1,
    max: 10,
    suffix: "min",
  },
  {
    key: "scheduledResponseMins",
    label: "Reply window (planned)",
    hint: "Minutes a worker has to accept a planned booking. 10 is the most allowed",
    min: 1,
    max: 10,
    suffix: "min",
  },
  {
    key: "confirmHours",
    label: "Customer confirm window",
    hint: "Hours the customer has to report a problem before the visit charge goes to the worker (3 at most)",
    min: 1,
    max: 3,
    suffix: "hours",
  },
  {
    key: "proPrice",
    label: "Worker Pro price",
    hint: "Per 30 days, before 18% GST",
    min: 0,
    max: 5000,
    suffix: "₹",
  },
  {
    key: "proWeekPrice",
    label: "Top spot, 7 days",
    hint: "One week in the Featured strip, before 18% GST",
    min: 0,
    max: 2000,
    suffix: "₹",
  },
  {
    key: "minWithdrawal",
    label: "Smallest worker withdrawal",
    hint: "Wallet money can be taken out only in amounts of at least this",
    min: 100,
    max: 10000,
    suffix: "₹",
  },
  {
    key: "payoutFee",
    label: "Payout fee",
    hint: "Deducted once from each withdrawal. Set to 0 to pay the full requested amount.",
    min: 0,
    max: 200,
    suffix: "₹",
  },
  {
    key: "autoPayoutMax",
    label: "Automatic withdrawal limit",
    hint: "Withdrawals up to this are sent by themselves (RazorpayX) when the worker was paid on that UPI ID before. New UPI IDs and bigger amounts wait for staff. 0 = always staff",
    min: 0,
    max: 20000,
    suffix: "₹",
  },
  {
    key: "referralCredit",
    label: "Referral credit",
    hint: "Given to both people, taken off the platform charge",
    min: 0,
    max: 500,
    suffix: "₹",
  },
  {
    key: "firstListingOffPct",
    label: "Launch discount",
    hint: "Off a business's first job post",
    min: 0,
    max: 100,
    suffix: "%",
  },
];

function Switch({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`toggle-switch ${on ? "on" : ""}`}
      onClick={() => onChange(!on)}
    >
      <span />
    </button>
  );
}

export function AdminSettingsPage() {
  const { state, dispatch, resetDemo } = useDemoState();
  const [form, setForm] = useState<AdminSettings>(state.adminSettings);
  const [errors, setErrors] = useState<Errors>({});
  const toNums = (a: AdminSettings) =>
    Object.fromEntries(NUM_FIELDS.map((f) => [f.key, String(a[f.key])])) as Record<NumKey, string>;
  const toPrices = (a: AdminSettings) =>
    Object.fromEntries(a.jobPlans.map((p) => [p.id, String(p.price)])) as Record<string, string>;
  const [nums, setNums] = useState(() => toNums(state.adminSettings));
  const [prices, setPrices] = useState(() => toPrices(state.adminSettings));
  const [confirmReset, setConfirmReset] = useState(false);
  // Keep the form in step with saved settings (for example after a reset or a save). Compared by content, not by object:
  // a refresh brings the same values in a new object, and that used to wipe whatever staff were typing.
  const savedKey = JSON.stringify(state.adminSettings);
  useEffect(() => {
    setForm(state.adminSettings);
    setNums(toNums(state.adminSettings));
    setPrices(toPrices(state.adminSettings));
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const merged = (): AdminSettings => ({
    ...form,
    ...(Object.fromEntries(NUM_FIELDS.map((f) => [f.key, Number(nums[f.key])])) as Record<
      NumKey,
      number
    >),
    jobPlans: form.jobPlans.map((p) => ({ ...p, price: Number(prices[p.id]) })),
  });
  const breakdown = platformChargeBreakdown(Number(nums.platformCharge) || 0);
  const dirty = JSON.stringify(merged()) !== JSON.stringify(state.adminSettings);
  const set = <K extends keyof AdminSettings>(key: K, value: AdminSettings[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const found: Errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.supportEmail))
      found.email = "Enter a valid email address.";
    if (form.bannerEnabled && (form.bannerText.trim().length < 5 || form.bannerText.length > 120))
      found.banner = "The banner needs 5 to 120 characters.";
    const bad =
      NUM_FIELDS.some(
        (f) =>
          !(f.key === "payoutFee" ? /^\d+(\.\d{1,2})?$/.test(nums[f.key].trim()) : /^\d+$/.test(nums[f.key].trim())) ||
          Number(nums[f.key]) < f.min ||
          Number(nums[f.key]) > f.max,
      ) ||
      form.jobPlans.some(
        (p) =>
          !/^\d+$/.test((prices[p.id] ?? "").trim()) ||
          Number(prices[p.id]) < 0 ||
          Number(prices[p.id]) > 100000,
      );
    if (bad)
      found.money = "Check the pricing numbers and make sure they are inside the allowed range.";
    setErrors(found);
    if (Object.keys(found).length) return;
    // The server rejects unknown keys, so send only fields that actually changed.
    const next = merged();
    const patch = Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) =>
          JSON.stringify(value) !== JSON.stringify((state.adminSettings as unknown as Record<string, unknown>)[key]),
      ),
    ) as Partial<AdminSettings>;
    if (Object.keys(patch).length === 0) return;
    dispatch({ type: "updateAdminSettings", patch, at: nowIso() });
    toast.success("Settings saved", {
      description: "New bookings use the updated charges straight away.",
    });
  };
  const exportLog = () => {
    const rows = [
      "time,actor,action",
      ...state.audit.map((a) => `${a.at},"${a.actor}","${a.action.replace(/"/g, '""')}"`),
    ];
    const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "sabkaam-admin-log.csv";
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Admin log downloaded");
  };

  return (
    <form className="admin-card admin-settings-form" onSubmit={save} noValidate>
      <h2>Platform settings</h2>
      <div className="rounded-lg bg-muted/50 p-3 text-sm">
        <strong>Where one platform charge goes</strong>
        <ul className="mt-1 grid gap-0.5 text-xs">
          <li>Customer pays: {formatINR(breakdown.gross)}</li>
          <li>GST (18% included): {formatINR(breakdown.gst)}</li>
          <li>Razorpay fee (about 2% + GST): {formatINR(breakdown.gateway)}</li>
          <li>
            <strong>Left for server, database, marketing, team: {formatINR(breakdown.left)}</strong>
          </li>
        </ul>
      </div>
      <h3 className="mt-6">Company details (shown on legal pages)</h3>
      {(["companyName", "companyAddress", "grievanceName", "grievanceEmail", "grievancePhone"] as const).some(
        (k) => /\[|\.example/.test(form[k]),
      ) && (
        <p className="rounded-lg border border-amber-500 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
          Some company details still hold sample text (like “[Company legal name]”). The public legal pages show it to everyone. Fill in
          the real company name, address and Grievance Officer before launch.
        </p>
      )}
      {(
        [
          ["companyName", "Company legal name"],
          ["companyAddress", "Registered address"],
          ["gstin", "GSTIN (leave empty until you have one; it is not shown on receipts)"],
          ["jurisdiction", "Courts at (city, state)"],
          ["grievanceName", "Grievance Officer name"],
          ["grievanceEmail", "Grievance email"],
          ["grievancePhone", "Grievance phone"],
        ] as const
      ).map(([k, label]) => (
        <div key={k} className="setting-row">
          <span>
            <strong>{label}</strong>
          </span>
          <Input aria-label={label} value={form[k]} onChange={(e) => set(k, e.target.value)} />
        </div>
      ))}
      <h3 className="mt-6">Payments & pricing</h3>
      {NUM_FIELDS.map((f) => (
        <div key={f.key} className="setting-row">
          <span>
            <strong>{f.label}</strong>
            <small>{f.hint}</small>
          </span>
          <span className="fee-input">
            <Input
              aria-label={f.label}
              inputMode={f.key === "payoutFee" ? "decimal" : "numeric"}
              value={nums[f.key]}
              onChange={(e) => setNums({ ...nums, [f.key]: e.target.value })}
            />
            <i>{f.suffix}</i>
          </span>
        </div>
      ))}
      {form.jobPlans.map((p) => (
        <div key={p.id} className="setting-row">
          <span>
            <strong>{p.name} plan price</strong>
            <small>
              Before 18% GST · {p.days} days · {p.posts} post{p.posts > 1 ? "s" : ""}
            </small>
          </span>
          <span className="fee-input">
            <Input
              aria-label={`${p.name} plan price`}
              inputMode="numeric"
              value={prices[p.id] ?? ""}
              onChange={(e) => setPrices({ ...prices, [p.id]: e.target.value })}
            />
            <i>₹</i>
          </span>
        </div>
      ))}
      {errors.money && (
        <p className="form-error" role="alert">
          {errors.money}
        </p>
      )}
      <div className="setting-row">
        <span>
          <strong>Worker phone visibility</strong>
          <small>“After booking” hides the number until a booking is confirmed</small>
        </span>
        <select
          className="full-select w-auto"
          aria-label="Worker phone visibility"
          value={form.contactVisibility}
          onChange={(e) =>
            set("contactVisibility", e.target.value as AdminSettings["contactVisibility"])
          }
        >
          <option value="after-booking">After booking</option>
          <option value="always">Always visible</option>
        </select>
      </div>
      <div className="setting-row">
        <span>
          <strong>Review new worker profiles</strong>
          <small>When off, new workers go live immediately</small>
        </span>
        <Switch
          on={form.requireWorkerReview}
          label="Review new worker profiles"
          onChange={(v) => set("requireWorkerReview", v)}
        />
      </div>
      <h3 className="mt-6">Moderation & notices</h3>
      <div className="setting-row">
        <span>
          <strong>Review new work posts</strong>
          <small>When off, new posts go live immediately</small>
        </span>
        <Switch
          on={form.requireListingReview}
          label="Review new work posts"
          onChange={(v) => set("requireListingReview", v)}
        />
      </div>
      <div className="setting-row">
        <span>
          <strong>Check business ID before a job goes live</strong>
          <small>When off, job posts from every business go live at once (flagged words still hold a post)</small>
        </span>
        <Switch
          on={form.requireBusinessVerification}
          label="Check business ID before a job goes live"
          onChange={(v) => set("requireBusinessVerification", v)}
        />
      </div>
      <div className="setting-row">
        <span>
          <strong>Allow category suggestions</strong>
          <small>People can suggest new categories when they post</small>
        </span>
        <Switch
          on={form.allowCategorySuggestions}
          label="Allow category suggestions"
          onChange={(v) => set("allowCategorySuggestions", v)}
        />
      </div>
      <div className="setting-row stacked">
        <span>
          <strong>Safety keywords</strong>
          <small>Posts that contain these words are flagged automatically (comma separated)</small>
        </span>
        <Input
          aria-label="Safety keywords"
          value={form.autoFlagKeywords}
          onChange={(event) => set("autoFlagKeywords", event.target.value)}
        />
      </div>
      <div className="setting-row stacked">
        <span>
          <strong>Support email</strong>
          <small>Shown in help and support (sample address)</small>
        </span>
        <Input
          aria-label="Support email"
          type="email"
          value={form.supportEmail}
          onChange={(event) => set("supportEmail", event.target.value)}
          aria-invalid={Boolean(errors.email)}
        />
      </div>
      {errors.email && (
        <p className="form-error" role="alert">
          {errors.email}
        </p>
      )}
      <div className="setting-row">
        <span>
          <strong>Announcement banner</strong>
          <small>Show a notice across the whole app</small>
        </span>
        <Switch
          on={form.bannerEnabled}
          label="Announcement banner"
          onChange={(v) => set("bannerEnabled", v)}
        />
      </div>
      {form.bannerEnabled && (
        <div className="setting-row stacked">
          <Input
            aria-label="Banner text"
            value={form.bannerText}
            maxLength={120}
            onChange={(event) => set("bannerText", event.target.value)}
            aria-invalid={Boolean(errors.banner)}
          />
          {errors.banner && (
            <p className="form-error" role="alert">
              {errors.banner}
            </p>
          )}
        </div>
      )}
      <div className="settings-actions">
        <Button type="submit" disabled={!dirty}>
          Save settings
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={!dirty}
          onClick={() => {
            setForm(state.adminSettings);
            setNums(toNums(state.adminSettings));
            setPrices(toPrices(state.adminSettings));
            setErrors({});
          }}
        >
          Discard changes
        </Button>
      </div>
      <div className="danger-zone">
        <h3>{state.adminLive ? "Admin log" : "Demo data"}</h3>
        <div className="settings-actions">
          <Button type="button" variant="outline" onClick={exportLog}>
            <Download size={14} /> Download admin log
          </Button>
          {/* Resetting is for the practice workspace only. On a real site it would wipe real people's records. */}
          {!state.adminLive && !apiEnabled && (
            <Button type="button" variant="outline" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={14} /> Reset all demo data
            </Button>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset all demo data?"
        description="This restores every sample record and removes all decisions, posts, bookings and settings changes."
        confirmLabel="Reset everything"
        destructive
        onConfirm={resetDemo}
      />
    </form>
  );
}
