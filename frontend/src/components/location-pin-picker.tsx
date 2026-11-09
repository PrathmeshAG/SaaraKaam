import { Check, LocateFixed, Search } from "lucide-react";
import type { Map as LeafletMap, Marker } from "leaflet";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findCity } from "@/lib/geo";
import { type PlaceHit, locate, reverseGeocode, searchPlaces, validPin } from "@/lib/place";

export type Pin = { lat: number; lng: number };

const PIN_HTML =
  '<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:#0f766e;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4);transform:rotate(-45deg)"></div>';

/** Loads the map library and OpenStreetMap tiles only in the browser (never on the server). */
async function draw(
  el: HTMLElement,
  start: Pin,
  zoom: number,
  onMove?: (p: Pin) => void,
  fixedCentre = false,
) {
  const L = (await import("leaflet")).default;
  await import("leaflet/dist/leaflet.css");
  const map = L.map(el, { scrollWheelZoom: false }).setView([start.lat, start.lng], zoom);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "© OpenStreetMap contributors",
  }).addTo(map);
  const icon = L.divIcon({
    html: PIN_HTML,
    className: "",
    iconSize: [26, 26],
    iconAnchor: [4, 26],
  });
  const marker = L.marker([start.lat, start.lng], { icon, draggable: Boolean(onMove) }).addTo(map);
  if (onMove) {
    marker.on("dragend", () => {
      const ll = marker.getLatLng();
      onMove({ lat: ll.lat, lng: ll.lng });
    });
    map.on("click", (e) => {
      marker.setLatLng(e.latlng);
      onMove({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
  }
  return { map, marker };
}

/**
 * Pick the exact spot where the work is needed: search an address, use the live location, or drag the pin.
 * `onPick` also gets a suggested address line for the spot (when the free address service answers).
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
  const handles = useRef<{ map: LeafletMap; marker: Marker } | null>(null);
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
    if (center) handles.current?.map.setView([p.lat, p.lng], 17);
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
    let made: { map: LeafletMap; marker: Marker } | null = null;
    void draw(el, start, value ? 17 : 12, (p) => void settle(p, false), true).then((h) => {
      if (gone) return void h.map.remove();
      made = h;
      handles.current = h;
    });
    return () => {
      gone = true;
      made?.map.remove();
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
      <div
        ref={box}
        className="pin-map"
        role="application"
        aria-label="Map: drag the pin to the exact spot"
      />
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
  useEffect(() => {
    const el = box.current;
    if (!el || !validPin(pin)) return;
    let gone = false;
    let made: { map: LeafletMap } | null = null;
    void draw(el, pin, 16).then((h) => {
      if (gone) return void h.map.remove();
      made = h;
    });
    return () => {
      gone = true;
      made?.map.remove();
    };
  }, [pin.lat, pin.lng]);
  return (
    <div
      ref={box}
      className="pin-map pin-map--small"
      role="img"
      aria-label="Map showing the pinned spot"
    />
  );
}
