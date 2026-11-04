// Manual ID check for workers. The worker says which ID they hold and its last 4 digits; staff check the
// real document outside the app (a video call, for example) and then approve or reject. No ID number or photo
// is stored. The "ID verified" badge appears only after staff approve.
import { z } from "zod";
import type { Core } from "../core.js";
import type { WorkerDoc } from "../domain/docs.js";
import { bad } from "../errors.js";
import { cleanText } from "../shared/contact.js";
import type { Module } from "./index.js";

export type VerificationDoc = {
  /** The worker's account id (one check per person). */
  id: string;
  workerId: string;
  workerName: string;
  idType: "Aadhaar" | "PAN" | "Voter ID" | "Driving licence" | "Passport";
  idLast4: string;
  nameOnId: string;
  status: "Submitted" | "Approved" | "Rejected";
  note: string;
  tries: number;
  submittedAt: string;
  decidedAt: string;
  decidedBy: string;
  /** Admin who revealed the details (audit trail). */
  openedBy: string;
  openedAt: string;
};
const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const MAX_TRIES = 5;
let coreRef: Core;

export const verificationModule: Module = {
  name: "verification",

  register(app, core, h) {
    coreRef = core;
    const store = core.store;
    app.post("/me/verification", async (req) => {
      const a = await h.user(req);
      const b = h.parse(
        z.object({
          idType: z.enum(["Aadhaar", "PAN", "Voter ID", "Driving licence", "Passport"]),
          idLast4: z.string().regex(/^[0-9A-Za-z]{4}$/, "Enter the last 4 characters of the ID."),
          nameOnId: z.string().min(2).max(80),
        }),
        req.body,
      );
      const u = await core.mustUser(a.userId);
      if (!u.workerId) bad("Create your worker profile first.", 409);
      const w = await store.get<WorkerDoc>("workers", u.workerId);
      if (!w) bad("Create your worker profile first.", 409);
      if (w!.verified) bad("You are already ID verified.", 409);
      const prev = await store.get<VerificationDoc>("verifications", a.userId);
      if (prev?.status === "Submitted") bad("Your ID is already being checked. We will contact you.", 409);
      if (prev?.status === "Approved") bad("Your ID is already approved.", 409);
      if (norm(b.nameOnId) !== norm(w!.name)) bad(`Name on the ID must be exactly your profile name: ${w!.name}.`, 400);
      if ((prev?.tries ?? 0) >= MAX_TRIES) bad("Too many tries. Contact support.", 429);
      const doc: VerificationDoc = {
        id: a.userId, workerId: w!.id, workerName: w!.name, idType: b.idType, idLast4: b.idLast4.toUpperCase(),
        nameOnId: cleanText(b.nameOnId, 80), status: "Submitted", note: "", tries: (prev?.tries ?? 0) + 1,
        submittedAt: core.clock(), decidedAt: "", decidedBy: "", openedBy: "", openedAt: "",
      };
      await store.set("verifications", doc);
      await core.notify(a.userId, { userId: a.userId, kind: "worker", title: "ID check requested", text: "We will call you on your profile number to check your ID. Keep it ready.", to: "/worker" });
      await core.touch([a.userId]);
      return { verification: pub(doc) };
    });

    app.post("/admin/verifications/:id/open", async (req) => {
      const adm = h.admin(req);
      const v = await store.get<VerificationDoc>("verifications", h.idParam(req));
      if (!v) bad("ID check not found.", 404);
      const label = adm.label ?? "admin";
      if (!v!.openedBy) {
        await store.update("verifications", v!.id, { openedBy: label, openedAt: core.clock() });
        await core.audit(label, `Opened ID details of ${v!.workerName}`);
      }
      const w = await store.get<WorkerDoc>("workers", v!.workerId);
      const bookings = await store.query<{ id: string; status: string }>("bookings", { where: [["workerId", "==", v!.workerId]], limit: 500 });
      const by: Record<string, number> = {};
      for (const x of bookings) by[x.status] = (by[x.status] ?? 0) + 1;
      return {
        details: { idType: v!.idType, idLast4: v!.idLast4, nameOnId: v!.nameOnId, phone: w?.contact.phone ?? "", nameMatches: norm(v!.nameOnId) === norm(w?.name ?? v!.workerName) },
        worker: w ? { name: w.name, trade: w.trade, city: w.city, area: w.area, rating: w.rating, reviews: w.reviews, jobsDone: w.jobsDone, since: w.createdAt, status: w.status, bookings: bookings.length, byStatus: by } : null,
      };
    });

    app.post("/admin/verifications/:id/decide", async (req) => {
      const adm = h.admin(req);
      const b = h.parse(z.object({ decision: z.enum(["approve", "reject"]), note: z.string().max(200).default("") }), req.body);
      const v = await store.get<VerificationDoc>("verifications", h.idParam(req));
      if (!v) bad("ID check not found.", 404);
      if (v!.status === "Submitted" && !v!.openedBy) bad("Open and review the details first.", 409);
      if (v!.status !== "Submitted") bad("This check was already decided.", 409);
      if (b.decision === "reject" && cleanText(b.note, 200).length < 3) bad("Write the reason so the worker knows what to fix.");
      const status = b.decision === "approve" ? "Approved" : "Rejected";
      await store.update("verifications", v!.id, { status, note: cleanText(b.note, 200), decidedAt: core.clock(), decidedBy: adm.label ?? "admin" });
      if (status === "Approved") await core.setWorkerVerified(v!.workerId, true, adm.label ?? "admin");
      else await core.audit(adm.label ?? "admin", `ID check for ${v!.workerName} rejected`);
      await core.notify(v!.id, { userId: v!.id, kind: "worker", title: status === "Approved" ? "You are ID verified" : "ID check not approved", text: status === "Approved" ? "The verified badge now shows on your profile." : cleanText(b.note, 120), to: "/worker" });
      await core.touch([v!.id]);
      return { ok: true };
    });
  },

  async snapshot(userId) {
    const v = await coreRef.store.get<VerificationDoc>("verifications", userId);
    return { verification: v ? pub(v) : null };
  },

  adminCollections: ["verifications"] as const,
  async adminSnapshot() {
    const rows = await coreRef.store.query<VerificationDoc>("verifications", { orderBy: ["submittedAt", "desc"], limit: 100 });
    // Sensitive details are not sent here; staff reveal them with /admin/verifications/:id/open.
    return { verifications: rows.map((r) => ({ id: r.id, workerId: r.workerId, workerName: r.workerName, idType: r.idType, status: r.status, note: r.note, tries: r.tries, submittedAt: r.submittedAt, decidedAt: r.decidedAt, decidedBy: r.decidedBy, openedBy: r.openedBy ?? "" })) };
  },
};

const pub = (v: VerificationDoc) => ({
  idType: v.idType, idLast4: v.idLast4, nameOnId: v.nameOnId, status: v.status, note: v.note, submittedAt: v.submittedAt, decidedAt: v.decidedAt, decidedBy: v.decidedBy,
});
