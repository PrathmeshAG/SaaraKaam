// Deleting an account, and downloading your own data (the rights people have under India's DPDP Act).
//  - A customer can delete as soon as nothing is open: no booking waiting, being paid, being done or disputed,
//    and no refund still on its way.
//  - A worker's request goes to staff first. Staff check the profile has no open work, complaint or report, then approve.
// Bookings and payments are kept without the person's name, because tax and accounting law makes us keep them.
import { z } from "zod";
import type { Core } from "../core.js";
import type { BookingDoc, PaymentDoc, PayoutDoc, UserDoc, WorkerDoc } from "../domain/docs.js";
import type { ListingDoc } from "../domain/jobs.js";
import type { ReportDoc } from "../domain/social.js";
import { bad } from "../errors.js";
import { pruneMedia } from "../media.js";
import type { Module } from "./index.js";

export type DeletionDoc = {
  id: string; // the person's id
  name: string;
  email: string;
  status: "Pending review" | "Rejected" | "Done" | "pending deletion" | "restored" | "purged";
  role?: "customer" | "worker";
  deletedAt?: string;
  purgeAt?: string;
  purgedAt?: string;
  requestedAt: string;
  decidedAt: string;
  decidedBy: string;
  note: string;
};
const OPEN = ["Awaiting payment", "Requested", "Confirmed", "Quote sent", "In progress", "Awaiting confirmation", "Disputed"];
const GONE = "Deleted user";
let coreRef: Core;

/** Everything that stops this person from leaving right now, in plain words. */
export async function blockersFor(core: Core, u: UserDoc, forAdmin = false): Promise<string[]> {
  const out: string[] = [];
  const [mine, theirs, pays, payouts] = await Promise.all([
    core.store.query<BookingDoc>("bookings", { where: [["customerId", "==", u.id]], orderBy: ["updatedAt", "desc"], limit: 100 }),
    u.workerId ? core.store.query<BookingDoc>("bookings", { where: [["workerOwnerId", "==", u.id]], orderBy: ["updatedAt", "desc"], limit: 100 }) : Promise.resolve([] as BookingDoc[]),
    core.store.query<PaymentDoc>("payments", { where: [["userId", "==", u.id], ["status", "==", "Refund pending"]], limit: 5 }),
    u.workerId ? core.store.query<PayoutDoc>("payouts", { where: [["userId", "==", u.id], ["status", "==", "Requested"]], limit: 5 }) : Promise.resolve([] as PayoutDoc[]),
  ]);
  const open = mine.filter((b) => OPEN.includes(b.status));
  if (open.length) out.push(`${open.length} booking${open.length > 1 ? "s are" : " is"} still open. Finish or cancel ${open.length > 1 ? "them" : "it"} and let any payment settle first.`);
  const work = theirs.filter((b) => OPEN.includes(b.status));
  if (work.length) out.push(`${work.length} customer booking${work.length > 1 ? "s are" : " is"} still open on your worker profile.`);
  if (pays.length) out.push("A refund to you is still on its way. Wait until it reaches your account.");
  if (payouts.length) out.push("A withdrawal is waiting for staff to pay it.");
  if (u.workerId && (u.wallet ?? 0) > 0) out.push(`Your wallet still has ₹${Math.floor(u.wallet ?? 0)}. Withdraw it first (or ask support if it is below the minimum).`);
  if (forAdmin && u.workerId) {
    const reports = await core.store.query<ReportDoc>("reports", { where: [["targetId", "in", [u.workerId, u.id]]], limit: 20 });
    if (reports.some((r) => r.status === "Open" || r.status === "Investigating")) out.push("There is an open report about this profile.");
  }
  return out;
}

export async function performDelete(core: Core, u: UserDoc): Promise<void> {
  const store = core.store;
  const at = core.clock();
  // Cleanup is deliberately fail-fast. Keep the original account identity until every
  // dependent record is handled, so the caller can retry safely after a partial failure.
  if (u.workerId) {
    const w = await store.get<WorkerDoc>("workers", u.workerId);
    if (w) core.workers.upsert({ ...w, status: "Suspended" });
    await store.delete("workers", u.workerId);
  }
  await store.delete("businesses", u.id);
  void pruneMedia(u.id, [], Date.now() + 24 * 60 * 60 * 1000); // an account that is deleted keeps no photos or recordings
  await store.delete("verifications", u.id);
  await store.delete("verificationImages", u.id);
  await store.delete("saved", u.id);
  await store.delete("resumeFiles", u.id);

  // Drain paginated-by-requery collections and fail rather than silently leaving records behind.
  for (let pass = 0; pass < 100; pass += 1) {
    const rows = await store.query<{ id: string }>("notifications", { where: [["userId", "==", u.id]], limit: 100 });
    if (!rows.length) break;
    await Promise.all(rows.map((n) => store.delete("notifications", n.id)));
    if (pass === 99) throw new Error("Account deletion could not finish clearing notifications.");
  }

  const listings = await store.query<ListingDoc>("listings", { where: [["ownerId", "==", u.id]], limit: 500 });
  await Promise.all(listings.map((l) => store.update("listings", l.id, { status: "Closed", owner: GONE })));
  const apps = await store.query<{ id: string }>("applications", { where: [["applicantId", "==", u.id]], limit: 500 });
  await Promise.all(apps.map((a) => store.delete("applications", a.id)));
  const conversations = await store.query<{ id: string; members: string[]; names: string[] }>("conversations", { where: [["members", "array-contains", u.id]], limit: 500 });
  await Promise.all(conversations.map((chat) => store.update("conversations", chat.id, { names: chat.names.map((n, i) => (chat.members[i] === u.id ? GONE : n)) })));
  const reviews = await store.query<{ id: string }>("shopReviews", { where: [["userId", "==", u.id]], limit: 500 });
  await Promise.all(reviews.map((review) => store.update("shopReviews", review.id, { name: GONE })));
  const [customerBookings, workerBookings] = await Promise.all([
    store.query<BookingDoc>("bookings", { where: [["customerId", "==", u.id]], limit: 500 }),
    u.workerId ? store.query<BookingDoc>("bookings", { where: [["workerOwnerId", "==", u.id]], limit: 500 }) : Promise.resolve([] as BookingDoc[]),
  ]);
  await Promise.all(customerBookings.map((b) => store.update("bookings", b.id, { customerName: GONE, customerPhone: "", address: "", mapsUrl: "", lat: 0, lng: 0, contactName: "", contactPhone: "" })));
  await Promise.all(workerBookings.map((b) => store.update("bookings", b.id, { workerName: GONE, workerPhone: "" })));

  // Remove the identity-provider account only after dependent records are clean.
  if (u.authUid && !u.authUid.startsWith("dev:") && core.removeAuthUser) await core.removeAuthUser(u.authUid);
  await store.set<UserDoc>("users", {
    id: u.id, email: `deleted-${u.id}@deleted.invalid`, authUid: `deleted:${u.id}`, phone: "", name: GONE, city: "", locality: "",
    status: "Deleted", workerId: "", referralCode: "", referralCredit: 0, referralApplied: "", referralRewarded: true, invited: [],
    verified: false, roleLabel: "", note: "", createdAt: u.createdAt, updatedAt: at, rev: Date.now(), wallet: 0,
  });
  core.dropUser(u.id);
  await core.audit("system", `Account deleted: ${u.id}`);
  core.touch([u.id]);
}

export const accountModule: Module = {
  name: "account",
  register(app, core, h) {
    coreRef = core;
    const store = core.store;
    app.get("/me/delete-check", async (req) => {
      const a = await h.user(req);
      const u = await core.mustUser(a.userId);
      const blockers = await blockersFor(core, u);
      const pending = await store.get<DeletionDoc>("deletions", u.id);
      return { blockers, canRequest: blockers.length === 0, needsReview: Boolean(u.workerId), pending: pending?.status === "Pending review", rejectedNote: pending?.status === "Rejected" ? pending.note : "" };
    });
    app.post("/me/delete", async (req) => {
      const a = await h.user(req);
      h.parse(z.object({ confirm: z.literal("DELETE") }), req.body);
      const u = await core.mustUser(a.userId);
      const blockers = await blockersFor(core, u);
      if (blockers.length) return bad(`You cannot delete your account yet. ${blockers.join(" ")}`, 409);
      if (!u.workerId) {
        await performDelete(core, u);
        return { deleted: true };
      }
      const prev = await store.get<DeletionDoc>("deletions", u.id);
      if (prev?.status === "Pending review") return { deleted: false, pending: true };
      await store.set<DeletionDoc>("deletions", { id: u.id, name: u.name, email: u.email, status: "Pending review", requestedAt: core.clock(), decidedAt: "", decidedBy: "", note: "" });
      // Stop new customers while staff check.
      const w = await store.get<WorkerDoc>("workers", u.workerId);
      if (w) {
        const next = { ...w, accepting: false, updatedAt: core.clock() };
        await store.set("workers", next);
        core.workers.upsert(next);
      }
      await core.notify(u.id, { userId: u.id, kind: "admin", title: "Deletion request received", text: "Staff will check your profile for open work and reply within 2 working days.", to: "/settings" });
      await core.touch([u.id]);
      return { deleted: false, pending: true };
    });

    app.post("/admin/deletions/:id/decide", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(z.object({ decision: z.enum(["approve", "reject"]), note: z.string().max(200).default("") }), req.body);
      const d = await store.get<DeletionDoc>("deletions", h.idParam(req));
      if (!d || d.status !== "Pending review") return bad("There is no waiting request.", 404);
      const u = await store.get<UserDoc>("users", d.id);
      if (!u) return bad("Person not found.", 404);
      if (b.decision === "approve") {
        const blockers = await blockersFor(core, u, true);
        if (blockers.length) return bad(`Cannot approve yet: ${blockers.join(" ")}`, 409);
        await performDelete(core, u);
        await store.set<DeletionDoc>("deletions", { ...d, name: GONE, email: "", status: "Done", decidedAt: core.clock(), decidedBy: adm.label ?? "admin", note: b.note });
        await core.audit(adm.label ?? "admin", `Approved account deletion of ${d.name}`);
      } else {
        if (b.note.trim().length < 3) return bad("Write the reason for the worker.");
        await store.set<DeletionDoc>("deletions", { ...d, status: "Rejected", decidedAt: core.clock(), decidedBy: adm.label ?? "admin", note: b.note });
        await core.audit(adm.label ?? "admin", `Rejected account deletion of ${d.name}: ${b.note}`);
        await core.notify(u.id, { userId: u.id, kind: "admin", title: "Deletion request not approved", text: b.note, to: "/settings" });
        await core.touch([u.id]);
      }
      return { ok: true };
    });

    // The person's own data, as one file (DPDP right to access).
    app.get("/me/export", async (req, reply) => {
      const a = await h.user(req);
      const u = await core.mustUser(a.userId);
      const [bookings, workerBookings, payments, apps, worker] = await Promise.all([
        store.query<BookingDoc>("bookings", { where: [["customerId", "==", u.id]], limit: 500 }),
        u.workerId ? store.query<BookingDoc>("bookings", { where: [["workerOwnerId", "==", u.id]], limit: 500 }) : Promise.resolve([]),
        store.query<PaymentDoc>("payments", { where: [["userId", "==", u.id]], limit: 500 }),
        store.query("applications", { where: [["applicantId", "==", u.id]], limit: 200 }),
        u.workerId ? store.get<WorkerDoc>("workers", u.workerId) : Promise.resolve(undefined),
      ]);
      const { pushSubs: _p, authUid: _a, note: _n, rev: _r, ...profile } = u;
      void reply.header("content-disposition", 'attachment; filename="my-saarakaam-data.json"');
      return { exportedAt: core.clock(), profile, worker: worker ?? null, bookingsAsCustomer: bookings, bookingsAsWorker: workerBookings.map((b) => ({ ...b, visitCode: "" })), payments, applications: apps };
    });
  },
  async adminSnapshot() {
    return { deletions: await coreRef.store.query<DeletionDoc>("deletions", { orderBy: ["requestedAt", "desc"], limit: 100 }) };
  },
  adminCollections: ["deletions"],
};
