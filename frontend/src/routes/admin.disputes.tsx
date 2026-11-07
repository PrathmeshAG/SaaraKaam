import { createFileRoute } from "@tanstack/react-router";
import { AdminDisputes } from "@/components/admin/disputes";
export const Route = createFileRoute("/admin/disputes")({ component: AdminDisputes });
