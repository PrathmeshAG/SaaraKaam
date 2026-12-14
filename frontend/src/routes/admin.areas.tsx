import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AdminAreas } from "@/components/admin/areas";
import { LiveCitiesAdmin } from "@/components/admin/live-cities";

function AdminAreasRoute() {
  const [tab, setTab] = useState<"cities" | "rules">("cities");
  const style = (on: boolean) => `rounded-lg border px-4 py-2 text-sm font-semibold ${on ? "bg-primary text-primary-foreground" : "bg-card"}`;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Service areas">
        <button type="button" role="tab" aria-selected={tab === "cities"} onClick={() => setTab("cities")} className={style(tab === "cities")}>Live cities</button>
        <button type="button" role="tab" aria-selected={tab === "rules"} onClick={() => setTab("rules")} className={style(tab === "rules")}>Service on/off rules</button>
      </div>
      {tab === "cities" ? <LiveCitiesAdmin /> : <AdminAreas />}
    </div>
  );
}
export const Route = createFileRoute("/admin/areas")({ component: AdminAreasRoute });
