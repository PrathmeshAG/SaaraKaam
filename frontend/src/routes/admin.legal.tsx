import { createFileRoute } from "@tanstack/react-router";
import { AdminLegalCareers } from "@/components/admin/legal-careers";
export const Route = createFileRoute("/admin/legal")({ component: AdminLegalCareers });
