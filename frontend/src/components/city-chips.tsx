import { useServiceCities } from "@/lib/use-service-cities";

/** Pick one of the live cities from a dropdown. The map follows the city you pick. */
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
  const current = live.find((c) => c.name.toLowerCase() === value.trim().toLowerCase());
  return (
    <label className="grid gap-1 text-sm font-medium" data-worker-field="city">
      <span>
        {label} <span className="text-destructive">*</span>
      </span>
      <select
        className="full-select"
        value={current?.name ?? ""}
        aria-invalid={invalid}
        onChange={(event) => {
          if (event.target.value) onChange(event.target.value);
        }}
      >
        <option value="" disabled>
          Select city
        </option>
        {live.map((c) => (
          <option key={c.slug} value={c.name}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
