import { MapPinned, PauseCircle, PlayCircle, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { CITY_NAMES, areasOf, findCity } from "@/lib/geo";
import { TRADES } from "@/lib/workers";
import { INDIA_STATES, type ZoneRule, describeZone, zoneDecision } from "@/lib/zones";

const uid = () => `z_${Math.random().toString(36).slice(2, 10)}`;

/** Staff switch services on or off for any place in India. The booking rules read this on every request. */
export function AdminAreas() {
  const { state, dispatch } = useDemoState();
  const rules = state.adminSettings.zones ?? [];
  const openByDefault = state.adminSettings.openByDefault ?? true;
  const [f, setF] = useState({ state: "", city: "", area: "", trade: "*", open: false, note: "" });
  const [t, setT] = useState({ city: "Nagpur", area: "", trade: "plumber" });
  const save = (zones: ZoneRule[], message: string, byDefault = openByDefault) => {
    dispatch({
      type: "updateAdminSettings",
      patch: { zones, openByDefault: byDefault },
      at: nowIso(),
    });
    toast.success(message);
  };
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const rule: ZoneRule = {
      id: uid(),
      state: f.state,
      city: f.city.trim().slice(0, 60),
      area: f.city.trim() ? f.area.trim().slice(0, 60) : "",
      trade: f.trade,
      open: f.open,
      note: f.note.trim().slice(0, 160),
    };
    const dup = rules.find(
      (r) =>
        r.state === rule.state &&
        r.city.toLowerCase() === rule.city.toLowerCase() &&
        r.area.toLowerCase() === rule.area.toLowerCase() &&
        r.trade === rule.trade,
    );
    save(
      [...rules.filter((r) => r.id !== dup?.id), rule],
      `${rule.open ? "Opened" : "Paused"}: ${describeZone(rule)}`,
    );
    setF({ ...f, note: "" });
  };
  const check = useMemo(
    () => zoneDecision(rules, openByDefault, { city: t.city, area: t.area }, t.trade),
    [rules, openByDefault, t],
  );
  const sorted = [...rules].sort((a, b) => describeZone(a).localeCompare(describeZone(b)));

  return (
    <div className="grid gap-4">
      <section className="admin-card">
        <h2 className="flex items-center gap-2">
          <MapPinned size={18} /> Service areas
        </h2>
        <p className="muted-text">
          Choose where each service is available, anywhere in India. The most specific rule wins: an
          area beats a city, a city beats a state. If two rules are equally specific, “paused” wins.
        </p>
        <label className="mt-3 flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={openByDefault}
            onChange={(e) =>
              save(
                rules,
                e.target.checked
                  ? "Open everywhere unless paused"
                  : "Closed everywhere unless opened",
                e.target.checked,
              )
            }
          />
          <span>
            <strong>Open everywhere by default</strong>
            <br />
            <span className="muted-text">
              Turn this off to launch city by city: nothing is bookable until you add an “Open” rule
              for that place.
            </span>
          </span>
        </label>
      </section>

      <section className="admin-card">
        <h3>Add a rule</h3>
        <form className="business-form" onSubmit={add}>
          <label>
            <span>State or UT (optional)</span>
            <select
              className="full-select"
              value={f.state}
              onChange={(e) => setF({ ...f, state: e.target.value })}
            >
              <option value="">Any state</option>
              {INDIA_STATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            <span>City (type any city)</span>
            <Input
              list="zone-cities"
              value={f.city}
              maxLength={60}
              placeholder="All cities"
              onChange={(e) => {
                const c = findCity(e.target.value);
                setF({ ...f, city: e.target.value, state: c?.state ?? f.state, area: "" });
              }}
            />
            <datalist id="zone-cities">
              {CITY_NAMES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            <span>Area or pincode (optional)</span>
            <Input
              list="zone-areas"
              value={f.area}
              maxLength={60}
              disabled={!f.city.trim()}
              placeholder="Whole city"
              onChange={(e) => setF({ ...f, area: e.target.value })}
            />
            <datalist id="zone-areas">
              {areasOf(f.city).map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </label>
          <label>
            <span>Service</span>
            <select
              className="full-select"
              value={f.trade}
              onChange={(e) => setF({ ...f, trade: e.target.value })}
            >
              <option value="*">All services</option>
              {TRADES.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Action</span>
            <select
              className="full-select"
              value={f.open ? "open" : "pause"}
              onChange={(e) => setF({ ...f, open: e.target.value === "open" })}
            >
              <option value="pause">Pause (stop bookings)</option>
              <option value="open">Open (allow bookings)</option>
            </select>
          </label>
          <label>
            <span>Reason shown to customers</span>
            <Input
              value={f.note}
              maxLength={160}
              placeholder="For example: Paused by the local authority"
              onChange={(e) => setF({ ...f, note: e.target.value })}
            />
          </label>
          <div className="business-form-wide">
            <Button type="submit" variant={f.open ? "default" : "destructive"}>
              {f.open ? "Open this place" : "Pause this place"}
            </Button>
          </div>
        </form>
      </section>

      <section className="admin-card">
        <h3>Rules ({rules.length})</h3>
        {sorted.length === 0 ? (
          <p className="muted-text">
            No rules yet.{" "}
            {openByDefault ? "Every service is open everywhere." : "Nothing is open anywhere yet."}
          </p>
        ) : (
          <ul className="grid gap-2">
            {sorted.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-2.5"
              >
                {r.open ? (
                  <PlayCircle size={18} className="text-emerald-600" />
                ) : (
                  <PauseCircle size={18} className="text-red-600" />
                )}
                <span className="min-w-0 flex-1 text-sm">
                  <strong>{describeZone(r)}</strong>
                  <br />
                  <span className="muted-text">
                    {r.open ? "Open" : "Paused"}
                    {r.note ? ` · ${r.note}` : ""}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    save(
                      rules.map((x) => (x.id === r.id ? { ...x, open: !x.open } : x)),
                      r.open ? "Paused" : "Opened",
                    )
                  }
                >
                  {r.open ? "Pause" : "Open"}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Remove rule"
                  onClick={() =>
                    save(
                      rules.filter((x) => x.id !== r.id),
                      "Rule removed",
                    )
                  }
                >
                  <Trash2 size={15} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="admin-card">
        <h3>Try a place</h3>
        <div className="business-form">
          <label>
            <span>City</span>
            <Input value={t.city} onChange={(e) => setT({ ...t, city: e.target.value })} />
          </label>
          <label>
            <span>Area</span>
            <Input value={t.area} onChange={(e) => setT({ ...t, area: e.target.value })} />
          </label>
          <label>
            <span>Service</span>
            <select
              className="full-select"
              value={t.trade}
              onChange={(e) => setT({ ...t, trade: e.target.value })}
            >
              {TRADES.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p
          className={`mt-2 text-sm font-medium ${check.open ? "text-emerald-700" : "text-red-700"}`}
        >
          {check.open ? "Bookable here." : "Not bookable here."}{" "}
          <span className="muted-text font-normal">
            {check.rule
              ? `Because of: ${describeZone(check.rule)}`
              : "No rule matches, so the default applies."}
          </span>
        </p>
      </section>
    </div>
  );
}
