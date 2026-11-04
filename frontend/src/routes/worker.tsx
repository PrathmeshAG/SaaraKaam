import { Outlet, createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/worker")({ component: Outlet });
