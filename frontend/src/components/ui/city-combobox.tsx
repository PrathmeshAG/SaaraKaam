import { useMemo, useState } from "react";
import { Check, ChevronDown, MapPin } from "lucide-react";
import { CITY_NAMES, normalizeCityName } from "@/lib/geo";

type CityComboboxProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
  id?: string;
};

export function CityCombobox({
  value,
  onChange,
  placeholder = "Search city or enter town",
  required,
  className = "full-select",
  id,
}: CityComboboxProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const options = useMemo(() => {
    const query = normalizeCityName(value).toLocaleLowerCase();
    if (!query) return CITY_NAMES.slice(0, 12);
    return CITY_NAMES.filter((city) => city.toLocaleLowerCase().includes(query)).slice(0, 12);
  }, [value]);
  const exact = CITY_NAMES.some((city) => city.toLocaleLowerCase() === normalizeCityName(value).toLocaleLowerCase());
  const choose = (city: string) => {
    onChange(city);
    setOpen(false);
    setActive(0);
  };

  return (
    <div className="relative w-full">
      <div className="relative">
        <input
          id={id}
          className={className + " pr-9"}
          value={value}
          placeholder={placeholder}
          required={required}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="sk-city-options"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            onChange(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActive((current) => Math.min(current + 1, options.length));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((current) => Math.max(0, current - 1));
            } else if (event.key === "Enter" && open) {
              event.preventDefault();
              if (active < options.length) choose(options[active]);
              else if (normalizeCityName(value)) setOpen(false);
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        />
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      </div>
      {open && (
        <div className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-lg" id="sk-city-options" role="listbox" aria-label="Indian cities">
          {options.map((city, index) => (
            <button
              key={city}
              type="button"
              role="option"
              aria-selected={normalizeCityName(value).toLocaleLowerCase() === city.toLocaleLowerCase()}
              className={`flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm hover:bg-accent ${active === index ? "bg-accent" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(city)}
            >
              <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="flex-1">{city}</span>
              {normalizeCityName(value).toLocaleLowerCase() === city.toLocaleLowerCase() && <Check className="h-4 w-4" />}
            </button>
          ))}
          {!exact && normalizeCityName(value).length >= 2 && (
            <button
              type="button"
              role="option"
              aria-selected={active === options.length}
              className={`w-full rounded-sm px-3 py-2 text-left text-sm text-primary hover:bg-accent ${active === options.length ? "bg-accent" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(normalizeCityName(value))}
            >
              Use “{normalizeCityName(value)}” as entered
            </button>
          )}
          {options.length === 0 && normalizeCityName(value).length < 2 && (
            <p className="px-3 py-2 text-sm text-muted-foreground">Type at least 2 letters to search.</p>
          )}
        </div>
      )}
    </div>
  );
}
