import { Check, LocateFixed, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findCity } from "@/lib/geo";
import { loadGoogleMaps, mapsConfigured } from "@/lib/google-maps";
import { type PlaceHit, locate, reverseGeocode, searchPlaces, validPin } from "@/lib/place";

export type Pin = { lat: number; lng: number };

type Handles = { map: google.maps.Map; marker: google.maps.Marker };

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
    gestureHandling: "cooperative",
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    clickableIcons: false,
  });
  const marker = new maps.Marker({
    position: { lat: start.lat, lng: start.lng },
    map,
    draggable: Boolean(onMove),
  });
  if (onMove) {
    marker.addListener("dragend", () => {
      const ll = marker.getPosition();
      if (ll) onMove({ lat: ll.lat(), lng: ll.lng() });
    });
    map.addListener("click", (e: google.maps.MapMouseEvent) => {
      if (!e.latLng) return;
      marker.setPosition(e.latLng);
      onMove({ lat: e.latLng.lat(), lng: e.latLng.lng() });
    });
  }
  return { map, marker };
}

/** Shown when no Google Maps key is set, or the map cannot load: the address box still works. */
function MapUnavailable({ small = false }: { small?: boolean }) {
  return (
    <div className={`pin-map ${small ? "pin-map--small" : ""} pin-map--off`} role="note">
      <span>
        The map is not available right now. You can still type the full address and use your current
        location.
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
}: {
  value: Pin | null;
  city: string;
  onPick: (p: Pin, suggestedAddress?: string) => void;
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
      handles.current.marker.setPosition({ lat: p.lat, lng: p.lng });
    }
    const r = await reverseGeocode(p);
    setNamed(r?.line ?? "");
    pickRef.current(p, r?.line);
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const c = findCity(city);
    const start =
      value && validPin(value)
        ? value
        : c
          ? { lat: c.lat, lng: c.lng }
          : { lat: 21.1458, lng: 79.0882 };
    let gone = false;
    if (!mapsConfigured) return;
    void draw(el, start, value ? 17 : 12, (p) => void settle(p, false))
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
      toast.success("Pinned to your current location", {
        description: "Move the pin if the work is somewhere else.",
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not get your location.");
    } finally {
      setBusy("");
    }
  };
  const find = async () => {
    setBusy("search");
    setHits(await searchPlaces(`${query}, ${city}`));
    setBusy("");
  };

  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        <Input
          aria-label="Search the address on the map"
          placeholder="Search the address or landmark"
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
          aria-label="Matches"
        >
          {hits.map((h) => (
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
        <MapUnavailable />
      ) : (
        <div
          ref={box}
          className="pin-map"
          role="application"
          aria-label="Map: drag the pin to the exact spot"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={useGps} disabled={busy !== ""}>
          {busy === "gps" ? (
            <span className="spinner" />
          ) : value ? (
            <Check size={14} />
          ) : (
            <LocateFixed size={14} />
          )}{" "}
          Use my current location
        </Button>
        <span className="text-xs text-muted-foreground">
          {value
            ? "Pin set. Drag it or tap the map to adjust."
            : "Tap the map or drag the pin to the exact spot."}
        </span>
      </div>
      {named && value && <p className="text-xs text-muted-foreground">Pin is near: {named}</p>}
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
