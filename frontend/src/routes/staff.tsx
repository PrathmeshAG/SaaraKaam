import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { StaffLogin } from "@/components/admin/admin-gate";
import { useIsAdmin } from "@/lib/admin-auth";

export const Route = createFileRoute("/staff")({
  head: () => ({
    meta: [{ title: "Sign in" }, { name: "robots", content: "noindex,nofollow,noarchive" }],
  }),
  component: StaffRoute,
});
function StaffRoute() {
  const isAdmin = useIsAdmin();
  const navigate = useNavigate();
  useEffect(() => {
    if (isAdmin) void navigate({ to: "/admin" });
  }, [isAdmin, navigate]);
  return <StaffLogin onDone={() => void navigate({ to: "/admin" })} />;
}
