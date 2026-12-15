import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, LocateFixed, MapPin, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { locate } from "@/lib/place";
import { loadGoogleMaps, mapsConfigured } from "@/lib/google-maps";
import { clearGpsBrowseLocation, readSavedBrowseLocation, useBrowseLocation, writeBrowseLocation, type BrowseLocation } from "@/lib/browse-location";
import { cityForPoint, nearestLiveCity } from "@/lib/service-cities";

type Suggestion = { id: string; primary: string; secondary: string; prediction: google.maps.places.PlacePrediction };

export function HeaderLocationPicker({ autoPrompt = true }: { autoPrompt?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [permissionPrompt, setPermissionPrompt] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = useBrowseLocation();
  const autoStarted = useRef(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const sequence = useRef(0);

  useEffect(() => {
    const openPicker = () => {
      setQuery("");
      setNotice("");
      setOpen(true);
    };
    window.addEventListener("saarakaam:open-location-picker", openPicker);
    return () => window.removeEventListener("saarakaam:open-location-picker", openPicker);
  }, []);

  useEffect(() => {
    if (!autoPrompt || autoStarted.current || window.location.pathname !== "/") return;
    autoStarted.current = true;
    const savedLocation = readSavedBrowseLocation();
    if (savedLocation?.source === "manual") return;
    const showPermissionPrompt = () => {
      if (window.location.pathname !== "/") return;
      clearGpsBrowseLocation();
      try {
        if (window.sessionStorage.getItem("saarakaam:permission-prompt-shown") === "1") return;
        window.sessionStorage.setItem("saarakaam:permission-prompt-shown", "1");
      } catch { /* keep the prompt available when storage is blocked */ }
      setPermissionPrompt(true);
    };
    if (!navigator.permissions?.query) { showPermissionPrompt(); return; }
    void navigator.permissions.query({ name: "geolocation" }).then((permission) => {
      if (readSavedBrowseLocation()?.source === "manual" || window.location.pathname !== "/") return;
      if (permission.state === "granted") void detectLocation(true);
      else showPermissionPrompt();
    }).catch(showPermissionPrompt);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrompt]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const viewport = window.visualViewport;
    const syncViewport = () => {
      if (!viewport) return;
      document.documentElement.style.setProperty("--area-picker-viewport-height", `${viewport.height}px`);
      document.documentElement.style.setProperty("--area-picker-viewport-bottom", `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
    };
    syncViewport();
    viewport?.addEventListener("resize", syncViewport);
    viewport?.addEventListener("scroll", syncViewport);
    return () => {
      document.body.style.overflow = previousOverflow;
      viewport?.removeEventListener("resize", syncViewport);
      viewport?.removeEventListener("scroll", syncViewport);
      document.documentElement.style.removeProperty("--area-picker-viewport-height");
      document.documentElement.style.removeProperty("--area-picker-viewport-bottom");
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const value = query.trim(), request = ++sequence.current;
    if (value.length < 3) {
      setSuggestions([]);
      setNotice((current) => current.startsWith("Location band hai.")
        ? current
        : value ? "Type at least 3 characters to search." : "");
      return;
    }
    const timer = window.setTimeout(async () => {
      if (!mapsConfigured) { setNotice("Area search is temporarily unavailable. Please try again."); return; }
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
        setNotice(items.length ? "" : "No areas found. Try a different search.");
      } catch {
        if (request === sequence.current) {
          setSuggestions([]);
          setNotice("Area search is temporarily unavailable. Please try again.");
        }
      } finally {
        if (request === sequence.current) setBusy(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, open]);

  const save = (value: BrowseLocation, quiet = false, source: "manual" | "gps" = "manual") => {
    const savedValue = { ...value, source };
    if (!writeBrowseLocation(savedValue)) { toast.error("Could not save this browse location."); return; }
    setPermissionPrompt(false);
    setQuery("");
    setSuggestions([]);
    setOpen(false);
    if (!quiet) toast.success(`Showing workers near ${value.area ? value.area + ", " : ""}${value.city}`);
  };

  const choose = async (item: Suggestion) => {
    setBusy(true);
    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({ fields: ["location", "addressComponents"] });
      const point = place.location;
      if (!point) throw new Error("Missing area details");
      const coords = { lat: point.lat(), lng: point.lng() };
      const match = cityForPoint(coords) ?? nearestLiveCity(coords);
      if (!match) throw new Error("No serviceable city is available yet.");
      const area = item.primary.toLowerCase() !== match.city.name.toLowerCase() ? item.primary : "";
      save({ city: match.city.name, area, state: match.city.state, lat: coords.lat, lng: coords.lng });
      token.current = null;
    } catch {
      toast.error("Could not load this place. Please choose another suggestion.");
    } finally { setBusy(false); }
  };

  const openChangeLocation = (message = "") => {
    setPermissionPrompt(false);
    setNotice(message);
    setOpen(true);
  };

  const applyGpsPoint = async (point: { lat: number; lng: number }, automatic = false) => {
    try {
      let area = "";
      try {
        const maps = await loadGoogleMaps();
        const result = await new maps.Geocoder().geocode({ location: point, region: "IN" });
        const parts = result.results[0]?.address_components ?? [];
        const find = (...types: string[]) => parts.find((part) => types.some((type) => part.types.includes(type)))?.long_name ?? "";
        area = find("sublocality_level_1", "sublocality", "neighborhood");
      } catch { /* GPS coordinates still map to the nearest live city */ }
      const latestSaved = readSavedBrowseLocation();
      if (automatic && latestSaved?.source === "manual") return;
      const match = cityForPoint(point) ?? nearestLiveCity(point);
      if (!match) throw new Error("No serviceable city is available yet.");
      save({ city: match.city.name, area, state: match.city.state, lat: point.lat, lng: point.lng }, automatic, "gps");
    } catch (error) {
      const raw = error instanceof Error ? error.message : "";
      const guidance = "Location band hai. Address bar ke pin icon se Allow karo, ya neeche area search karo.";
      setNotice(/blocked|denied|permission/i.test(raw) ? guidance : raw || "Location unavailable. Search for your area instead.");
      if (automatic) openChangeLocation(/blocked|denied|permission/i.test(raw) ? guidance : raw || guidance);
    } finally {
      setBusy(false);
    }
  };

  // This handler calls getCurrentPosition directly from the user's click so Chrome can show
  // its native permission prompt within the user-activation window.
  const requestLocationPermission = () => {
    setBusy(true);
    setNotice("");
    if (!navigator.geolocation) {
      setBusy(false);
      openChangeLocation("Location band hai. Address bar ke pin icon se Allow karo, ya neeche area search karo.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => { void applyGpsPoint({ lat: position.coords.latitude, lng: position.coords.longitude }); },
      () => {
        setBusy(false);
        openChangeLocation("Location band hai. Address bar ke pin icon se Allow karo, ya neeche area search karo.");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const detectLocation = async (automatic = false) => {
    setBusy(true);
    setNotice("");
    try {
      const point = await locate();
      if (automatic && readSavedBrowseLocation()?.source === "manual") { setBusy(false); return; }
      await applyGpsPoint(point, automatic);
    } catch (error) {
      setBusy(false);
      const raw = error instanceof Error ? error.message : "";
      const guidance = "Location band hai. Address bar ke pin icon se Allow karo, ya neeche area search karo.";
      setNotice(/blocked|denied|permission/i.test(raw) ? guidance : raw || "Location unavailable. Search for your area instead.");
      if (automatic) openChangeLocation(/blocked|denied|permission/i.test(raw) ? guidance : raw || guidance);
    }
  };

  const sameAreaAndCity = Boolean(current?.area && current.area.trim().toLocaleLowerCase() === current.city.trim().toLocaleLowerCase());
  const label = current?.area && !sameAreaAndCity
    ? `${current.area.trim()}, ${current.city.trim()}`
    : current?.city?.trim() || "Choose location";

  return <>
    {permissionPrompt && typeof document !== "undefined" && createPortal(
      <div className="location-permission-root">
        <section className="location-permission-dialog" role="dialog" aria-modal="true" aria-labelledby="location-permission-title">
          <h2 id="location-permission-title">Apni location allow karein</h2>
          <Button type="button" disabled={busy} onClick={requestLocationPermission}>{busy ? "Finding location…" : "Allow location"}</Button>
          <Button type="button" variant="ghost" onClick={() => openChangeLocation()}>Baad me / search se chuno</Button>
        </section>
      </div>,
      document.body,
    )}
    <Popover open={open} onOpenChange={(next) => {
    setOpen(next);
    if (next) {
      setQuery("");
      setNotice("");
    } else {
      sequence.current += 1;
      setSuggestions([]);
    }
  }}>
    <PopoverTrigger asChild>
      <button ref={triggerRef} type="button" className="location-chip flex items-center gap-2 md:border-l md:border-border md:pl-5" aria-label={`Change locality. Currently ${label}`} aria-expanded={open}>
        <span className="location-dot" />
        <span className="location-text"><strong title={label}>{label}</strong><small>Find workers</small></span>
        <ChevronDown size={14} />
      </button>
    </PopoverTrigger>
    {open && typeof document !== "undefined" && createPortal(
      <button
        type="button"
        aria-label="Close location picker"
        className="area-picker-overlay"
        onClick={() => setOpen(false)}
      />,
      document.body,
    )}
    {open && typeof document !== "undefined" && createPortal(
      <div className="area-picker-mobile-root">
        <button type="button" aria-label="Close location picker" className="area-picker-mobile-overlay" onClick={() => setOpen(false)} />
        <section className="area-picker-mobile-sheet" role="dialog" aria-modal="true" aria-labelledby="area-picker-mobile-title">
          <div className="area-picker-top">
            <div className="area-picker-heading"><strong id="area-picker-mobile-title">Change location</strong></div>
            <Button type="button" variant="ghost" size="icon" className="area-picker-close" aria-label="Close location picker" onClick={() => setOpen(false)}><X size={18} /></Button>
          </div>
          <Button type="button" variant="outline" className="area-picker-mobile-detect" disabled={busy} onClick={() => void detectLocation(false)}>
            <LocateFixed size={16} /> {busy ? "Finding location…" : "Detect my location"}
          </Button>
          <span className="area-picker-or">OR</span>
          <div className="area-picker-search"><Search size={17} /><Input id="header-area-search-mobile" value={query} maxLength={100} autoComplete="off" placeholder="Search area, city or PIN code" onChange={(event) => setQuery(event.target.value)} /></div>
          <div className="area-picker-results area-picker-mobile-results" role="listbox" aria-label="Area suggestions" aria-busy={busy}>
            {suggestions.map((item) => <button type="button" role="option" aria-selected="false" key={item.id} disabled={busy} onClick={() => void choose(item)}>
              <MapPin size={18} aria-hidden="true" />
              <span><strong>{item.primary}</strong><small>{item.secondary}</small></span>
            </button>)}
            {busy && <p className="area-picker-message">Finding places…</p>}
            {!busy && notice && <p className="area-picker-message" role="status">{notice}</p>}
          </div>
        </section>
      </div>,
      document.body,
    )}
    <PopoverContent
      align="start"
      sideOffset={8}
      className="locality-popover area-location-popover"
      onOpenAutoFocus={(event) => event.preventDefault()}
      onInteractOutside={(event) => {
        if (event.target instanceof Element && event.target.closest(".area-picker-mobile-root")) event.preventDefault();
      }}
      onFocusOutside={(event) => {
        if (event.target instanceof Element && event.target.closest(".area-picker-mobile-root")) event.preventDefault();
      }}
    >
      <div className="area-picker-top">
        <div className="area-picker-heading"><strong>Change location</strong></div>
        <Button type="button" variant="ghost" size="icon" className="area-picker-close" aria-label="Close location picker" onClick={() => setOpen(false)}><X size={18} /></Button>
      </div>
      <div className="area-picker-actions">
        <Button type="button" variant="outline" className="area-picker-detect" disabled={busy} onClick={() => void detectLocation(false)}>
          <LocateFixed size={16} /> {busy ? "Finding location…" : "Detect my location"}
        </Button>
        <span className="area-picker-or">OR</span>
        <div className="area-picker-search"><Search size={17} /><Input id="header-area-search" value={query} maxLength={100} autoComplete="off" placeholder="Search area, city or PIN code" onChange={(event) => setQuery(event.target.value)} /></div>
      </div>
      <div className="area-picker-results" role="listbox" aria-label="Area suggestions" aria-busy={busy}>
        {suggestions.map((item) => <button type="button" role="option" aria-selected="false" key={item.id} disabled={busy} onClick={() => void choose(item)}>
          <MapPin size={18} aria-hidden="true" />
          <span><strong>{item.primary}</strong><small>{item.secondary}</small></span>
        </button>)}
        {busy && <p className="area-picker-message">Finding places…</p>}
        {!busy && notice && <p className="area-picker-message" role="status">{notice}</p>}
      </div>
    </PopoverContent>
  </Popover>
  </>;
}
