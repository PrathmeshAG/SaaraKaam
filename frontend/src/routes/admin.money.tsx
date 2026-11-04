import { createFileRoute } from "@tanstack/react-router";
import { AdminMoney } from "@/components/admin/money-accounts";
export const Route = createFileRoute("/admin/money")({ component: AdminMoney });
