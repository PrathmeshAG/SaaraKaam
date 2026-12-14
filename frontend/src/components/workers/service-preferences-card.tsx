import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

export type ServicePreferences = {
  acceptsUrgent: boolean;
  accepting: boolean;
  availableToday: boolean;
};

type Props = {
  values: ServicePreferences;
  onChange: (values: ServicePreferences) => void;
  variant?: "setup" | "settings";
  saving?: boolean;
  onSave?: () => void;
};

/** One source of truth for worker availability and urgent-job preferences. */
export function ServicePreferencesCard({
  values,
  onChange,
  variant = "settings",
  saving = false,
  onSave,
}: Props) {
  const update = (key: keyof ServicePreferences, value: boolean) =>
    onChange({ ...values, [key]: value });

  const content = (
    <>
      <label className={variant === "setup" ? "worker-setup-toggle-row" : "flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm"}>
        <span>
          <strong className="block">Take “Abhi chahiye” (urgent) jobs</strong>
          <small className="text-muted-foreground">Only while you are on duty.</small>
        </span>
        <Switch
          checked={values.acceptsUrgent}
          disabled={saving}
          onCheckedChange={(value) => update("acceptsUrgent", value)}
          aria-label="Take urgent jobs"
        />
      </label>
      <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
        <span>
          <strong className="block">Taking bookings</strong>
          <small className="text-muted-foreground">
            Turn off when you are on leave. You will not be listed.
          </small>
        </span>
        <Switch
          checked={values.accepting}
          disabled={saving}
          onCheckedChange={(value) => update("accepting", value)}
          aria-label="Taking bookings"
        />
      </label>
      <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
        <span>
          <strong className="block">Free today</strong>
          <small className="text-muted-foreground">
            Shows a green “Free today” tag and ranks you higher.
          </small>
        </span>
        <Switch
          checked={values.availableToday}
          disabled={saving}
          onCheckedChange={(value) => update("availableToday", value)}
          aria-label="Free today"
        />
      </label>
    </>
  );

  if (variant === "setup") {
    return (
      <section className="worker-setup-section">
        <h3>Service preferences</h3>
        <div className="worker-setup-section-body">{content}</div>
      </section>
    );
  }

  return (
    <section className="grid content-start gap-3 rounded-2xl border border-border bg-card p-4">
      <h3 className="font-semibold">Service preferences</h3>
      {content}
      {onSave && (
        <Button type="button" className="w-full sm:w-fit" disabled={saving} onClick={onSave}>
          Save service preferences
        </Button>
      )}
    </section>
  );
}
