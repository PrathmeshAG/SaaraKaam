import { ANY_HOURS, LAST_WORK_HOUR, WORK_HOURS, formatHours, splitHours } from "@/lib/workers";

export function WorkingHoursPicker({ value, onChange, className = "" }: { value: string; onChange: (next: string) => void; className?: string }) {
  const any = value === ANY_HOURS;
  const range = splitHours(value) ?? { from: 9, to: 18 };
  const setFrom = (from: number) =>
    onChange(formatHours(from, range.to > from ? range.to : Math.min(LAST_WORK_HOUR, from + 1)));
  return (
    <div className={`grid gap-2 ${className}`}>
      <span className="text-sm font-medium">Hours <span className="text-destructive">*</span></span>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          From
          <select className="full-select" aria-label="Working hours from" disabled={any} value={range.from} onChange={(e) => setFrom(Number(e.target.value))}>
            {WORK_HOURS.filter((h) => h.value < 24).map((h) => (<option key={h.value} value={h.value}>{h.label}</option>))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          To
          <select className="full-select" aria-label="Working hours to" disabled={any} value={range.to} onChange={(e) => onChange(formatHours(range.from, Number(e.target.value)))}>
            {WORK_HOURS.filter((h) => h.value > range.from).map((h) => (<option key={h.value} value={h.value}>{h.label}</option>))}
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" checked={any} onChange={(e) => onChange(e.target.checked ? ANY_HOURS : formatHours(range.from, range.to))} />
        Any time of day (customers call first)
      </label>
      <p className="text-xs text-muted-foreground">Night urgent jobs (10 PM – 1 AM) are only for electricians and plumbers. Your working time must include that hour. You also need a verified ID, 10+ jobs, 4+ rating, no missed bookings, and the night switch on.</p>
    </div>
  );
}
