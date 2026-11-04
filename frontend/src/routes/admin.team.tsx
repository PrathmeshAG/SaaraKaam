import { createFileRoute } from "@tanstack/react-router";
import { AdminTeam } from "@/components/admin/team";
export const Route = createFileRoute("/admin/team")({ component: AdminTeam });
