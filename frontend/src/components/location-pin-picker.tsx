import { Check, LocateFixed, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findCity, haversineKm } from "@/lib/geo";
import { cityBounds, findServiceCity, type ServiceCity } from "@/lib/service-cities";
import { loadGoogleMaps, mapsConfigured } from "@/lib/google-maps";
import { locate, suggestPlaces, validPin, type PlaceSuggestion } from "@/lib/place";

export type Pin = { lat: number; lng: number };
type Handles = { map: google.maps.Map; marker?: google.maps.Marker };

/** Draws a Google map. A drag or map tap is an explicit user placement of the fixed centre pin. */
async function draw(el: HTMLElement, start: Pin, zoom: number, onMove?: (p: Pin) => void, bounds?: ReturnType<typeof cityBounds>): Promise<Handles> {
  const maps = await loadGoogleMaps();
  const map = new maps.Map(el, {
    center: { lat: start.lat, lng: start.lng },
    zoom,
    gestureHandling: onMove ? "greedy" : "cooperative",
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    clickableIcons: false,
    ...(bounds ? { restriction: { latLngBounds: bounds, strictBounds: false } } : {}),
  });
  if (onMove) {
    map.addListener("dragend", () => {
      const center = map.getCenter();
      if (center) onMove({ lat: center.lat(), lng: center.lng() });
    });
    map.addListener("click", (event: google.maps.MapMouseEvent) => {
      if (!event.latLng) return;
      const point = { lat: event.latLng.lat(), lng: event.latLng.lng() };
      map.setCenter(point);
      onMove(point);
    });
    return { map };
  }
  const marker = new maps.Marker({ position: { lat: start.lat, lng: start.lng }, map });
  return { map, marker };
}

function MapUnavailable({ small = false, showCurrentLocation = true }: { small?: boolean; showCurrentLocation?: boolean }) {
  return (
    <div className={`pin-map ${small ? "pin-map--small" : ""} pin-map--off`} role="note">
      <span>
        The map is not available right now. Search and manual pin placement need the map; browser GPS may still work.
        {showCurrentLocation ? " You can also try your current location." : ""}
      </span>
    </div>
  );
}

/**
 * Google Geocoding search results are used only to pan the Google map.
 * Only browser GPS or coordinates produced by an explicit map drag/tap are sent to onPick.
 */
export function LocationPinPicker({
  value,
  city,
  onPick,
  showCurrentLocation = true,
  showPinAddress = true,
  onOutside,
}: {
  value: Pin | null;
  city: string;
  onPick: (p: Pin) => void;
  showCurrentLocation?: boolean;
  showPinAddress?: boolean;
  /** Called instead of onPick when the spot is outside the chosen live city (for example GPS in another city). */
  onOutside?: (p: Pin) => void;
}) {
  // The map stays inside the chosen live city, like the delivery apps do.
  const serviceCity: ServiceCity | undefined = findServiceCity(city);
  const box = useRef<HTMLDivElement>(null);
  const handles = useRef<Handles | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [mapFailed, setMapFailed] = useState(!mapsConfigured);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<"" | "gps" | "search">("");
  const [gpsError, setGpsError] = useState("");
  const [searchNotice, setSearchNotice] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const searchSeq = useRef(0);
  const pickedLabel = useRef("");

  const settle = (point: Pin, center = true) => {
    if (!validPin(point)) {
      toast.error("That spot is outside India. Pick a spot in India.");
      return;
    }
    if (serviceCity && haversineKm(point, serviceCity) > serviceCity.maxRadiusKm) {
      if (onOutside) onOutside(point);
      else toast.error(`That spot is outside ${serviceCity.name}. Choose a spot inside ${serviceCity.name}.`);
      return;
    }
    if (center && handles.current) {
      handles.current.map.setCenter({ lat: point.lat, lng: point.lng });
      handles.current.map.setZoom(17);
    }
    pickRef.current(point);
    setSearchNotice("");
  };

  // The map listeners are set once, so they must always call the newest version of settle().
  const settleRef = useRef(settle);
  settleRef.current = settle;

  useEffect(() => {
    const el = box.current;
    if (!el || !mapsConfigured) return;
    const cityPoint = serviceCity ?? findCity(city);
    const start = value && validPin(value)
      ? value
      : cityPoint
        ? { lat: cityPoint.lat, lng: cityPoint.lng }
        : { lat: 22.5, lng: 79 };
    let gone = false;
    void draw(el, start, value ? 17 : cityPoint ? 12 : 5, (point) => settleRef.current(point, false), serviceCity ? cityBounds(serviceCity) : undefined)
      .then((result) => {
        if (gone) return;
        handles.current = result;
      })
      .catch(() => setMapFailed(true));
    return () => {
      gone = true;
      handles.current = null;
    };
    // Draw the map once; the following effect recentres it when a confirmed pin changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const useGps = async () => {
    setBusy("gps");
    try {
      const point = await locate();
      // Browser geolocation is the direct device location, requested by the user's click.
      settle(point);
      setGpsError("");
      toast.success("Pinned to your current location", {
        description: "Move the map and place the pin again if needed.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not get your location. Search or move the map manually.";
      setGpsError(message);
      toast.error(message);
    } finally {
      setBusy("");
    }
  };

  const find = async () => {
    const text = query.trim();
    if (text.length < 3) return;
    const seq = ++searchSeq.current;
    setBusy("search");
    const results = await suggestPlaces(text, serviceCity ? cityBounds(serviceCity) : undefined);
    if (seq !== searchSeq.current) return;
    setSuggestions(results);
    setSearchNotice(results.length ? "" : "No address found. Try another village, town or area.");
    setBusy("");
  };

  const choose = async (item: PlaceSuggestion) => {
    searchSeq.current++;
    setBusy("search");
    const point = await item.point();
    setBusy("");
    if (!point || !handles.current) {
      setSearchNotice("Could not open that address. Try another one.");
      return;
    }
    pickedLabel.current = item.label;
    setQuery(item.label);
    setSuggestions([]);
    // Do not call onPick: search coordinates are transient map-navigation inputs only.
    handles.current.map.setCenter({ lat: point.lat, lng: point.lng });
    handles.current.map.setZoom(17);
    setSearchNotice("Now tap the exact spot on the map to save your pin.");
  };

  useEffect(() => {
    const text = query.trim();
    if (query === pickedLabel.current && text) return;
    searchSeq.current++;
    setSuggestions([]);
    setSearchNotice("");
    setBusy("");
    if (text.length < 3) return;
    const timer = window.setTimeout(() => void find(), 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(() => {
    if (!handles.current) return;
    const cityPoint = serviceCity ?? findCity(city);
    const target = value && validPin(value) && (!serviceCity || haversineKm(value, serviceCity) <= serviceCity.maxRadiusKm)
      ? value
      : cityPoint
        ? { lat: cityPoint.lat, lng: cityPoint.lng }
        : null;
    // Lift the old limit, move to the new city, then limit the map to that city.
    handles.current.map.setOptions({ restriction: null });
    if (target) handles.current.map.setCenter(target);
    if (serviceCity && target && target !== value) handles.current.map.setZoom(12);
    handles.current.map.setOptions({ restriction: serviceCity ? { latLngBounds: cityBounds(serviceCity), strictBounds: false } : null });
  }, [value?.lat, value?.lng, city]);

  return (
    <div className="grid gap-2">
      <p className="text-xs text-muted-foreground">Your GPS or manually placed pin is compared with worker pins and service areas to show nearby workers. Google search results only move this map; searched addresses and coordinates are not saved.</p>
      <div className="flex gap-2">
        <Input
          aria-label={showPinAddress ? "Search the address on the map" : "Search village, town or area"}
          placeholder={showPinAddress ? "Search a place to move the map" : "Search village, town or area"}
          value={query}
          maxLength={120}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void find();
            }
          }}
        />
        <Button type="button" variant="outline" onClick={find} disabled={busy !== "" || query.trim().length < 3}>
          {busy === "search" ? <span className="spinner" /> : <Search size={14} />} Search
        </Button>
      </div>
      {suggestions.length > 0 && (
        <ul className="max-h-60 overflow-y-auto rounded-md border border-border bg-background" aria-label="Address suggestions">
          {suggestions.map((item) => (
            <li key={item.id} className="border-b border-border last:border-b-0">
              <button type="button" className="w-full px-3 py-2.5 text-left text-sm hover:bg-muted" onClick={() => void choose(item)}>
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {searchNotice && <p className="text-xs text-muted-foreground" role="status">{searchNotice}</p>}
      {mapFailed ? (
        <MapUnavailable showCurrentLocation={showCurrentLocation} />
      ) : (
        <div className="pin-wrap">
          <div ref={box} className="pin-map" role="application" aria-label="Google map: drag or tap to place the pin at the exact spot" />
          <div className="pin-center" aria-hidden="true"><span className="pin-center__head"><span /></span><span className="pin-center__tip" /></div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {showCurrentLocation && (
          <Button type="button" variant="outline" size="sm" onClick={useGps} disabled={busy !== ""}>
            {busy === "gps" ? <span className="spinner" /> : value ? <Check size={14} /> : <LocateFixed size={14} />} Use my current location
          </Button>
        )}
        {value && validPin(value) && (
          <Button type="button" variant="outline" size="sm" onClick={() => settle(value)}>
            Confirm this pin
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          {value ? "Confirm this pin if it was already saved, or drag/tap the map to choose another." : "Search only moves the map. Drag or tap to place your own pin."}
        </span>
      </div>
      {gpsError && showCurrentLocation && <p className="text-xs text-destructive" role="alert">{gpsError} Search and manual pin placement are still available.</p>}
    </div>
  );
}

/** A small read-only map showing one pin, with a button to open it in the maps app. */
export function PinView({ pin }: { pin: Pin }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(!mapsConfigured);
  useEffect(() => {
    const el = box.current;
    if (!el || !validPin(pin) || !mapsConfigured) return;
    let gone = false;
    void draw(el, pin, 16).catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, [pin.lat, pin.lng]);
  if (failed) return <MapUnavailable small />;
  return <div ref={box} className="pin-map pin-map--small" role="img" aria-label="Map showing the pinned spot" />;
}
