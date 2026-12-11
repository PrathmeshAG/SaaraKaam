// Turns the server's admin data (users, workers, bookings, payments, audit) into screen state.
import type { AdminUser, AuditEntry, CategoryEntry, PlatformBooking } from "@/lib/admin-data";
import type { Payment } from "@/lib/payments";
import type { AppState, Booking } from "@/lib/store";
import type { Worker } from "@/lib/workers";

export type AdminData = Record<string, unknown> & { modules?: Record<string, unknown> };

type ServerUser = {
  id: string;
  email: string;
  name: string;
  city: string;
  workerId: string;
  status: "Active" | "Suspended";
  verified: boolean;
  roleLabel: string;
  note: string;
  createdAt: string;
};
type ServerBooking = Booking & { customerName: string; customerId?: string };
type ServerAudit = { id: string; at: string; actor: string; action: string };

const ROLES = ["Job seeker", "Employer", "Service provider", "Business"] as const;

export function applyAdminCore(state: AppState, data: AdminData): AppState {
  const users = ((data["users"] as ServerUser[] | undefined) ?? []).map((u): AdminUser => ({
    id: u.id,
    name: u.name || u.email,
    role: (ROLES as readonly string[]).includes(u.roleLabel)
      ? (u.roleLabel as AdminUser["role"])
      : u.workerId
        ? "Service provider"
        : "Job seeker",
    city: u.city,
    joined: u.createdAt,
    status: u.status,
    verified: u.verified,
    listings: u.workerId ? 1 : 0,
    note: u.note || u.email,
  }));
  const bookings = (data["bookings"] as ServerBooking[] | undefined) ?? [];
  const platformBookings = bookings.map((b): PlatformBooking => ({
    id: b.id,
    customer: b.customerName || "Customer",
    service: b.service,
    provider: b.provider,
    date: b.date,
    time: b.time,
    total: b.total,
    status: b.status,
    createdAt: b.createdAt,
    mine: false,
    fee: b.fee,
    advance: b.advance,
    released: b.released,
    commission: b.commission,
    ...(b.customerId ? { customerId: b.customerId } : {}),
    workerId: b.workerId,
    events: b.events ?? [],
  }));
  const audit = ((data["audit"] as ServerAudit[] | undefined) ?? []) as AuditEntry[];
  const serverCategories = (data["categories"] as CategoryEntry[] | undefined) ?? [];
  const categories = [...state.categories];
  for (const category of serverCategories) {
    const index = categories.findIndex((item) => item.id === category.id || item.name.toLowerCase() === category.name.toLowerCase());
    if (index >= 0) categories[index] = { ...categories[index]!, ...category };
    else categories.push(category);
  }
  return {
    ...state,
    adminLive: true,
    categories,
    users,
    platformBookings,
    audit,
    adminWorkers: (data["workers"] as Worker[] | undefined) ?? [],
    adminDisputes: bookings.filter((b) => b.status === "Disputed"),
    adminFlagged: bookings.filter((b) => b.risk && b.risk.level !== "low" && !b.risk.cleared),
    adminPayments: (data["payments"] as Payment[] | undefined) ?? [],
    adminTeam: (data["admins"] as AppState["adminTeam"] | undefined) ?? [],
    adminUsage: (data["usage"] as AppState["adminUsage"] | undefined) ?? null,
    adminGateway: (data["gateway"] as AppState["adminGateway"] | undefined) ?? null,
    adminSettings: data["settings"]
      ? { ...state.adminSettings, ...(data["settings"] as object) }
      : state.adminSettings,
  };
}
