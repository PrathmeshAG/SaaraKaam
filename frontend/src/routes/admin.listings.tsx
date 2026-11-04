import { createFileRoute } from "@tanstack/react-router";
import { AdminListings } from "@/components/admin/listings";
export const Route = createFileRoute("/admin/listings")({ component: AdminListings });
