// Manual ID check for workers. The worker says which ID they hold and its last 4 digits; staff check the
// real document outside the app (a video call, for example) and then approve or reject. No ID number or photo
// is stored. The "ID verified" badge appears only after staff approve.
import { z } from "zod";
import type { Core } from "../core.js";
import type { WorkerDoc } from "../domain/docs.js";
import type { BusinessDoc } from "../domain/jobs.js";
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
export type BusinessVerificationDoc = {
  id: string;
  businessId: string;
  businessName: string;
  proofType: "GSTIN" | "Shop licence" | "Udyam" | "Trade licence" | "Other";
  proofLast4: string;
  legalName: string;
  status: "Submitted" | "Approved" | "Rejected";
  note: string;
  tries: number;
  submittedAt: string;
  decidedAt: string;
  decidedBy: string;
  openedBy: string;
  openedAt: string;
};
const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const sameName = (a: string, b: string) => norm(a) === norm(b);
const MAX_TRIES = 5;
let coreRef: Core;

/** The ID a worker gives: which ID, its last 4 characters, and the name printed on it. No number or photo is stored. */
export const govIdBody = z.object({
  idType: z.enum(["Aadhaar", "PAN", "Voter ID", "Driving licence", "Passport"]),
  idLast4: z.string().regex(/^[0-9A-Za-z]{4}$/, "Enter the last 4 characters of the ID."),
  nameOnId: z.string().min(2).max(80),
});
export type GovId = z.infer<typeof govIdBody>;
export const ID_LOCKED = "Your government ID is already on file and cannot be changed here. Please contact support.";

/** Puts a worker's ID in the queue for the team. The \"ID verified\" badge still waits for the team's approval. */
export async function submitWorkerId(core: Core, userId: string, worker: { id: string; name: string }, id: GovId): Promise<void> {
  const doc: VerificationDoc = {
    id: userId, workerId: worker.id, workerName: worker.name, idType: id.idType, idLast4: id.idLast4.toUpperCase(),
    nameOnId: cleanText(id.nameOnId, 80), status: "Submitted", note: "", tries: 1,
    submittedAt: core.clock(), decidedAt: "", decidedBy: "", openedBy: "", openedAt: "",
  };
  await core.store.set("verifications", doc);
  void core.tellStaff("ID check submitted", `${worker.name} sent an ID for checking.`, "/admin/workers").catch(() => undefined);
  await core.notify(userId, { userId, kind: "worker", title: "ID received", text: "Our team will check your ID and call you on your profile number. Keep it ready. Your profile can be seen by customers once it is approved.", to: "/worker" });
}

export const verificationModule: Module = {
  name: "verification",

  register(app, core, h) {
    coreRef = core;
    const store = core.store;
    const businessProof = z.object({
      proofType: z.enum(["GSTIN", "Shop licence", "Udyam", "Trade licence", "Other"]),
      proofLast4: z.string().regex(/^[0-9A-Za-z]{4}$/, "Enter only the last 4 characters of the proof number."),
      legalName: z.string().min(2).max(100),
    });
    app.get("/me/business-verification", async (req) => {
      const a = await h.user(req);
      const v = await store.get<BusinessVerificationDoc>("businessVerifications", a.userId);
      return { verification: v ? {
        proofType: v.proofType, status: v.status, note: v.note, submittedAt: v.submittedAt,
        decidedAt: v.decidedAt, decidedBy: v.decidedBy,
      } : null };
    });
    app.post("/me/business-verification", async (req) => {
      const a = await h.user(req);
      const b = h.parse(businessProof, req.body);
      const business = await store.get<BusinessDoc>("businesses", a.userId);
      if (!business || !business.name.trim()) bad("Create your business profile first.", 409);
      if (business!.verified) bad("This business is already verified.", 409);
      const prev = await store.get<BusinessVerificationDoc>("businessVerifications", a.userId);
      if (prev?.status === "Submitted") bad("Your business verification is already under review.", 409);
      if (prev?.status === "Approved") bad("This business is already verified.", 409);
      // A registered legal name can differ from a shop's trading name; staff compare both during review.
      if ((prev?.tries ?? 0) >= MAX_TRIES) bad("Too many attempts. Contact support.", 429);
      const at = core.clock();
      const doc: BusinessVerificationDoc = {
        id: a.userId, businessId: a.userId, businessName: cleanText(business!.name, 80),
        proofType: b.proofType, proofLast4: b.proofLast4.toUpperCase(), legalName: cleanText(b.legalName, 100),
        status: "Submitted", note: "", tries: (prev?.tries ?? 0) + 1, submittedAt: at,
        decidedAt: "", decidedBy: "", openedBy: "", openedAt: "",
      };
      await store.set("businessVerifications", doc);
      await core.notify(a.userId, { userId: a.userId, kind: "job", title: "Business verification submitted",
        text: "Our team will manually check your business details. Your first job post stays free while the review is pending.",
        to: "/business" });
      await core.touch([a.userId]);
      return { verification: { proofType: doc.proofType, status: doc.status, submittedAt: doc.submittedAt, note: "" } };
    });
    app.get("/admin/business-verifications", async (req) => {
      h.admin(req);
      const rows = await store.query<BusinessVerificationDoc>("businessVerifications", {
        orderBy: ["submittedAt", "desc"], limit: 100,
      });
      return { businessVerifications: rows.map((v) => ({
        id: v.id, businessName: v.businessName, proofType: v.proofType, status: v.status,
        note: v.note, tries: v.tries, submittedAt: v.submittedAt, decidedAt: v.decidedAt,
      })) };
    });
    app.get("/admin/verifications", async (req) => {
      h.admin(req);
      const rows = await store.query<VerificationDoc>("verifications", {
        orderBy: ["submittedAt", "desc"], limit: 100,
      });
      return { verifications: rows.map((v) => ({
        id: v.id, workerName: v.workerName, idType: v.idType, status: v.status,
        note: v.note, tries: v.tries, submittedAt: v.submittedAt, decidedAt: v.decidedAt,
      })) };
    });

    app.post("/admin/business-verifications/:id/open", async (req) => {
      const adm = h.admin(req);
      const v = await store.get<BusinessVerificationDoc>("businessVerifications", h.idParam(req));
      if (!v) bad("Business verification not found.", 404);
      const label = adm.label ?? "admin";
      if (!v!.openedBy) {
        await store.update("businessVerifications", v!.id, { openedBy: label, openedAt: core.clock() });
        await core.audit(label, `Opened business proof details for ${v!.businessName}`);
      }
      const business = await store.get<BusinessDoc>("businesses", v!.businessId);
      return { details: {
        businessName: v!.businessName, legalName: v!.legalName, proofType: v!.proofType,
        proofLast4: v!.proofLast4, city: business?.city ?? "", locality: business?.locality ?? "",
        address: business?.address ?? "",
      } };
    });
    app.post("/admin/business-verifications/:id/decide", async (req) => {
      const adm = h.admin(req);
      const b = h.parse(z.object({ decision: z.enum(["approve", "reject"]), note: z.string().max(200).default("") }), req.body);
      const v = await store.get<BusinessVerificationDoc>("businessVerifications", h.idParam(req));
      if (!v) bad("Business verification not found.", 404);
      if (v!.status === "Submitted" && !v!.openedBy) bad("Open and review the business details first.", 409);
      if (v!.status !== "Submitted") bad("This verification was already decided.", 409);
      if (b.decision === "reject" && cleanText(b.note, 200).length < 3) bad("Write the reason so the business knows what to fix.");
      const status = b.decision === "approve" ? "Approved" : "Rejected";
      const note = cleanText(b.note, 200);
      await store.update("businessVerifications", v!.id, {
        status, note, decidedAt: core.clock(), decidedBy: adm.label ?? "admin",
      });
      await store.update("businesses", v!.businessId, { verified: status === "Approved" });
      // Show or hide the "Verified business" tag on this business's jobs.
      for (const l of await store.query<{ id: string }>("listings", { where: [["ownerId", "==", v!.businessId], ["kind", "==", "Job"]], limit: 50 }))
        await store.update("listings", l.id, { employerVerified: status === "Approved" });
      await core.audit(adm.label ?? "admin", `Business ${v!.businessName} ${status.toLowerCase()}`);
      await core.notify(v!.businessId, { userId: v!.businessId, kind: "job",
        title: status === "Approved" ? "Business verified" : "Business verification needs attention",
        text: status === "Approved" ? "Your business can now publish eligible jobs." : note,
        to: "/business" });
      await core.touch([v!.businessId]);
      core.invalidateAdmin();
      return { ok: true, status };
    });

    app.post("/me/verification", async (req) => {
      const a = await h.user(req);
      const b = h.parse(govIdBody, req.body);
      const u = await core.mustUser(a.userId);
      if (!u.workerId) bad("Create your worker profile first.", 409);
      const w = await store.get<WorkerDoc>("workers", u.workerId);
      if (!w) bad("Create your worker profile first.", 409);
      if (w!.verified) bad("You are already ID verified.", 409);
      // One ID per worker. Once it is on file (waiting, approved or turned down) only support can change it.
      const prev = await store.get<VerificationDoc>("verifications", a.userId);
      if (prev) bad(ID_LOCKED, 409);
      if (!sameName(b.nameOnId, w!.name)) bad(`Name on the ID must be exactly your profile name: ${w!.name}.`, 400);
      await submitWorkerId(core, a.userId, w!, b);
      await core.touch([a.userId]);
      const saved = await store.get<VerificationDoc>("verifications", a.userId);
      return { verification: pub(saved!) };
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

    // Support only: clears a worker's ID on file so they can give a corrected one (a typo, a wrong ID type).
    app.post("/admin/verifications/:id/reset", async (req) => {
      const adm = h.admin(req);
      const v = await store.get<VerificationDoc>("verifications", h.idParam(req));
      if (!v) bad("ID check not found.", 404);
      await store.delete("verifications", v!.id);
      if (v!.status === "Approved") await core.setWorkerVerified(v!.workerId, false, adm.label ?? "admin");
      await core.audit(adm.label ?? "admin", `Cleared the ID on file for ${v!.workerName} so a new one can be given`);
      await core.notify(v!.id, { userId: v!.id, kind: "worker", title: "Please give your ID again", text: "Support cleared your ID. Open your worker page and enter it again.", to: "/worker" });
      await core.touch([v!.id]);
      core.invalidateAdmin();
      return { ok: true };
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
    const [v, business] = await Promise.all([
      coreRef.store.get<VerificationDoc>("verifications", userId),
      coreRef.store.get<BusinessVerificationDoc>("businessVerifications", userId),
    ]);
    return {
      verification: v ? pub(v) : null,
      businessVerification: business ? {
        proofType: business.proofType, status: business.status, note: business.note,
        submittedAt: business.submittedAt, decidedAt: business.decidedAt, decidedBy: business.decidedBy,
      } : null,
    };
  },

  adminCollections: ["verifications", "businessVerifications"] as const,
  async adminSnapshot() {
    const [rows, businesses] = await Promise.all([
      coreRef.store.query<VerificationDoc>("verifications", { orderBy: ["submittedAt", "desc"], limit: 100 }),
      coreRef.store.query<BusinessVerificationDoc>("businessVerifications", { orderBy: ["submittedAt", "desc"], limit: 100 }),
    ]);
    // Full proof data is withheld from the list. Staff reveal only the minimal last-four details.
    return {
      verifications: rows.map((r) => ({ id: r.id, workerId: r.workerId, workerName: r.workerName, idType: r.idType, status: r.status, note: r.note, tries: r.tries, submittedAt: r.submittedAt, decidedAt: r.decidedAt, decidedBy: r.decidedBy, openedBy: r.openedBy ?? "" })),
      businessVerifications: businesses.map((r) => ({
        id: r.id, businessId: r.businessId, businessName: r.businessName, proofType: r.proofType,
        status: r.status, note: r.note, tries: r.tries, submittedAt: r.submittedAt,
        decidedAt: r.decidedAt, decidedBy: r.decidedBy, openedBy: r.openedBy ?? "",
      })),
    };
  },
};

const pub = (v: VerificationDoc) => ({
  idType: v.idType, idLast4: v.idLast4, nameOnId: v.nameOnId, status: v.status, note: v.note, submittedAt: v.submittedAt, decidedAt: v.decidedAt, decidedBy: v.decidedBy,
});
