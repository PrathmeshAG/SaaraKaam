import { useEffect, useRef, useState } from "react";
import { ChevronDown, LocateFixed, MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { locate } from "@/lib/place";
import { loadGoogleMaps, mapsConfigured } from "@/lib/google-maps";
import { readBrowseLocation, writeBrowseLocation, type BrowseLocation } from "@/lib/browse-location";

type Suggestion = { id: string; primary: string; secondary: string; prediction: google.maps.places.PlacePrediction };
export function HeaderLocationPicker({ profileCity }: { profileCity: string }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(() => readBrowseLocation(profileCity));
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const sequence = useRef(0);
  useEffect(() => {
    const sync = () => setCurrent(readBrowseLocation(profileCity));
    window.addEventListener("saarakaam:browse-city-change", sync);
    return () => window.removeEventListener("saarakaam:browse-city-change", sync);
  }, [profileCity]);
  useEffect(() => {
    if (!open) return;
    const value = query.trim(), request = ++sequence.current;
    if (value.length < 3) {
      setSuggestions([]);
      setNotice(value ? "Type at least 3 characters to search." : "");
      return;
    }
    const timer = window.setTimeout(async () => {
      if (!mapsConfigured) { setNotice("Place suggestions are unavailable. Use the city selector below."); return; }
      try {
        setBusy(true);
        const maps = await loadGoogleMaps();
        const places = await maps.importLibrary("places") as google.maps.PlacesLibrary;
        token.current ??= new places.AutocompleteSessionToken();
        const response = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: value, sessionToken: token.current, includedRegionCodes: ["in"],
        });
        if (request !== sequence.current) return;
        const items = (response.suggestions ?? []).flatMap((item) => {
          const prediction = item.placePrediction;
          return prediction ? [{ id: prediction.placeId, primary: prediction.structuredFormat?.mainText?.text ?? prediction.text.text, secondary: prediction.structuredFormat?.secondaryText?.text ?? "", prediction }] : [];
        });
        setSuggestions(items.slice(0, 6));
        setNotice(items.length ? "" : "No areas found. Try another spelling or choose a city.");
      } catch {
        if (request === sequence.current) { setSuggestions([]); setNotice("Place suggestions could not load. You can still choose a city below."); }
      } finally { if (request === sequence.current) setBusy(false); }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, open]);
  const save = (value: BrowseLocation) => {
    if (!writeBrowseLocation(value)) { toast.error("Could not save this browse location."); return; }
    setCurrent(value); setQuery(""); setSuggestions([]); setOpen(false);
    toast.success(`Showing workers near ${value.area ? value.area + ", " : ""}${value.city}`);
  };
  const choose = async (item: Suggestion) => {
    setBusy(true);
    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({ fields: ["location", "addressComponents"] });
      const point = place.location, parts = place.addressComponents ?? [];
      const find = (...types: string[]) => parts.find((part) => types.some((type) => part.types.includes(type)))?.longText ?? "";
      const city = find("locality", "administrative_area_level_3", "postal_town") || find("administrative_area_level_2");
      const state = find("administrative_area_level_1");
      if (!point || !city) throw new Error("Missing area details");
      const area = item.primary.toLowerCase() !== city.toLowerCase() ? item.primary : "";
      save({ city, area, state, lat: point.lat(), lng: point.lng() });
      token.current = null;
    } catch { toast.error("Could not load this place. Please choose another suggestion."); }
    finally { setBusy(false); }
  };
  const useGps = async () => {
    setBusy(true); setNotice("");
    try {
      const point = await locate(), maps = await loadGoogleMaps();
      const result = await new maps.Geocoder().geocode({ location: point, region: "IN" });
      const parts = result.results[0]?.address_components ?? [];
      const find = (...types: string[]) => parts.find((part) => types.some((type) => part.types.includes(type)))?.long_name ?? "";
      const city = find("locality", "administrative_area_level_3") || find("administrative_area_level_2");
      if (!city) throw new Error("Could not identify your area. Search for it instead.");
      save({ city, area: find("sublocality_level_1", "neighborhood"), state: find("administrative_area_level_1"), lat: point.lat, lng: point.lng });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Location unavailable. Search for your area instead."); }
    finally { setBusy(false); }
  };
  const chooseCity = (value: string) => {
    const city = value.trim().replace(/\s+/g, " ");
    if (city.length >= 2) save({ city, area: "", state: "", lat: null, lng: null });
  };
  const label = current?.area ? `${current.area}, ${current.city}` : current?.city || profileCity || "Choose location";
  return <Popover open={open} onOpenChange={(next) => {
    setOpen(next);
    if (next) { setCurrent(readBrowseLocation(profileCity)); setQuery(""); setNotice(""); }
    else { sequence.current += 1; setSuggestions([]); }
  }}>
    <PopoverTrigger asChild><button type="button" className="location-chip flex items-center gap-2 md:border-l md:border-border md:pl-5" aria-label={`Change locality. Currently ${label}`}>
      <span className="location-dot" /><span className="location-text"><strong>{label}</strong><small>Find workers nearby</small></span><ChevronDown size={14} />
    </button></PopoverTrigger>
    <PopoverContent align="start" className="locality-popover area-location-popover">
      <div className="area-picker-heading"><strong>Choose your area</strong><span>Find available workmen near your location</span></div>
      <Button type="button" variant="outline" className="w-full justify-start" disabled={busy} onClick={useGps}><LocateFixed size={16} /> {busy ? "Finding location…" : "Detect my location"}</Button>
      <label className="area-picker-label" htmlFor="header-area-search">Search area, city or PIN code</label>
      <div className="area-picker-search"><Search size={16} /><Input id="header-area-search" value={query} maxLength={100} autoComplete="off" placeholder="Try Dighori, Nagpur" onChange={(event) => setQuery(event.target.value)} /></div>
      <div className="area-picker-results" role="listbox" aria-label="Area suggestions">
        {suggestions.map((item) => <button type="button" role="option" aria-selected="false" key={item.id} disabled={busy} onClick={() => void choose(item)}><MapPin size={17} /><span><strong>{item.primary}</strong><small>{item.secondary}</small></span></button>)}
        {busy && <p className="area-picker-message">Finding places…</p>}
        {!busy && notice && <p className="area-picker-message" role="status">{notice}</p>}
      </div>
      <div className="area-picker-city-fallback"><span>Or keep using the city selector</span>
        <Input aria-label="Browse city" maxLength={80} placeholder="Enter city name" defaultValue={current?.city || profileCity} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); chooseCity(event.currentTarget.value); } }} />
        <Button type="button" variant="secondary" onClick={(event) => { const input = event.currentTarget.parentElement?.querySelector("input"); if (input) chooseCity(input.value); }}>Use city</Button>
      </div>
    </PopoverContent>
  </Popover>;
}
