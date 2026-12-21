// Staff support tools: one booking in full (people, address, payments, activity, notes) and a way to look up a
// payment by any id and re-check it with Razorpay. Phone numbers are masked until staff give a reason.
// Everything here needs the "admin" role, and what staff open or reveal is written to the activity log.
import { z } from "zod";
import type { Core } from "../core.js";
import type { AuditDoc, BookingDoc, MetaDoc, PayoutDoc, PaymentDoc, UserDoc, WorkerDoc } from "../domain/docs.js";
import { bad } from "../errors.js";
import { cleanText } from "../shared/contact.js";
import type { FraudFlag } from "./fraud.js";
import type { Module } from "./index.js";
import type { VerificationDoc } from "./verification.js";
import { maskUpi } from "./wallet.js";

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

/** jane.doe@gmail.com -> j•••@gmail.com */
export const maskEmail = (email: string | undefined): string => {
  const [name, domain] = (email ?? "").split("@");
  return name && domain ? `${name.slice(0, 1)}•••@${domain}` : "";
};

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const reasonField = z.string().trim().min(10, "Write the reason (at least 10 characters).").max(500);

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

    // ---- Notes (people and workers). The booking notes above keep their own key. ----
    const addNote = async (key: string, by: string, text: string) => {
      const note: SupportNote = { at: core.clock(), by, text: cleanText(text, 500) };
      const id = key.slice(0, 200);
      const notes = await core.store.tx(async (tx) => {
        const cur = await tx.get<MetaDoc<SupportNote[]>>("meta", id);
        const next = [...(cur?.value ?? []), note].slice(-MAX_NOTES);
        await tx.set<MetaDoc<SupportNote[]>>("meta", { id, value: next, updatedAt: core.clock() });
        return next;
      });
      return notes.slice().reverse();
    };
    const readNotes = async (key: string) => ((await core.store.get<MetaDoc<SupportNote[]>>("meta", key.slice(0, 200)))?.value ?? []).slice().reverse();
    const noteBody = z.object({ text: z.string().trim().min(2).max(500) });
    const revealBody = z.object({ what: z.enum(["phone", "email"]), reason: z.string().trim().min(5).max(200) });

    // ---- One person (customer or worker account) ----
    app.get("/admin/users/:id/support", async (req) => {
      const adm = h.admin(req, "admin");
      const id = h.idParam(req);
      const u = await core.store.get<UserDoc>("users", id);
      if (!u) bad("Person not found.", 404);
      const [bookings, payments, flag, notes] = await Promise.all([
        core.store.query<BookingDoc>("bookings", { where: [["customerId", "==", id]], orderBy: ["createdAt", "desc"], limit: 20 }),
        core.store.query<PaymentDoc>("payments", { where: [["userId", "==", id]], orderBy: ["at", "desc"], limit: 20 }),
        core.store.get<FraudFlag>("fraudFlags", id),
        readNotes(`unotes_${id}`),
      ]);
      await core.audit(adm.label ?? "admin", `Opened the support view of ${u!.name || u!.email} (${id})`).catch(() => undefined);
      return {
        person: {
          id, name: u!.name, status: u!.status, city: u!.city, locality: u!.locality, joinedAt: u!.createdAt, verified: u!.verified,
          roleLabel: u!.roleLabel, workerId: u!.workerId, phone: maskPhone(u!.phone), email: maskEmail(u!.email), teamNote: u!.note,
          acceptedTermsAt: u!.acceptedTermsAt ?? "", referralCredit: u!.referralCredit,
        },
        bookings: bookings.map((b) => ({ id: b.id, service: b.service, provider: b.provider, status: b.status, total: b.total, date: b.date, createdAt: b.createdAt })),
        payments: payments.map((p) => ({ id: p.id, kind: p.kind, label: p.label, amount: p.amount, status: p.status, method: p.method, at: p.at, ref: p.ref })),
        fraud: flag ? { level: flag.level, score: flag.score, reasons: flag.reasons, status: flag.status } : null,
        notes,
      };
    });
    app.post("/admin/users/:id/reveal-contact", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(revealBody, req.body);
      const u = await core.store.get<UserDoc>("users", h.idParam(req));
      if (!u) bad("Person not found.", 404);
      const value = b.what === "phone" ? u!.phone : u!.email;
      if (!value) bad("Nothing on file.", 404);
      await core.audit(adm.label ?? "admin", `Revealed the ${b.what} of ${u!.name || u!.email} (${u!.id}). Reason: ${cleanText(b.reason, 200)}`);
      return { value };
    });
    app.post("/admin/users/:id/notes", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(noteBody, req.body);
      const id = h.idParam(req);
      if (!(await core.store.get<UserDoc>("users", id))) bad("Person not found.", 404);
      return { notes: await addNote(`unotes_${id}`, adm.label ?? "admin", b.text) };
    });

    // ---- One worker ----
    const loadWorker = async (id: string) => {
      const w = await core.store.get<WorkerDoc>("workers", id);
      if (!w) bad("Worker not found.", 404);
      return w!;
    };
    app.get("/admin/workers/:id/support", async (req) => {
      const adm = h.admin(req, "admin");
      const w = await loadWorker(h.idParam(req));
      const [owner, bookings, payouts, verification, notes] = await Promise.all([
        core.store.get<UserDoc>("users", w.ownerId),
        core.store.query<BookingDoc>("bookings", { where: [["workerId", "==", w.id]], orderBy: ["updatedAt", "desc"], limit: 25 }),
        core.store.query<PayoutDoc>("payouts", { where: [["userId", "==", w.ownerId]], orderBy: ["requestedAt", "desc"], limit: 10 }),
        core.store.get<VerificationDoc>("verifications", w.ownerId),
        readNotes(`wnotes_${w.id}`),
      ]);
      const byStatus: Record<string, number> = {};
      for (const b of bookings) byStatus[b.status] = (byStatus[b.status] ?? 0) + 1;
      await core.audit(adm.label ?? "admin", `Opened the support view of worker ${w.name} (${w.id})`).catch(() => undefined);
      return {
        worker: {
          id: w.id, ownerId: w.ownerId, name: w.name, trade: w.trade, headline: w.headline, city: w.city, area: w.area,
          status: w.status, reason: w.reason, verified: w.verified, accepting: w.accepting, createdAt: w.createdAt,
          plan: w.plan ?? "", planLeft: w.planLeft ?? 0, proUntil: w.proUntil, leadCredits: w.leadCredits,
          rating: w.rating, reviews: w.reviews, jobsDone: w.jobsDone, failedJobs: w.failedJobs ?? 0, noShows: w.noShows ?? 0,
          jobPrices: w.jobPrices ?? {}, dayRate: w.dayRate, workingDays: w.workingDays, hours: w.hours,
          photo: w.photo ?? "", portfolioCount: (w.portfolio ?? []).length,
        },
        contact: { accountPhone: maskPhone(owner?.phone), listedPhone: maskPhone(w.contact?.phone), email: maskEmail(owner?.email) },
        wallet: { balance: owner?.wallet ?? 0, payouts: payouts.map((p) => ({ id: p.id, amount: p.amount, fee: p.fee, net: p.net, status: p.status, requestedAt: p.requestedAt, upi: maskUpi(p.upi), note: p.note })) },
        bookings: bookings.map((b) => ({ id: b.id, service: b.service, customer: b.customerName, status: b.status, total: b.total, visitCharge: b.advance, released: (b as { released?: number }).released ?? 0, updatedAt: b.updatedAt })),
        bookingsByStatus: byStatus,
        verification: verification ? { id: verification.id, status: verification.status, idType: verification.idType, idLast4: verification.idLast4, tries: verification.tries, submittedAt: verification.submittedAt, decidedAt: verification.decidedAt } : null,
        notes,
        canAdjustCredits: adm.role === "owner",
        canChangePhone: adm.role === "owner",
      };
    });
    // The work photos are fetched only when staff ask, because they are large.
    app.get("/admin/workers/:id/photos", async (req) => {
      h.admin(req, "admin");
      const w = await loadWorker(h.idParam(req));
      return { photo: w.photo ?? "", portfolio: w.portfolio ?? [] };
    });
    app.post("/admin/workers/:id/reveal-contact", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(z.object({ what: z.enum(["accountPhone", "listedPhone", "email"]), reason: z.string().trim().min(5).max(200) }), req.body);
      const w = await loadWorker(h.idParam(req));
      const owner = await core.store.get<UserDoc>("users", w.ownerId);
      const value = b.what === "accountPhone" ? owner?.phone : b.what === "listedPhone" ? w.contact?.phone : owner?.email;
      if (!value) bad("Nothing on file.", 404);
      await core.audit(adm.label ?? "admin", `Revealed the worker ${b.what} of ${w.name} (${w.id}). Reason: ${cleanText(b.reason, 200)}`);
      return { value };
    });
    app.post("/admin/workers/:id/notes", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(noteBody, req.body);
      const w = await loadWorker(h.idParam(req));
      return { notes: await addNote(`wnotes_${w.id}`, adm.label ?? "admin", b.text) };
    });
    app.patch("/admin/workers/:id/pricing-hours", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(
        z.object({
          jobPrices: z.record(z.string().regex(SLUG).max(80), z.number().int().min(1).max(100_000)).refine((p) => Object.keys(p).length <= 4, "Enter prices for up to four work types.").optional(),
          workingDays: z.string().trim().min(1).max(40).optional(),
          hours: z.string().trim().min(1).max(40).optional(),
          reason: reasonField,
        }).strict().refine((v) => v.jobPrices !== undefined || v.workingDays !== undefined || v.hours !== undefined, "Change at least one field."),
        req.body,
      );
      const w = await loadWorker(h.idParam(req));
      const { reason, ...change } = b;
      return { ok: true, ...(await core.staffEditWorker(w.id, change, reason, adm.userId, adm.label ?? "admin")) };
    });
    app.post("/admin/workers/:id/remove-photo", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(
        z.object({ target: z.enum(["photo", "portfolio"]), index: z.number().int().min(0).max(60).optional(), reason: reasonField })
          .refine((v) => v.target === "photo" || v.index !== undefined, "Say which work photo to remove."),
        req.body,
      );
      const w = await loadWorker(h.idParam(req));
      const change = b.target === "photo" ? { removePhoto: true } : { removePortfolioAt: b.index as number };
      return { ok: true, ...(await core.staffEditWorker(w.id, change, b.reason, adm.userId, adm.label ?? "admin")) };
    });
    // Lead credits are something a worker paid for, so only the owner role may add or take back, always with a reason.
    app.post("/admin/workers/:id/lead-credits", async (req) => {
      const adm = h.admin(req, "owner");
      const b = h.parse(z.object({ delta: z.number().int().min(-50).max(50).refine((n) => n !== 0, "Choose how many to add or remove."), reason: reasonField }), req.body);
      const w = await loadWorker(h.idParam(req));
      return { ok: true, ...(await core.staffEditWorker(w.id, { leadCreditsDelta: b.delta }, b.reason, adm.userId, adm.label ?? "admin")) };
    });

    // A payment that no booking uses can be sent back. Owners only, with a reason; the payment must really be captured
    // at Razorpay and belong to this booking's order. The core method refuses a payment that pays for its booking.
    app.post("/admin/payments/refund-stray", async (req) => {
      const adm = h.admin(req, "owner");
      const b = h.parse(z.object({ bookingId: z.string().trim().min(1).max(120), paymentId: z.string().trim().min(4).max(120), reason: reasonField }), req.body);
      return { ok: true, ...(await core.staffRefundStray(adm.label ?? "admin", b)) };
    });

    // Owners only. Changes the number customers reach the worker on, or the number on the worker's account.
    app.post("/admin/workers/:id/change-phone", async (req) => {
      const adm = h.admin(req, "owner");
      const b = h.parse(
        z.object({ target: z.enum(["listedPhone", "accountPhone"]), phone: z.string().trim().max(20), confirmPhone: z.string().trim().max(20), reason: reasonField })
          .refine((v) => v.phone.replace(/\D/g, "").slice(-10) === v.confirmPhone.replace(/\D/g, "").slice(-10), "The two numbers do not match."),
        req.body,
      );
      const w = await loadWorker(h.idParam(req));
      return core.staffChangeWorkerPhone(w.id, b.target, b.phone, b.reason, adm.userId, adm.label ?? "admin");
    });

    app.post("/admin/payments/recheck", async (req) => {
      const adm = h.admin(req, "admin");
      const body = h.parse(
        z.object({ bookingId: z.string().trim().max(120).optional(), paymentId: z.string().trim().max(120).optional() }).refine((v) => v.bookingId || v.paymentId, "Give a booking or a payment id."),
        req.body,
      );
      // Only an owner is offered the refund button for a payment that no booking uses.
      return { ...(await core.recheckPayment(adm.label ?? "admin", body)), canRefund: adm.role === "owner" };
    });
  },
};
