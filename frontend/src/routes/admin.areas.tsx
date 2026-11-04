import { createFileRoute } from "@tanstack/react-router";
import { AdminAreas } from "@/components/admin/areas";
export const Route = createFileRoute("/admin/areas")({ component: AdminAreas });
