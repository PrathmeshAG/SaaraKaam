import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AdminCategories } from "@/components/admin/categories";
import { ServiceCategoriesAdmin } from "@/components/admin/service-categories";

function AdminCategoriesRoute() {
  const [tab, setTab] = useState<"hire" | "services">("hire");
  return <div className="grid gap-4">
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Category management">
      <button type="button" role="tab" aria-selected={tab === "hire"} onClick={() => setTab("hire")} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${tab === "hire" ? "bg-primary text-primary-foreground" : "bg-card"}`}>Hire Someone</button>
      <button type="button" role="tab" aria-selected={tab === "services"} onClick={() => setTab("services")} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${tab === "services" ? "bg-primary text-primary-foreground" : "bg-card"}`}>Service Categories</button>
    </div>
    {tab === "hire" ? <AdminCategories /> : <ServiceCategoriesAdmin />}
  </div>;
}
export const Route = createFileRoute("/admin/categories")({ component: AdminCategoriesRoute });
