import { createFileRoute } from "@tanstack/react-router";
import { AdminFraud } from "@/components/admin/fraud";
export const Route = createFileRoute("/admin/fraud")({ component: AdminFraud });
