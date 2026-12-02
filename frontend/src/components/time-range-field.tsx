import { Input } from "@/components/ui/input";

const pad = (n: number) => String(n).padStart(2, "0");

/** "11 AM – 5 PM" or "10:30 AM – 6 PM" → ["11:00", "17:00"] (24-hour, as a time picker wants). Null when it is not a range. */
export function parseRange(text: string): [string, string] | null {
  const m = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*[–-]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(text);
  if (!m) return null;
  const to24 = (h: string, min: string | undefined, ap: string) =>
    `${pad((Number(h) % 12) + (ap.toUpperCase() === "PM" ? 12 : 0))}:${min ?? "00"}`;
  return [to24(m[1] ?? "0", m[2], m[3] ?? "AM"), to24(m[4] ?? "0", m[5], m[6] ?? "PM")];
}
/** "17:00" → "5 PM", "17:30" → "5:30 PM". */
export function formatTime(value: string): string {
  const [h = 0, m = 0] = value.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${pad(m)}` : ""} ${h >= 12 ? "PM" : "AM"}`;
}
export const joinRange = (from: string, to: string) => `${formatTime(from)} – ${formatTime(to)}`;
/** Why a range cannot be used, or "". An overnight range (10 PM – 6 AM) is only fine where `overnight` is set. */
export function rangeProblem(text: string, overnight: boolean): string {
  const r = parseRange(text);
  if (!r) return "Pick a start and an end time.";
  if (r[0] === r[1]) return "The end time must be different from the start time.";
  if (!overnight && r[1] < r[0]) return "The end time must be after the start time.";
  return "";
}

/** Two time pickers (from / to) that write a range like "11 AM – 5 PM". */
export function TimeRangeField({
  label,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  error?: string | undefined;
  hint?: string;
}) {
  const [from = "", to = ""] = parseRange(value) ?? [];
  return (
    <fieldset className="grid gap-1 text-sm font-medium">
      <legend className="mb-1">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs font-normal text-muted-foreground">
          From
          <Input
            type="time"
            step={300}
            value={from}
            aria-invalid={Boolean(error)}
            onChange={(e) => e.target.value && onChange(joinRange(e.target.value, to || e.target.value))}
          />
        </label>
        <label className="grid gap-1 text-xs font-normal text-muted-foreground">
          To
          <Input
            type="time"
            step={300}
            value={to}
            aria-invalid={Boolean(error)}
            onChange={(e) => e.target.value && onChange(joinRange(from || e.target.value, e.target.value))}
          />
        </label>
      </div>
      {value && parseRange(value) && <span className="text-xs font-normal text-muted-foreground">Shown to people as: {value}</span>}
      {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
      {error && (
        <em className="form-error" role="alert">
          {error}
        </em>
      )}
    </fieldset>
  );
}
