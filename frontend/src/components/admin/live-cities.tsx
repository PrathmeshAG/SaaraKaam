import { Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { PinView } from "@/components/location-pin-picker";
import { CITY_NAMES, normalizeCityName, suggestCityName } from "@/lib/geo";
import { mapsConfigured } from "@/lib/google-maps";
import { searchPlaces } from "@/lib/place";
import { DEFAULT_SERVICE_CITIES, type ServiceCity } from "@/lib/service-cities";
import { reloadServiceCities } from "@/lib/use-service-cities";
import { INDIA_STATES } from "@/lib/zones";

const slugify = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const titleCase = (value: string) =>
  normalizeCityName(value).split(" ").map((w) => (w ? w[0]!.toLocaleUpperCase() + w.slice(1).toLocaleLowerCase() : w)).join(" ");
const blank = { name: "", state: "Maharashtra", lat: "", lng: "", maxRadiusKm: "15" };

/** Staff decide which cities are live, where each city is, and how far a worker may go inside it. */
export function LiveCitiesAdmin() {
  const [items, setItems] = useState<ServiceCity[]>([...DEFAULT_SERVICE_CITIES]);
  const [draft, setDraft] = useState(blank);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [finding, setFinding] = useState(false);
  // A new city is added only after staff have seen it on the map and confirmed it is the right place.
  const [found, setFound] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [manual, setManual] = useState(false);
  const typed = normalizeCityName(draft.name);
  const hint = typed.length >= 4 && !CITY_NAMES.some((n) => n.toLowerCase() === typed.toLowerCase()) && !items.some((c) => c.name.toLowerCase() === typed.toLowerCase())
    ? suggestCityName(typed)
    : undefined;

  useEffect(() => {
    void api<{ items: ServiceCity[] }>("/api/admin/cities", { admin: true })
      .then((result) => setItems(result.items))
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not load the cities."));
  }, []);

  const change = (slug: string, patch: Partial<ServiceCity>) => {
    setItems((list) => list.map((c) => (c.slug === slug ? { ...c, ...patch } : c)));
    setDirty(true);
  };
  const findOnMap = async () => {
    if (draft.name.trim().length < 2) {
      toast.error("Type the city name first.");
      return;
    }
    setFinding(true);
    const hit = (await searchPlaces(`${draft.name.trim()}, ${draft.state}`))[0];
    setFinding(false);
    if (!hit) {
      toast.error("Could not find it on the map. Type the latitude and longitude yourself.");
      return;
    }
    setDraft((d) => ({ ...d, lat: hit.lat.toFixed(4), lng: hit.lng.toFixed(4) }));
    setFound(true);
    setConfirmed(false);
  };
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const name = draft.name.trim();
    const lat = Number(draft.lat);
    const lng = Number(draft.lng);
    const radius = Math.round(Number(draft.maxRadiusKm));
    if (name.length < 2) {
      toast.error("Enter the city name.");
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 6 || lat > 38 || lng < 68 || lng > 98) {
      toast.error("Enter a latitude and longitude inside India, or use “Find on map”.");
      return;
    }
    if (!(radius >= 3 && radius <= 100)) {
      toast.error("City radius must be between 3 and 100 km.");
      return;
    }
    if (!confirmed) {
      toast.error("Check the map and tick the box to confirm this is the right city.");
      return;
    }
    const slug = slugify(name);
    if (!slug || items.some((c) => c.slug === slug || c.name.toLowerCase() === name.toLowerCase())) {
      toast.error(`${name} is already in the list.`);
      return;
    }
    setItems((list) => [...list, { slug, name, state: draft.state, lat, lng, maxRadiusKm: radius, live: true }]);
    setDraft(blank);
    setFound(false);
    setConfirmed(false);
    setManual(false);
    setDirty(true);
  };
  const save = async () => {
    setBusy(true);
    try {
      const result = await api<{ items: ServiceCity[] }>("/api/admin/cities", { method: "PUT", admin: true, body: { items } });
      setItems(result.items);
      setDirty(false);
      await reloadServiceCities();
      toast.success("Cities saved. Matching uses the new rules now.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the cities.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <section className="grid gap-2 rounded-2xl border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">Live cities</h2>
        <p className="text-sm text-muted-foreground">
          Customers are matched with workers of the same live city. A worker can only be set up inside one of these
          cities, and their local distance can never be more than the city’s radius. Add any city in India when you
          are ready to open it.
        </p>
      </section>

      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4">
        {items.map((c) => (
          <div key={c.slug} className="grid items-end gap-2 border-b border-border pb-3 last:border-0 sm:grid-cols-[1.4fr_1fr_1fr_auto_auto]">
            <div>
              <strong>{c.name}</strong>
              <p className="text-xs text-muted-foreground">{c.state} · {c.lat.toFixed(3)}, {c.lng.toFixed(3)}</p>
            </div>
            <label className="grid gap-1 text-xs font-medium">
              City radius (km)
              <Input
                type="number" min={3} max={100} value={c.maxRadiusKm}
                onChange={(e) => change(c.slug, { maxRadiusKm: Math.max(3, Math.min(100, Math.round(Number(e.target.value) || 3))) })}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={c.live} onChange={(e) => change(c.slug, { live: e.target.checked })} />
              {c.live ? "Live" : "Off"}
            </label>
            <span />
            <Button
              type="button" variant="ghost" size="sm" aria-label={`Remove ${c.name}`}
              onClick={() => { setItems((list) => list.filter((x) => x.slug !== c.slug)); setDirty(true); }}
            >
              <Trash2 size={15} />
            </Button>
          </div>
        ))}
        {items.length === 0 && <p className="text-sm text-muted-foreground">No cities. Add one below.</p>}
        <div className="flex items-center gap-2">
          <Button type="button" disabled={!dirty || busy || items.length === 0} onClick={save}>
            {busy ? <span className="spinner" /> : null} Save cities
          </Button>
          {dirty && <span className="text-xs text-muted-foreground">You have unsaved changes.</span>}
        </div>
      </section>

      <form onSubmit={add} className="grid gap-3 rounded-2xl border border-border bg-card p-4">
        <h3 className="font-semibold">Add a city</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">City name
            <Input
              list="live-city-suggestions"
              value={draft.name}
              maxLength={60}
              onChange={(e) => { setDraft({ ...draft, name: e.target.value }); setFound(false); setConfirmed(false); }}
              onBlur={() => setDraft((d) => ({ ...d, name: titleCase(d.name) }))}
              placeholder="Start typing, then pick from the list"
            />
            <datalist id="live-city-suggestions">
              {CITY_NAMES.filter((n) => !items.some((c) => c.name.toLowerCase() === n.toLowerCase())).map((n) => <option key={n} value={n} />)}
            </datalist>
            {hint && (
              <span className="text-xs font-normal text-amber-800">
                Did you mean <button type="button" className="font-semibold underline" onClick={() => { setDraft({ ...draft, name: hint }); setFound(false); setConfirmed(false); }}>{hint}</button>?
              </span>
            )}
          </label>
          <label className="grid gap-1 text-sm font-medium">State
            <select className="full-select" value={draft.state} onChange={(e) => setDraft({ ...draft, state: e.target.value })}>
              {INDIA_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          {manual && (
            <>
              <label className="grid gap-1 text-sm font-medium">Latitude
                <Input inputMode="decimal" value={draft.lat} onChange={(e) => { setDraft({ ...draft, lat: e.target.value }); setFound(true); setConfirmed(false); }} placeholder="21.1458" />
              </label>
              <label className="grid gap-1 text-sm font-medium">Longitude
                <Input inputMode="decimal" value={draft.lng} onChange={(e) => { setDraft({ ...draft, lng: e.target.value }); setFound(true); setConfirmed(false); }} placeholder="79.0882" />
              </label>
            </>
          )}
          <label className="grid gap-1 text-sm font-medium">City radius (km)
            <Input type="number" min={3} max={100} value={draft.maxRadiusKm} onChange={(e) => setDraft({ ...draft, maxRadiusKm: e.target.value })} />
            <span className="text-xs font-normal text-muted-foreground">Big city 25–40, mid city 10–15, small town 8–10.</span>
          </label>
        </div>
        {found && Number.isFinite(Number(draft.lat)) && Number.isFinite(Number(draft.lng)) && (
          <div className="grid gap-2 rounded-xl border border-border bg-muted/40 p-3">
            {mapsConfigured ? (
              <PinView pin={{ lat: Number(draft.lat), lng: Number(draft.lng) }} />
            ) : (
              <p className="text-xs text-muted-foreground">The map is not available. Check the coordinates: {draft.lat}, {draft.lng}.</p>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              <span>Yes, the map shows <strong>{typed || "this city"}</strong> in {draft.state}. I checked the spelling.</span>
            </label>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" onClick={() => setManual((v) => !v)}>
            {manual ? "Hide coordinates" : "Enter coordinates myself"}
          </Button>
          <Button type="button" variant="outline" disabled={finding} onClick={findOnMap}>
            {finding ? <span className="spinner" /> : <Search size={14} />} Find on map
          </Button>
          <Button type="submit" disabled={!found || !confirmed}><Plus size={14} /> Add city</Button>
        </div>
      </form>
    </div>
  );
}
