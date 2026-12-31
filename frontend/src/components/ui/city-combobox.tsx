import { useMemo, useState } from "react";
import { Check, ChevronDown, MapPin } from "lucide-react";
import { CITIES, normalizeCityName } from "@/lib/geo";

const SUPPORTED_CITY_NAMES = CITIES.map((city) => city.name);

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
  placeholder = "Search supported cities",
  required,
  className = "full-select",
  id,
}: CityComboboxProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const options = useMemo(() => {
    const query = normalizeCityName(value).toLocaleLowerCase();
    if (!query) return SUPPORTED_CITY_NAMES;
    return SUPPORTED_CITY_NAMES.filter((city) => city.toLocaleLowerCase().includes(query));
  }, [value]);
  const exact = SUPPORTED_CITY_NAMES.some((city) => city.toLocaleLowerCase() === normalizeCityName(value).toLocaleLowerCase());
  const requestCityUrl = import.meta.env.VITE_WORKER_CITY_REQUEST_URL?.trim() ?? "";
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
              setActive((current) => Math.min(current + 1, Math.max(0, options.length - 1)));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((current) => Math.max(0, current - 1));
            } else if (event.key === "Enter" && open) {
              event.preventDefault();
              if (active < options.length) choose(options[active]!);
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        />
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      </div>
      {open && (
        <div className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-lg" id="sk-city-options" role="listbox" aria-label="Supported cities">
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
            <div className="grid gap-2 px-3 py-2 text-sm" role="status">
              <p className="text-muted-foreground">Aapka shehar abhi live nahi hai</p>
              {requestCityUrl && (
                <a
                  href={requestCityUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-fit font-medium text-primary underline underline-offset-4"
                  onMouseDown={(event) => event.preventDefault()}
                >
                  Meri city add karo
                </a>
              )}
            </div>
          )}
          {options.length === 0 && normalizeCityName(value).length < 2 && (
            <p className="px-3 py-2 text-sm text-muted-foreground">Type at least 2 letters to search.</p>
          )}
        </div>
      )}
    </div>
  );
}
