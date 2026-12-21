// Sends the admin screens' actions to the server with the admin token.
import { api } from "@/lib/api";
import type { ClientModule } from "@/lib/modules";

const adminPost = (path: string, body: unknown, method = "POST") =>
  api(path, { method, body, admin: true });

export const adminModule: ClientModule = {
  name: "admin",
  send(a, ctx) {
    if (!ctx.admin) return undefined;
    const run = async (job: () => Promise<unknown>) => {
      await job();
      return true;
    };
    switch (a.type) {
      case "moderateWorker":
        return run(() =>
          adminPost(`/admin/workers/${a.id}/status`, { status: a.status, reason: a.reason }),
        );
      case "forgiveFailedJob":
        return run(() => adminPost(`/admin/workers/${a.id}/forgive-failed`, { count: a.count, note: a.note }));
      case "setWorkerVerified":
        return run(() => adminPost(`/admin/workers/${a.id}/verify`, { verified: a.verified }));
      case "setUserStatus":
        if (a.status === "Pending") return undefined;
        return run(() => adminPost(`/admin/users/${a.id}/status`, { status: a.status }));
      case "setUserVerified":
        return run(() => adminPost(`/admin/users/${a.id}/flags`, { verified: a.verified }));
      case "setUserRole":
        return run(() => adminPost(`/admin/users/${a.id}/flags`, { roleLabel: a.role }));
      case "setBookingStatus":
        if (a.actor !== "admin") return undefined;
        if (a.status === "Cancelled")
          return run(() => adminPost(`/admin/bookings/${a.id}/cancel`, {}));
        if (a.status === "Completed")
          return run(() => adminPost(`/admin/bookings/${a.id}/confirm`, {}));
        return undefined;
      case "confirmDone":
        if (a.actor !== "admin") return undefined;
        return run(() => adminPost(`/admin/bookings/${a.id}/confirm`, {}));
      case "resolveDispute":
        return run(() =>
          adminPost(`/admin/bookings/${a.id}/resolve`, {
            outcome: a.outcome,
            note: a.note,
            ...(a.outcome === "split" ? { refund: a.refund ?? 0, worker: a.worker ?? 0 } : {}),
          }),
        );
      case "clearRisk":
        return run(() => adminPost(`/admin/bookings/${a.id}/risk-clear`, {}));
      case "addStaff":
        return run(() =>
          adminPost("/admin/admins", { email: a.email, name: a.name, role: a.role }),
        );
      case "setStaffActive":
        return run(() =>
          adminPost(`/admin/admins/${encodeURIComponent(a.email)}/active`, { active: a.active }),
        );
      case "updateAdminSettings":
        return run(() => adminPost("/admin/settings", a.patch, "PUT"));
      default:
        return undefined;
    }
  },
};
