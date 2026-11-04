import { createFileRoute } from "@tanstack/react-router";
import { AdminWorkers } from "@/components/admin/workers";
export const Route = createFileRoute("/admin/workers")({ component: AdminWorkers });
