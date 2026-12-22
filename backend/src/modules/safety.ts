// SOS during a booking: the person's live location reaches the SaaraKaam team. It never tells the other side.
import { z } from "zod";
import { config } from "../config.js";
import type { Core } from "../core.js";
import type { BookingDoc, UserDoc, WorkerDoc } from "../domain/docs.js";
import { bad } from "../errors.js";
import type { Module } from "./index.js";

export type SosDoc = {
  id: string; bookingId: string; userId: string; by: "customer" | "worker"; name: string; phone: string;
  otherName: string; otherPhone: string; address: string; service: string;
  lat: number | null; lng: number | null; status: "open" | "closed"; createdAt: string; updatedAt: string; closedBy?: string;
};

const ACTIVE = ["Confirmed", "In progress", "Quote sent", "Awaiting confirmation", "Disputed"];
const body = z.object({ lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), start: z.boolean().optional() });

export const safetyModule: Module = {
  name: "safety",
  register(app, core: Core, h) {
    app.post("/bookings/:id/sos", async (req) => {
      const actor = await h.user(req);
      const at = h.parse(body, req.body ?? {});
      const b = await core.store.get<BookingDoc>("bookings", h.idParam(req));
      if (!b) bad("Booking not found.", 404);
      const w = await core.store.get<WorkerDoc>("workers", b!.workerId);
      const by = b!.customerId === actor.userId ? "customer" : w?.ownerId === actor.userId ? "worker" : null;
      if (!by) bad("Booking not found.", 404);
      if (!ACTIVE.includes(b!.status)) bad("SOS works only during an active booking. Call 112.");
      const id = `sos_${b!.id}_${actor.userId}`.slice(0, 200), now = core.clock();
      const old = await core.store.get<SosDoc>("sos", id);
      // A location update must not reopen an alert the team has closed; only a new press does.
      if (old?.status === "closed" && !at.start) return { ok: true, closed: true };
      const fresh = !old || old.status === "closed";
      const me = await core.store.get<UserDoc>("users", actor.userId);
      const customer = { name: b!.customerName, phone: b!.customerPhone ?? "" };
      const worker = { name: w?.name ?? b!.provider, phone: w?.contact?.phone ?? "" };
      const [own, other] = by === "customer" ? [customer, worker] : [worker, customer];
      await core.store.set<SosDoc>("sos", {
        id, bookingId: b!.id, userId: actor.userId, by: by!, name: own.name || me?.name || "", phone: own.phone || me?.phone || "",
        otherName: other.name, otherPhone: other.phone, address: b!.address, service: b!.service,
        lat: at.lat ?? (fresh ? null : old!.lat), lng: at.lng ?? (fresh ? null : old!.lng),
        status: "open", createdAt: fresh ? now : old!.createdAt, updatedAt: now,
      });
      if (fresh) {
        await core.audit(`SOS ${by}`, `SOS raised on booking ${b!.id}`).catch(() => undefined);
        // Staff who also use the app with their staff email get a phone alert.
        for (const email of config.adminEmails) {
          const [staff] = await core.store.query<UserDoc>("users", { where: [["email", "==", email]], limit: 1 });
          if (staff) await core.notify(staff.id, { userId: staff.id, kind: "booking", title: "SOS alert", text: `${own.name} (${by}) pressed SOS. Booking ${b!.id}. Open the admin area now.`, to: "/admin" }).catch(() => undefined);
        }
      }
      return { ok: true };
    });
    app.get("/admin/sos", async (req) => {
      h.admin(req, "admin");
      const rows = await core.store.query<SosDoc>("sos", { where: [["status", "==", "open"]], limit: 50 });
      return { alerts: rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) };
    });
    app.post("/admin/sos/:id/close", async (req) => {
      const adm = h.admin(req, "admin");
      const id = h.idParam(req);
      if (!(await core.store.get<SosDoc>("sos", id))) bad("Alert not found.", 404);
      await core.store.update("sos", id, { status: "closed", closedBy: adm.label ?? "admin", updatedAt: core.clock() });
      return { ok: true };
    });
  },
};
