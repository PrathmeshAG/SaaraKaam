import { createFileRoute } from "@tanstack/react-router";
import { AdminBusinesses } from "@/components/admin/businesses";
export const Route = createFileRoute("/admin/businesses")({ component: AdminBusinesses });
