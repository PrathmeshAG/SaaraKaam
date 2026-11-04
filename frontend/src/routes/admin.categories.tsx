import { createFileRoute } from "@tanstack/react-router";
import { AdminCategories } from "@/components/admin/categories";
export const Route = createFileRoute("/admin/categories")({ component: AdminCategories });
