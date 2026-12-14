import { MapPin } from "lucide-react";
import { useServiceCities } from "@/lib/use-service-cities";

/** Pick one of the live cities. Like the city strip on Blinkit or Zepto: tap a city and the map follows. */
export function CityChips({
  value,
  onChange,
  label = "City",
  invalid = false,
}: {
  value: string;
  onChange: (cityName: string) => void;
  label?: string;
  invalid?: boolean;
}) {
  const { live } = useServiceCities();
  return (
    <div className="grid gap-1.5" data-worker-field="city">
      <span className="text-sm font-medium">
        {label} <span className="text-destructive">*</span>
      </span>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label} aria-invalid={invalid}>
        {live.map((c) => {
          const active = c.name.toLowerCase() === value.trim().toLowerCase();
          return (
            <button
              key={c.slug}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(c.name)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
            >
              <MapPin size={13} /> {c.name}
            </button>
          );
        })}
      </div>
      <span className="text-xs text-muted-foreground">
        SaaraKaam works city by city. More cities are being added.
      </span>
    </div>
  );
}
