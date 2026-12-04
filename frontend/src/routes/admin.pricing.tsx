import { createFileRoute } from "@tanstack/react-router";
import { AdminWorkerPlanPricingPage } from "@/components/admin/pricing";
export const Route = createFileRoute("/admin/pricing")({ component: AdminWorkerPlanPricingPage });
