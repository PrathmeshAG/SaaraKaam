// Workman settings: contact preferences, social links and booking alerts.
// These used to sit inside worker registration. They live here so registration stays short.
import { Download, Lock } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { parseFacebook, parseInstagram } from "@/lib/contact";
import { useDemoState } from "@/lib/demo-state";
import { installApp, useInstallApp } from "@/lib/install";
import { registerWorker } from "@/lib/push";
import { canShowSocial, DEFAULT_NOTIFY, jobPriceKey, LEVEL_COLOURS, sizesOf, WORK_LEVELS, workerSizes, type Worker } from "@/lib/workers";
import { useCategories } from "@/lib/use-categories";
import { NIGHT_MIN_JOBS, NIGHT_MIN_RATING, NIGHT_TRADES } from "@/lib/schedule";
import { serverMode } from "@/lib/server-sync";

/** Direct install button. Opens the real install popup on Android and laptop Chrome / Edge; iPhone needs Add to Home Screen. */
function InstallAppButton() {
  const { installed } = useInstallApp();
  useEffect(() => {
    void registerWorker();
  }, []);
  if (installed) return <p className="text-xs font-medium text-emerald-700">SaaraKaam is installed on this device.</p>;
  return (
    <Button type="button" className="w-full sm:w-fit" onClick={() => void installApp()}>
      <Download size={16} /> Install app
    </Button>
  );
}

/** Why the app is installed from Chrome, with a direct install button. Used on the registration review step. */
export function InstallAppCard() {
  return (
    <div className="grid gap-2 rounded-xl border border-border bg-muted/60 p-4">
      <p className="text-sm font-semibold">Install the SaaraKaam app</p>
      <p className="text-xs leading-5 text-muted-foreground">
        SaaraKaam is not on the Play Store yet, so you install it straight from your browser, on phone or laptop. It takes a few seconds, opens like a normal
        app and gives you booking alerts with sound even when the browser is closed.
      </p>
      <InstallAppButton />
    </div>
  );
}

const card = "grid content-start gap-3 rounded-2xl border border-border bg-card p-4";

export function WorkerSettingsSections({ me }: { me: Worker }) {
  const { saveWorker } = useDemoState();
  const { categories } = useCategories();
  const category = categories.find((item) => item.slug === me.trade);
  const pricingSlug = category?.pricingLike ?? me.trade;
  const priceSizes = useMemo(() => workerSizes(pricingSlug, me).slice(0, 4), [pricingSlug, me.skills, me.workLevels]);
  const pro = canShowSocial({ proUntil: me.proUntil ?? "", plan: me.plan ?? "", planLeft: me.planLeft ?? 0 });
  const [instagram, setInstagram] = useState(me.contact.instagram ?? "");
  const [facebook, setFacebook] = useState(me.contact.facebook ?? "");
  const [errors, setErrors] = useState<{ instagram?: string; facebook?: string }>({});
  const [saving, setSaving] = useState(false);
  const [priceValues, setPriceValues] = useState<Record<string, string>>({});
  const [priceError, setPriceError] = useState("");
  useEffect(() => {
    setPriceValues(Object.fromEntries(priceSizes.map((size) => {
      const key = jobPriceKey(size);
      const value = me.jobPrices?.[key];
      return [key, value !== undefined && Number.isSafeInteger(value) && value > 0 ? String(value) : ""];
    })));
    setPriceError("");
  }, [me.trade, me.jobPrices, pricingSlug, priceSizes]);
  useEffect(() => {
    setInstagram(me.contact.instagram ?? "");
    setFacebook(me.contact.facebook ?? "");
  }, [me.contact.instagram, me.contact.facebook]);

  const save = async (next: Worker, success: string) => {
    setSaving(true);
    try {
      await saveWorker(next);
      toast.success(success);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save. Check your internet and try again.";
      const status = error && typeof error === "object" && "status" in error && typeof error.status === "number"
        ? ` (HTTP ${error.status})`
        : "";
      toast.error(`${message}${status}`);
    } finally {
      setSaving(false);
    }
  };

  const notify = { ...DEFAULT_NOTIFY, ...me.notify, telegram: false };
  const alerts = [
    ["push", "Phone alert", "Free · needs the app installed"],
    ["whatsapp", "WhatsApp message", "Free"],
    ["sms", "SMS", "Backup if you do not answer"],
  ] as const;

  const savePrices = () => {
    if (!serverMode()) {
      const message = "Starting prices need a live server connection. Please log in again and retry.";
      setPriceError(message);
      toast.error(message);
      return;
    }
    const next: Record<string, number> = {};
    for (const size of priceSizes) {
      const key = jobPriceKey(size);
      const raw = (priceValues[key] ?? "").trim();
      if (!raw) continue;
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < 1 || Number(raw) > 100_000) {
        setPriceError("Enter a whole amount between ₹1 and ₹1,00,000, or leave it empty.");
        return;
      }
      next[key] = Number(raw);
    }
    setPriceError("");
    void save({ ...me, jobPrices: next }, "Starting prices saved");
  };

  const saveSocial = () => {
    const nextErrors: { instagram?: string; facebook?: string } = {};
    if (instagram.trim() && !parseInstagram(instagram)) nextErrors.instagram = "Use your Instagram username or profile link.";
    if (facebook.trim() && !parseFacebook(facebook)) nextErrors.facebook = "Use your Facebook page name or link.";
    setErrors(nextErrors);
    if (nextErrors.instagram || nextErrors.facebook) return;
    void save({ ...me, contact: { ...me.contact, instagram: instagram.trim(), facebook: facebook.trim() } }, "Social links saved");
  };

  return (
    <div className="mt-6 grid gap-4">
      {NIGHT_TRADES.includes(me.trade) && (
        <section className={card}>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>
              <strong>Night emergency jobs (10 PM – 1 AM)</strong>
              <small className="block text-muted-foreground">
                {me.verified
                  ? `Also needed: working time that includes that hour, ${NIGHT_MIN_JOBS}+ jobs, ${NIGHT_MIN_RATING}+ rating and no missed bookings.`
                  : "Verify your ID first to turn this on."}
              </small>
            </span>
            <Switch
              checked={Boolean(me.acceptsNight)}
              disabled={saving || (!me.verified && !me.acceptsNight)}
              onCheckedChange={(v) => void save({ ...me, acceptsNight: v }, v ? "Night jobs on" : "Night jobs off")}
              aria-label="Night emergency jobs"
            />
          </label>
        </section>
      )}
      <h2 className="text-lg font-semibold">Contact, social links & alerts</h2>

      <section className={card}>
        <h3 className="font-semibold">Contact preferences</h3>
        <p className="text-sm font-medium">How customers can reach you after they pay (the in-app chat is always on)</p>
        {(
          [
            ["allowCall", "Phone call", "Customers can call after a booking."],
            ["allowWhatsapp", "WhatsApp", "Customers can message you after a booking."],
          ] as const
        ).map(([key, label, description]) => (
          <label key={key} className="flex items-center justify-between gap-3 border-t border-border pt-3 text-sm">
            <span className="grid">
              <strong>{label}</strong>
              <small className="text-muted-foreground">{description}</small>
            </span>
            <Switch
              checked={me.contact[key]}
              disabled={saving}
              onCheckedChange={(value) => void save({ ...me, contact: { ...me.contact, [key]: value } }, "Contact preference saved")}
              aria-label={label}
            />
          </label>
        ))}
        <p className="text-xs text-muted-foreground">Your number stays hidden until you accept a booking.</p>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Social profile links</h3>
          {pro ? (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Pro</span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
              <Lock size={12} /> Pro only
            </span>
          )}
        </div>
        <label className="grid gap-1 text-sm font-medium">
          Instagram <span className="text-xs font-normal text-muted-foreground">username or link</span>
          <Input
            value={pro ? instagram : ""}
            maxLength={80}
            placeholder="@yourname"
            disabled={!pro}
            aria-invalid={Boolean(errors.instagram)}
            onChange={(e) => setInstagram(e.target.value)}
          />
          {errors.instagram && <span className="text-xs text-destructive">{errors.instagram}</span>}
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Facebook <span className="text-xs font-normal text-muted-foreground">page name or link</span>
          <Input
            value={pro ? facebook : ""}
            maxLength={80}
            placeholder="facebook.com/yourpage"
            disabled={!pro}
            aria-invalid={Boolean(errors.facebook)}
            onChange={(e) => setFacebook(e.target.value)}
          />
          {errors.facebook && <span className="text-xs text-destructive">{errors.facebook}</span>}
        </label>
        <p className="text-xs text-muted-foreground">
          {pro
            ? "Customers can open these before booking to see your work."
            : "Get Pro or Premium to show your Instagram and Facebook on your profile."}
        </p>
        {pro && (
          <Button type="button" className="w-full sm:w-fit" disabled={saving} onClick={saveSocial}>
            Save social links
          </Button>
        )}
      </section>

      <section className={card}>
        <h3 className="font-semibold">Starting prices (optional)</h3>
        <p className="text-xs text-muted-foreground">These cards come from the work types you selected. Add a starting price only where you want to quote one; an empty field hides that price.</p>
        <p className="rounded-md bg-sky-50 px-2.5 py-2 text-xs text-sky-900">
          To add or remove work, change your work types in{" "}
          <Link to="/worker/setup" className="font-semibold underline">your worker profile</Link>.
        </p>
        {priceSizes.map((size) => {
          const key = jobPriceKey(size);
          const level = sizesOf(pricingSlug).findIndex((item) => item.label === size.label);
          return (
            <label key={key} className="grid gap-1 text-sm font-medium">
              <span className="flex flex-wrap items-center gap-2">
                {size.label}
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${LEVEL_COLOURS[level]}`}>{WORK_LEVELS[level]}</span>
              </span>
              {/* The selected work on this card (the usual examples for a profile with none selected yet). */}
              <span className="text-xs font-normal text-muted-foreground">{size.hint}</span>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">₹</span>
                <Input type="number" inputMode="numeric" min={1} max={100000} step={1} value={priceValues[key] ?? ""} placeholder="Optional" disabled={saving} className="pl-7" onChange={(event) => setPriceValues((current) => ({ ...current, [key]: event.target.value }))} aria-label={`${size.label} starting price in rupees`} />
              </div>
            </label>
          );
        })}
        {priceError && <p className="text-xs text-destructive" role="alert">{priceError}</p>}
        <Button type="button" className="w-full sm:w-fit" disabled={saving} onClick={savePrices}>Save prices</Button>
      </section>

      <section className={card}>
        <h3 className="font-semibold">Booking notifications</h3>
        <p className="text-sm font-medium">How should we tell you about a new booking?</p>
        <p className="text-xs text-muted-foreground">Pick all that suit you. The app does not need to be open.</p>
        {alerts.map(([key, label, tag]) => (
          <label key={key} className="flex items-center justify-between gap-3 rounded-lg border border-border p-2.5 text-sm">
            <span>
              {label} <small className="text-muted-foreground">· {tag}</small>
            </span>
            <Switch
              checked={notify[key]}
              disabled={saving}
              onCheckedChange={(value) => void save({ ...me, notify: { ...notify, [key]: value } }, "Notification setting saved")}
              aria-label={label}
            />
          </label>
        ))}
        <p className="text-xs text-muted-foreground">Phone alerts need SaaraKaam installed on your phone. The install button is just below.</p>
      </section>
      <InstallAppCard />
    </div>
  );
}
