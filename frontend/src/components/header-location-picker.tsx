import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LocateFixed, MapPin, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { locate } from "@/lib/place";
import { loadGoogleMaps, mapsConfigured } from "@/lib/google-maps";
import { clearGpsBrowseLocation, readSavedBrowseLocation, useBrowseLocation, writeBrowseLocation, type BrowseLocation } from "@/lib/browse-location";
import { nearestLiveCity, resolveServiceCityForPlace } from "@/lib/service-cities";

type Suggestion = { id: string; primary: string; secondary: string; prediction: google.maps.places.PlacePrediction };
const LOCATION_GUIDANCE = "Location band hai. Address bar ke pin icon se Allow karo, ya neeche area search karo.";

export function HeaderLocationPicker({ autoPrompt = true }: { autoPrompt?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [permissionPrompt, setPermissionPrompt] = useState(false);
  const current = useBrowseLocation();
  const autoStarted = useRef(false);
  const startupPending = useRef(false);
  const pendingPickerOpen = useRef(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const sequence = useRef(0);
  const chipRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLElementTagNameMap["section"]>(null);
  const [dialogPosition, setDialogPosition] = useState({ top: 72, left: 24, maxHeight: 620 });

  const ensureChipVisible = () => {
    const chip = chipRef.current;
    if (!chip) return;
    const rect = chip.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) window.scrollTo({ top: 0, behavior: "auto" });
  };

  const finishLocationStep = () => {
    startupPending.current = false;
    try {
      sessionStorage.setItem("sk-location-flow-complete", "1");
      sessionStorage.removeItem("sk-location-flow-attempted");
    } catch { /* Session storage can be unavailable in private browsing. */ }
    if (pendingPickerOpen.current) {
      pendingPickerOpen.current = false;
      ensureChipVisible();
      setOpen(true);
      return;
    }
    window.dispatchEvent(new Event("saarakaam:location-flow-complete"));
  };
  const closePicker = () => {
    pendingPickerOpen.current = false;
    setOpen(false);
    setPermissionPrompt(false);
    finishLocationStep();
  };

  useEffect(() => {
    if (!autoPrompt) return;
    const openPicker = () => {
      if (startupPending.current || !autoStarted.current) {
        pendingPickerOpen.current = true;
        return;
      }
      ensureChipVisible();
      setPermissionPrompt(false);
      setQuery("");
      setNotice("");
      setOpen(true);
    };
    window.addEventListener("saarakaam:open-location-picker", openPicker);
    return () => window.removeEventListener("saarakaam:open-location-picker", openPicker);
  }, [autoPrompt]);

  useEffect(() => {
    if (!autoPrompt) finishLocationStep();
  }, [autoPrompt]);

  useEffect(() => {
    const path = window.location.pathname;
    const nonCustomerRoute = /^\/(?:worker(?:\/|$)|admin(?:\/|$)|business(?:\/|$)|login(?:\/|$)|register(?:\/|$))/.test(path);
    if (!autoPrompt || autoStarted.current || nonCustomerRoute) return;
    autoStarted.current = true;
    startupPending.current = true;
    try {
      if (sessionStorage.getItem("sk-location-flow-complete") === "1") {
        startupPending.current = false;
        window.dispatchEvent(new Event("saarakaam:location-flow-complete"));
        return;
      }
      if (sessionStorage.getItem("sk-location-flow-attempted") === "1") {
        startupPending.current = false;
        ensureChipVisible();
        setNotice(LOCATION_GUIDANCE);
        setOpen(true);
        return;
      }
    } catch { /* Continue without session storage. */ }
    if (readSavedBrowseLocation()?.source === "manual") {
      finishLocationStep();
      return;
    }
    const showChangeDialog = (message = LOCATION_GUIDANCE) => {
      startupPending.current = false;
      pendingPickerOpen.current = false;
      try { sessionStorage.setItem("sk-location-flow-attempted", "1"); } catch { /* no-op */ }
      clearGpsBrowseLocation();
      setPermissionPrompt(false);
      setNotice(message);
      ensureChipVisible();
      setOpen(true);
    };
    const requestNativeLocation = () => {
      if (!navigator.geolocation) {
        showChangeDialog();
        return;
      }
      try { sessionStorage.setItem("sk-location-flow-attempted", "1"); } catch { /* no-op */ }
      setBusy(true);
      let settled = false;
      const fallback = window.setTimeout(() => {
        if (!settled) {
          setBusy(false);
          setPermissionPrompt(true);
        }
      }, Math.max(0, Number((window as Window & { __SAARAKAAM_LOCATION_FALLBACK_MS__?: number }).__SAARAKAAM_LOCATION_FALLBACK_MS__ ?? 12000)));
      navigator.geolocation.getCurrentPosition(
        (position) => {
          settled = true;
          window.clearTimeout(fallback);
          setPermissionPrompt(false);
          void applyGpsPoint({ lat: position.coords.latitude, lng: position.coords.longitude }, true);
        },
        (error) => {
          settled = true;
          window.clearTimeout(fallback);
          setBusy(false);
          const message = error.code === 1 ? LOCATION_GUIDANCE : "Location unavailable. Search for your area instead.";
          showChangeDialog(message);
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    };
    if (!navigator.geolocation) {
      showChangeDialog();
      return;
    }
    if (!navigator.permissions?.query) {
      requestNativeLocation();
      return;
    }
    void navigator.permissions.query({ name: "geolocation" }).then((permission) => {
      if (readSavedBrowseLocation()?.source === "manual") {
        finishLocationStep();
      } else if (permission.state === "granted" || permission.state === "prompt") {
        requestNativeLocation();
      } else {
        showChangeDialog(LOCATION_GUIDANCE);
      }
    }).catch(() => requestNativeLocation());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrompt]);

  useEffect(() => {
    if (!open && !permissionPrompt) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const viewport = window.visualViewport;
    const syncViewport = () => {
      if (!viewport) return;
      document.documentElement.style.setProperty("--area-picker-viewport-height", viewport.height + "px");
      document.documentElement.style.setProperty("--area-picker-viewport-bottom", Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + "px");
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
  }, [open, permissionPrompt]);

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const chip = chipRef.current;
      if (!chip) {
        setDialogPosition({ top: 72, left: 24, maxHeight: Math.max(0, Math.min(620, window.innerHeight - 88)) });
        return;
      }
      let rect = chip.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        window.scrollTo({ top: 0, behavior: "auto" });
        window.requestAnimationFrame(() => {
          rect = chip.getBoundingClientRect();
          const width = Math.min(560, window.innerWidth - 40);
          const left = Math.max(20, Math.min(rect.left, window.innerWidth - width - 20));
          const top = Math.max(16, Math.min(rect.bottom + 8, window.innerHeight - 180));
          setDialogPosition({ top, left, maxHeight: Math.max(0, Math.min(620, window.innerHeight - top - 16)) });
        });
        return;
      }
      const width = Math.min(560, window.innerWidth - 40);
      const left = Math.max(20, Math.min(rect.left, window.innerWidth - width - 20));
      const top = Math.max(16, Math.min(rect.bottom + 8, window.innerHeight - 180));
      setDialogPosition({ top, left, maxHeight: Math.max(0, Math.min(620, window.innerHeight - top - 16)) });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    const observer = typeof ResizeObserver !== "undefined" && chipRef.current ? new ResizeObserver(updatePosition) : null;
    if (chipRef.current) observer?.observe(chipRef.current);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      observer?.disconnect();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = () => [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')];
    focusable()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePicker();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); return; }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const value = query.trim(), request = ++sequence.current;
    if (value.length < 3) {
      setSuggestions([]);
      setNotice((previous) => previous.startsWith("Location band hai.") || previous.startsWith("Abhi aapke area me service nahi hai.") ? previous : value ? "Type at least 3 characters to search." : "");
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
          if (!prediction) return [];
          const formatted = prediction as google.maps.places.PlacePrediction & {
            structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } };
          };
          return [{ id: prediction.placeId, primary: formatted.structuredFormat?.mainText?.text ?? prediction.text.text, secondary: formatted.structuredFormat?.secondaryText?.text ?? "", prediction }];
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
    if (!writeBrowseLocation({ ...value, source })) { toast.error("Could not save this browse location."); return; }
    setPermissionPrompt(false);
    setQuery("");
    setSuggestions([]);
    setOpen(false);
    finishLocationStep();
    if (!quiet) toast.success(`Showing workers near ${value.area ? value.area + ", " : ""}${value.city}`);
  };

  const serviceMessage = (point: { lat: number; lng: number }) => {
    const nearest = nearestLiveCity(point);
    return nearest
      ? `Abhi aapke area me service nahi hai. Nearest: ${nearest.city.name} (${nearest.km} km)`
      : "Abhi aapke area me service nahi hai. Please manually choose a serviceable city.";
  };

  const choose = async (item: Suggestion) => {
    setBusy(true);
    setNotice("");
    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({ fields: ["location", "addressComponents"] });
      const point = place.location;
      if (!point) throw new Error("Missing area details");
      const coords = { lat: point.lat(), lng: point.lng() };
      const match = resolveServiceCityForPlace(coords, item.primary);
      if (!match) { clearGpsBrowseLocation(); setNotice(serviceMessage(coords)); return; }
      const area = item.primary.trim().toLocaleLowerCase() !== match.city.name.toLocaleLowerCase() ? item.primary : "";
      save({ city: match.city.name, area, state: match.city.state, lat: coords.lat, lng: coords.lng });
      token.current = null;
    } catch {
      toast.error("Could not load this place. Please choose another suggestion.");
    } finally { setBusy(false); }
  };

  const openChangeLocation = (message = "") => {
    setPermissionPrompt(false);
    setNotice(message);
    ensureChipVisible();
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
      } catch { /* Coordinates can still identify a service city. */ }
      const latestSaved = readSavedBrowseLocation();
      if (automatic && latestSaved?.source === "manual") return;
      const match = resolveServiceCityForPlace(point, area);
      if (!match) {
        const message = serviceMessage(point);
        clearGpsBrowseLocation();
        setNotice(message);
        if (automatic) openChangeLocation(message);
        return;
      }
      const cleanArea = area.toLocaleLowerCase() === match.city.name.toLocaleLowerCase() ? "" : area;
      save({ city: match.city.name, area: cleanArea, state: match.city.state, lat: point.lat, lng: point.lng }, automatic, "gps");
    } catch (error) {
      const raw = error instanceof Error ? error.message : "";
      const message = /blocked|denied|permission/i.test(raw) ? LOCATION_GUIDANCE : raw || "Location unavailable. Search for your area instead.";
      if (automatic) clearGpsBrowseLocation();
      setNotice(message);
      if (automatic) openChangeLocation(message);
    } finally {
      setBusy(false);
    }
  };

  // Called only from the Allow button or the explicit Detect action.
  const requestLocationPermission = () => {
    setBusy(true);
    setNotice("");
    if (!navigator.geolocation) {
      setBusy(false);
      openChangeLocation(LOCATION_GUIDANCE);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => { void applyGpsPoint({ lat: position.coords.latitude, lng: position.coords.longitude }); },
      () => {
        setBusy(false);
        clearGpsBrowseLocation();
        openChangeLocation(LOCATION_GUIDANCE);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const detectLocation = async (automatic = false) => {
    setBusy(true);
    setNotice("");
    try {
      const point = await locate(automatic ? { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 } : undefined);
      if (automatic && readSavedBrowseLocation()?.source === "manual") { setBusy(false); return; }
      await applyGpsPoint(point, automatic);
    } catch (error) {
      setBusy(false);
      const raw = error instanceof Error ? error.message : "";
      const message = /blocked|denied|permission/i.test(raw) ? LOCATION_GUIDANCE : raw || "Location unavailable. Search for your area instead.";
      if (automatic) clearGpsBrowseLocation();
      setNotice(message);
      if (automatic) openChangeLocation(message);
    }
  };

  const sameAreaAndCity = Boolean(current?.area && current.area.trim().toLocaleLowerCase() === current.city.trim().toLocaleLowerCase());
  const label = current?.area && !sameAreaAndCity ? `${current.area.trim()}, ${current.city.trim()}` : current?.city?.trim() || "Choose location";

  if (!autoPrompt) return null;

  return <>
    {permissionPrompt && typeof document !== "undefined" && createPortal(
      <div className="location-permission-root">
        <section className="location-permission-dialog" role="dialog" aria-modal="true" aria-labelledby="location-permission-title">
          <h2 id="location-permission-title">Apni location allow karein</h2>
          <p>Nearby workers dikhane ke liye location permission allow karein.</p>
          <Button type="button" disabled={busy} onClick={requestLocationPermission}>{busy ? "Finding location…" : "Allow location"}</Button>
        </section>
      </div>,
      document.body,
    )}
    <button ref={chipRef} type="button" className="location-chip flex items-center gap-2 md:border-l md:border-border md:pl-5" aria-label={`Change locality. Currently ${label}`} aria-expanded={open} onClick={() => { startupPending.current = false; pendingPickerOpen.current = false; openChangeLocation(); }}>
      <span className="location-dot" />
      <span className="location-text"><strong title={label}>{label}</strong><small>Find workers</small></span>
      <span aria-hidden="true">⌄</span>
    </button>
    {open && typeof document !== "undefined" && createPortal(
      <div className="area-picker-root">
        <button type="button" aria-label="Close location picker" className="area-picker-overlay" onClick={closePicker} />
        <section ref={dialogRef} className="area-picker-dialog" style={typeof window !== "undefined" && window.innerWidth >= 768 ? { top: dialogPosition.top + "px", left: dialogPosition.left + "px", maxHeight: dialogPosition.maxHeight + "px" } : undefined} role="dialog" aria-modal="true" aria-labelledby="area-picker-title" tabIndex={-1}>
          <div className="area-picker-handle" aria-hidden="true" />
          <div className="area-picker-top">
            <div className="area-picker-heading"><strong id="area-picker-title">Change location</strong></div>
            <Button type="button" variant="ghost" size="icon" className="area-picker-close" aria-label="Close location picker" onClick={closePicker}><X size={18} /></Button>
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
        </section>
      </div>,
      document.body,
    )}
  </>;
}
