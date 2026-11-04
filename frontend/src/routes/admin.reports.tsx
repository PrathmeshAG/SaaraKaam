import { createFileRoute } from "@tanstack/react-router";
import { AdminReports } from "@/components/admin/reports";
export const Route = createFileRoute("/admin/reports")({ component: AdminReports });
