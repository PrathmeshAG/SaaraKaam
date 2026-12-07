import { createFileRoute } from "@tanstack/react-router";
import { AdminDeletedAccounts } from "@/components/admin/deleted-accounts";
export const Route = createFileRoute("/admin/deleted-accounts")({ component: AdminDeletedAccounts });
