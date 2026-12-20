// Staff support tools: one booking in full (people, address, payments, activity, notes) and a way to look up a
// payment by any id and re-check it with Razorpay. Phone numbers are masked until staff give a reason.
// Everything here needs the "admin" role, and what staff open or reveal is written to the activity log.
import { z } from "zod";
import type { Core } from "../core.js";
import type { AuditDoc, BookingDoc, MetaDoc, PaymentDoc, UserDoc, WorkerDoc } from "../domain/docs.js";
import { bad } from "../errors.js";
import { cleanText } from "../shared/contact.js";
import type { Module } from "./index.js";

export type SupportNote = { at: string; by: string; text: string };
const MAX_NOTES = 50;
const notesId = (bookingId: string) => `bnotes_${bookingId}`.slice(0, 200);

/** 9876543210 -> 98•••••210. Enough to tell two numbers apart, not enough to call. */
export const maskPhone = (phone: string | undefined): string => {
  const d = (phone ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.length < 6) return "•".repeat(d.length);
  return `${d.slice(0, 2)}${"•".repeat(d.length - 5)}${d.slice(-3)}`;
};

export const supportModule: Module = {
  name: "support",
  register(app, core: Core, h) {
    const loadBooking = async (id: string) => {
      const b = await core.store.get<BookingDoc>("bookings", id);
      if (!b) bad("Booking not found.", 404);
      return b!;
    };

    app.get("/admin/bookings/:id/support", async (req) => {
      const adm = h.admin(req, "admin");
      const b = await loadBooking(h.idParam(req));
      const [customer, worker, pays, audit, notesDoc] = await Promise.all([
        core.store.get<UserDoc>("users", b.customerId),
        core.store.get<WorkerDoc>("workers", b.workerId),
        core.store.query<PaymentDoc>("payments", { where: [["ref", "==", b.id]], limit: 20 }),
        core.store.query<AuditDoc>("audit", { orderBy: ["at", "desc"], limit: 400 }),
        core.store.get<MetaDoc<SupportNote[]>>("meta", notesId(b.id)),
      ]);
      await core.audit(adm.label ?? "admin", `Opened the support view of booking ${b.id}`).catch(() => undefined);
      return {
        booking: {
          id: b.id, status: b.status, service: b.service, provider: b.provider, date: b.date, time: b.time,
          city: b.city, area: b.area, address: b.address, mapsUrl: b.mapsUrl,
          servicePrice: b.servicePrice, fee: b.fee, advance: b.advance, total: b.total, balance: b.balance,
          method: b.method, txn: b.txn, orderId: b.orderId, createdAt: b.createdAt, updatedAt: b.updatedAt,
          risk: b.risk ?? null,
        },
        people: {
          customer: { id: b.customerId, name: b.customerName || customer?.name || "", phone: maskPhone(b.customerPhone) },
          worker: { id: b.workerId, name: b.provider, phone: maskPhone(worker?.contact?.phone) },
          visitor: b.contactPhone ? { name: b.contactName ?? "", phone: maskPhone(b.contactPhone) } : null,
        },
        payments: pays.sort((x, y) => y.at.localeCompare(x.at)),
        activity: audit.filter((a) => a.action.includes(b.id)).slice(0, 30).map((a) => ({ id: a.id, at: a.at, actor: a.actor, action: a.action })),
        notes: (notesDoc?.value ?? []).slice().reverse(),
        gateway: core.gateway.mode,
      };
    });

    app.post("/admin/bookings/:id/reveal-contact", async (req) => {
      const adm = h.admin(req, "admin");
      const body = h.parse(z.object({ who: z.enum(["customer", "worker", "visitor"]), reason: z.string().trim().min(5).max(200) }), req.body);
      const b = await loadBooking(h.idParam(req));
      let phone = "";
      if (body.who === "customer") phone = b.customerPhone;
      else if (body.who === "visitor") phone = b.contactPhone ?? "";
      else phone = (await core.store.get<WorkerDoc>("workers", b.workerId))?.contact?.phone ?? "";
      if (!phone) bad("No number on file.", 404);
      await core.audit(adm.label ?? "admin", `Revealed the ${body.who} phone number on booking ${b.id}. Reason: ${cleanText(body.reason, 200)}`);
      return { phone };
    });

    app.post("/admin/bookings/:id/notes", async (req) => {
      const adm = h.admin(req, "admin");
      const body = h.parse(z.object({ text: z.string().trim().min(2).max(500) }), req.body);
      const b = await loadBooking(h.idParam(req));
      const note: SupportNote = { at: core.clock(), by: adm.label ?? "admin", text: cleanText(body.text, 500) };
      const id = notesId(b.id);
      const notes = await core.store.tx(async (tx) => {
        const cur = await tx.get<MetaDoc<SupportNote[]>>("meta", id);
        const next = [...(cur?.value ?? []), note].slice(-MAX_NOTES);
        await tx.set<MetaDoc<SupportNote[]>>("meta", { id, value: next, updatedAt: core.clock() });
        return next;
      });
      return { notes: notes.slice().reverse() };
    });

    // Find a payment by Razorpay payment id, order id, our payment id or the booking id.
    app.get("/admin/payments/lookup", async (req) => {
      h.admin(req, "admin");
      const q = cleanText(String((req.query as { q?: string }).q ?? ""), 120).trim();
      if (q.length < 4) bad("Type at least 4 characters.", 400);
      const found = new Map<string, PaymentDoc>();
      for (const field of ["paymentId", "orderId", "ref", "id"] as const)
        for (const p of await core.store.query<PaymentDoc>("payments", { where: [[field, "==", q]], limit: 10 })) found.set(p.id, p);
      const bookingIds = new Set<string>();
      for (const field of ["id", "orderId", "txn"] as const)
        for (const b of await core.store.query<BookingDoc>("bookings", { where: [[field, "==", q]], limit: 5 })) bookingIds.add(b.id);
      for (const p of found.values()) if (p.kind === "booking" || p.kind === "refund") bookingIds.add(p.ref);
      return {
        payments: [...found.values()].sort((x, y) => y.at.localeCompare(x.at)),
        bookingIds: [...bookingIds].slice(0, 10),
      };
    });

    app.post("/admin/payments/recheck", async (req) => {
      const adm = h.admin(req, "admin");
      const body = h.parse(
        z.object({ bookingId: z.string().trim().max(120).optional(), paymentId: z.string().trim().max(120).optional() }).refine((v) => v.bookingId || v.paymentId, "Give a booking or a payment id."),
        req.body,
      );
      return core.recheckPayment(adm.label ?? "admin", body);
    });
  },
};
