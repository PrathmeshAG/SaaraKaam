import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout } from "@/components/admin/admin-shell";
import { PlainNotFound } from "@/components/admin/admin-gate";
import { useIsAdmin } from "@/lib/admin-auth";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ title: "SaaraKaam Admin | Overview" }, { name: "robots", content: "noindex,nofollow,noarchive" }],
  }),
  component: AdminGate,
});
/** Anyone without an admin session sees an ordinary 404, so the admin area is not even confirmed to exist. */
function AdminGate() {
  const isAdmin = useIsAdmin();
  return isAdmin ? <AdminLayout /> : <PlainNotFound />;
}
