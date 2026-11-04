import { Outlet, createFileRoute } from "@tanstack/react-router";

// "Services" became "Workers". Old links keep working through the redirects below.
export const Route = createFileRoute("/services")({ component: Outlet });
