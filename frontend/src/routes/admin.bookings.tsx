import { createFileRoute } from "@tanstack/react-router";
import { AdminBookings } from "@/components/admin/bookings";
export const Route = createFileRoute("/admin/bookings")({ component: AdminBookings });
