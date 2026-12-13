import { Check, LocateFixed, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findCity } from "@/lib/geo";
import { loadGoogleMaps, mapsConfigured } from "@/lib/google-maps";
import { type PlaceHit, locate, reverseGeocode, searchPlaces, validPin } from "@/lib/place";

export type Pin = { lat: number; lng: number };

type Handles = { map: google.maps.Map; marker?: google.maps.Marker };

/** Draws a Google map with one pin. With onMove the pin can be dragged, and a tap on the map moves it. */
async function draw(
  el: HTMLElement,
  start: Pin,
  zoom: number,
  onMove?: (p: Pin) => void,
): Promise<Handles> {
  const maps = await loadGoogleMaps();
  const map = new maps.Map(el, {
    center: { lat: start.lat, lng: start.lng },
    zoom,
    gestureHandling: onMove ? "greedy" : "cooperative",
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    clickableIcons: false,
  });
  if (onMove) {
    // Commit once when the customer releases the map, not on every intermediate movement.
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

/** Shown when no Google Maps key is set, or the map cannot load: the address box still works. */
function MapUnavailable({ small = false, showCurrentLocation = true }: { small?: boolean; showCurrentLocation?: boolean }) {
  return (
    <div className={`pin-map ${small ? "pin-map--small" : ""} pin-map--off`} role="note">
      <span>
        The map is not available right now. You can still type the full address and choose a spot manually.
        {showCurrentLocation ? " You can also try your current location." : ""}
      </span>
    </div>
  );
}

/**
 * Pick the exact spot where the work is needed: search an address, use the live location, or drag the pin.
 * `onPick` also gets a suggested address line for the spot (when Google can name it).
 */
export function LocationPinPicker({
  value,
  city,
  onPick,
  showCurrentLocation = true,
  showPinAddress = true,
}: {
  value: Pin | null;
  city: string;
  onPick: (p: Pin, suggestedAddress?: string, area?: string, city?: string) => void;
  showCurrentLocation?: boolean;
  /** Hide full street/house-level labels when only an area/city is needed. */
  showPinAddress?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const handles = useRef<Handles | null>(null);
  const [mapFailed, setMapFailed] = useState(!mapsConfigured);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [busy, setBusy] = useState<"" | "gps" | "search">("");
  const [named, setNamed] = useState("");
  const [gpsError, setGpsError] = useState("");
  const searchSeq = useRef(0);

  const settle = async (p: Pin, center = true) => {
    if (!validPin(p)) {
      toast.error("That spot is outside India. Pick a spot in India.");
      return;
    }
    // The pin stays in the middle; moving the map is how the spot changes.
    // The map's own "moveend" then reports the new centre, which is the pin.
    if (center && handles.current) {
      handles.current.map.setCenter({ lat: p.lat, lng: p.lng });
      handles.current.map.setZoom(17);

    }
    const r = await reverseGeocode(p);
    setNamed(showPinAddress ? (r?.line ?? "") : [r?.area, r?.city].filter(Boolean).join(", "));
    pickRef.current(p, r?.line, r?.area ?? "", r?.city ?? "");
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const c = findCity(city);
    // Start at an India-wide neutral view when no city or pin is known.
    // Never silently seed an unselected worker/customer location as Nagpur.
    const start =
      value && validPin(value)
        ? value
        : c
          ? { lat: c.lat, lng: c.lng }
          : { lat: 22.5, lng: 79 };
    let gone = false;
    if (!mapsConfigured) return;
    void draw(el, start, value ? 17 : (c ? 12 : 5), (p) => void settle(p, false))
      .then((h) => {
        if (gone) return;
        handles.current = h;
      })
      .catch(() => setMapFailed(true));
    return () => {
      gone = true;
      handles.current = null;
    };
    // The map is drawn once; later changes move the existing pin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const useGps = async () => {
    setBusy("gps");
    try {
      const pos = await locate();
      await settle(pos);
      setGpsError("");
      toast.success("Pinned to your current location", {
        description: "Move the pin if the work is somewhere else.",
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not get your location. Type the address or move the map manually.";
      setGpsError(message);
      toast.error(message);
    } finally {
      setBusy("");
    }
  };
  const find = async () => {
    const q = query.trim();
    if (q.length < 3) return;
    const seq = ++searchSeq.current;
    setBusy("search");
    const results = await searchPlaces(q);
    const safeResults = showPinAddress ? results : results.map((hit) => ({
      ...hit,
      label: [hit.area, hit.city].filter(Boolean).join(", ") || "Selected area",
    }));
    if (seq === searchSeq.current) setHits(safeResults.slice(0, 3));
    setBusy("");
  };

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) { setHits([]); return; }
    const timer = window.setTimeout(() => void find(), 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Keep the map aligned when booking mode changes from Me to Someone else (or back).
  useEffect(() => {
    if (!handles.current) return;
    const c = findCity(city);
    const target = value && validPin(value)
      ? value
      : c
        ? { lat: c.lat, lng: c.lng }
        : null;
    if (target) handles.current.map.setCenter(target);
  }, [value?.lat, value?.lng, city]);

  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        <Input
          aria-label={showPinAddress ? "Search the address on the map" : "Search village, town or area"}
          placeholder={showPinAddress ? "Try Dighori, Nagpur or a nearby landmark" : "Search village, town or area"}
          value={query}
          maxLength={120}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void find();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          onClick={find}
          disabled={busy !== "" || query.trim().length < 3}
        >
          {busy === "search" ? <span className="spinner" /> : <Search size={14} />} Search
        </Button>
      </div>
      {hits.length > 0 && (
        <ul
          className="grid gap-1 rounded-md border border-border bg-card p-1 text-xs"
          aria-label="Top 3 location suggestions"
        >
          {hits.slice(0, 3).map((h) => (
            <li key={`${h.lat},${h.lng}`}>
              <button
                type="button"
                className="w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                onClick={() => {
                  setHits([]);
                  void settle(h);
                }}
              >
                {h.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {mapFailed ? (
        <MapUnavailable showCurrentLocation={showCurrentLocation} />
      ) : (
        <div className="pin-wrap">
          <div ref={box} className="pin-map" role="application" aria-label="Map: move the map to place the fixed pin at the exact spot" />
          <div className="pin-center" aria-hidden="true"><span className="pin-center__head"><span /></span><span className="pin-center__tip" /></div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {showCurrentLocation && <Button type="button" variant="outline" size="sm" onClick={useGps} disabled={busy !== ""}>
          {busy === "gps" ? (
            <span className="spinner" />
          ) : value ? (
            <Check size={14} />
          ) : (
            <LocateFixed size={14} />
          )}{" "}
          Use my current location
        </Button>}
        <span className="text-xs text-muted-foreground">
          {value
            ? "Pin is fixed in the centre. Move the map to adjust the spot."
            : "Move the map until the exact spot sits under the centre pin."}
        </span>
      </div>
      {gpsError && showCurrentLocation && <p className="text-xs text-destructive" role="alert">{gpsError} Manual address and pin selection are still available.</p>}
      {showPinAddress && named && value && <p className="text-xs text-muted-foreground">Pin is near: {named}</p>}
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
  return (
    <div
      ref={box}
      className="pin-map pin-map--small"
      role="img"
      aria-label="Map showing the pinned spot"
    />
  );
}
