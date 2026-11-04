import { createFileRoute } from "@tanstack/react-router";
import { AdminAnalytics } from "@/components/admin/analytics";
export const Route = createFileRoute("/admin/analytics")({ component: AdminAnalytics });
