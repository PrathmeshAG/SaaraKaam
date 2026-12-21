// Manual ID check for workers. The worker gives an ID type, its number (Aadhaar: last four digits only) and a photo.
// Numbers and photos are sealed (encrypted) before storage; full Aadhaar numbers are never received or retained.
// ID images are revealed only to staff through the authenticated review route, and every opening is logged.
// The "ID verified" badge appears only after staff approve.
import { z } from "zod";
import { config } from "../config.js";
import { ID_TYPES, idLast4, idProblem, normalizeId } from "../shared/govid.js";
import { openSealed, seal } from "../security.js";
import type { Core } from "../core.js";
import type { WorkerDoc } from "../domain/docs.js";
import type { BusinessDoc } from "../domain/jobs.js";
import { HttpError } from "../core.js";
import { bad } from "../errors.js";
import { cleanText } from "../shared/contact.js";
import { deleteMediaStrict } from "../media.js";
import type { Module } from "./index.js";

export type VerificationDoc = {
  /** The worker's account id (one check per person). */
  id: string;
  workerId: string;
  workerName: string;
  idType: "Aadhaar" | "PAN" | "Voter ID" | "Driving licence" | "Passport";
  idLast4: string;
  /** New Aadhaar images remain pending until an admin visually confirms the mask. */
  imageMaskStatus?: "Pending" | "Confirmed";
  /** Only non-Aadhaar ID numbers are sealed; new Aadhaar submissions never store a full number. */
  idNumberSealed?: string;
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

/** A photo of the ID as sent by the app: a small JPEG, PNG or WebP picture, as text. */
const IMAGE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;
export const MAX_ID_IMAGE_BYTES = 450_000;
/** Reads the picture and checks it really is one of the allowed kinds. Null when it is not usable. */
export function readIdImage(dataUrl: string): { mime: string; bytes: number } | null {
  const m = IMAGE.exec(dataUrl);
  if (!m) return null;
  const buf = Buffer.from(m[2] as string, "base64");
  if (buf.length < 2_000 || buf.length > MAX_ID_IMAGE_BYTES) return null;
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf[0] === 0x89 && buf.subarray(1, 4).toString("latin1") === "PNG";
  const webp = buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP";
  const ok = m[1] === "image/jpeg" ? jpeg : m[1] === "image/png" ? png : webp;
  return ok ? { mime: m[1] as string, bytes: buf.length } : null;
}

/** Aadhaar submissions contain only the last four digits and masked image; other ID types retain their number and image. */
const aadhaarGovIdBody = z.object({
  idType: z.literal("Aadhaar"),
  idNumber: z.string().regex(/^\d{4}$/, "Enter only the last 4 Aadhaar digits."),
  nameOnId: z.string().min(2).max(80),
  maskedImage: z.string().max(650_000),
  // This browser flag is only a UX signal, never proof that the uploaded image is masked.
  // The admin visual confirmation recorded as imageMaskStatus === "Confirmed" is the final approval gate.
  maskConfirmed: z.literal(true),
  liveSelfie: z.string().max(650_000),
  selfieConsent: z.literal(true),
}).strict().superRefine((v, ctx) => {
  if (!readIdImage(v.maskedImage))
    ctx.addIssue({ code: "custom", path: ["maskedImage"], message: "Confirm a masked Aadhaar front photo before submitting." });
});
const otherGovIdBody = z.object({
  idType: z.enum(["PAN", "Voter ID", "Driving licence", "Passport"]),
  idNumber: z.string().min(4).max(40),
  nameOnId: z.string().min(2).max(80),
  image: z.string().max(650_000),
  liveSelfie: z.string().max(650_000),
  selfieConsent: z.literal(true),
}).strict().superRefine((v, ctx) => {
  const problem = idProblem(v.idType, v.idNumber);
  if (problem) ctx.addIssue({ code: "custom", path: ["idNumber"], message: problem });
  if (!readIdImage(v.image))
    ctx.addIssue({ code: "custom", path: ["image"], message: "Add a clear photo of the ID (a JPEG, PNG or WebP picture, under 450 KB)." });
});
export const govIdBody = z.discriminatedUnion("idType", [aadhaarGovIdBody, otherGovIdBody]);
export type GovId = z.infer<typeof govIdBody>;
/** Routes that carry an ID photo accept a bigger body than the rest of the API. */
export const ID_BODY_LIMIT = 1_000_000;
const sealSecret = () => config.idKey || config.jwtSecret;
export const ID_LOCKED = "Your government ID is already on file and cannot be changed here. Please contact support.";

/** Puts a worker's ID in the queue for the team. The \"ID verified\" badge still waits for the team's approval. */
export async function submitWorkerId(core: Core, userId: string, worker: { id: string; name: string }, id: GovId, tries = 1): Promise<void> {
  const number = normalizeId(id.idNumber);
  const imageData = id.idType === "Aadhaar" ? id.maskedImage : id.image;
  const image = readIdImage(imageData);
  if (!image) throw new HttpError(400, "Add a clear ID photo.");
  const selfie = readIdImage(id.liveSelfie);
  if (!selfie || id.selfieConsent !== true) throw new HttpError(400, "Capture a live selfie and confirm consent.");
  if (id.idType === "Aadhaar") {
    const day = core.clock().slice(0, 10);
    await core.store.tx(async (tx) => {
      const key = `aadhaar-attempts-${userId}`;
      const attempts = await tx.get<{ id: string; day: string; count: number }>("meta", key);
      const count = attempts?.day === day ? attempts.count : 0;
      if (count >= 3) throw new HttpError(429, "Aadhaar submission limit reached. You can try up to 3 times per day.");
      await tx.set("meta", { id: key, day, count: count + 1 });
    });
  }
  const doc: VerificationDoc = {
    id: userId, workerId: worker.id, workerName: worker.name, idType: id.idType, idLast4: idLast4(number),
    ...(id.idType === "Aadhaar" ? {} : { idNumberSealed: seal(number, sealSecret()) }),
    nameOnId: cleanText(id.nameOnId, 80), status: "Submitted", note: "", tries,
    ...(id.idType === "Aadhaar" ? { imageMaskStatus: "Pending" as const } : {}),
    submittedAt: core.clock(), decidedAt: "", decidedBy: "", openedBy: "", openedAt: "",
  };
  await core.store.set("verifications", doc);
  // The browser sends its masked output, but this client-side claim is not proof; the image remains Pending until an admin visually confirms it.
  await core.store.set("verificationImages", { id: userId, mime: image.mime, ...(id.idType === "Aadhaar" ? { maskStatus: "Pending" as const, masked: false } : { masked: true }), sealed: seal(imageData, sealSecret()) });
  await core.store.set("verificationSelfies", { id: userId, mime: selfie.mime, sealed: seal(id.liveSelfie, sealSecret()) });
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
    app.get("/me/business-verification", { preHandler: h.requireBusinessFlow }, async (req) => {
      const a = await h.user(req);
      const v = await store.get<BusinessVerificationDoc>("businessVerifications", a.userId);
      return { verification: v ? {
        proofType: v.proofType, status: v.status, note: v.note, submittedAt: v.submittedAt,
        decidedAt: v.decidedAt, decidedBy: v.decidedBy,
      } : null };
    });
    app.post("/me/business-verification", { preHandler: h.requireBusinessFlow }, async (req) => {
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

    app.post("/me/verification", { bodyLimit: ID_BODY_LIMIT }, async (req) => {
      const a = await h.user(req);
      const b = h.parse(govIdBody, req.body);
      const u = await core.mustUser(a.userId);
      if (!u.workerId) bad("Create your worker profile first.", 409);
      const w = await store.get<WorkerDoc>("workers", u.workerId);
      if (!w) bad("Create your worker profile first.", 409);
      if (w!.verified) bad("You are already ID verified.", 409);
      // Rejected checks can be corrected; pending and approved checks remain locked.
      const prev = await store.get<VerificationDoc>("verifications", a.userId);
      if (prev && prev.status !== "Rejected") bad(ID_LOCKED, 409);
      if ((prev?.tries ?? 0) >= MAX_TRIES) bad("Too many attempts. Contact support.", 429);
      if (!sameName(b.nameOnId, w!.name)) bad(`Name on the ID must be exactly your profile name: ${w!.name}.`, 400);
      await submitWorkerId(core, a.userId, w!, b, (prev?.tries ?? 0) + 1);
      await core.touch([a.userId]);
      const saved = await store.get<VerificationDoc>("verifications", a.userId);
      return { verification: pub(saved!) };
    });

    /** Unseals one worker's ID number, ID photo and selfie for staff. Every opening is written to the activity log. */
    const unsealIdDetails = async (v: VerificationDoc, label: string, why: string) => {
      const w = await store.get<WorkerDoc>("workers", v.workerId);
      const bookings = await store.query<{ id: string; status: string }>("bookings", { where: [["workerId", "==", v.workerId]], limit: 500 });
      const by: Record<string, number> = {};
      for (const x of bookings) by[x.status] = (by[x.status] ?? 0) + 1;
      // The number and the picture are unsealed only here, for staff who opened the check. Each opening is logged.
      const sealedImage = await store.get<{ id: string; mime: string; sealed: string }>("verificationImages", v.id);
      // Never reveal a full Aadhaar number, including on legacy records that may contain a sealed value.
      const idNumber = v.idType === "Aadhaar" ? "" : v.idNumberSealed ? (openSealed(v.idNumberSealed, sealSecret()) ?? "") : "";
      const image = sealedImage ? (openSealed(sealedImage.sealed, sealSecret()) ?? "") : "";
      const sealedSelfie = await store.get<{ id: string; mime: string; sealed: string }>("verificationSelfies", v.id);
      const selfie = sealedSelfie ? (openSealed(sealedSelfie.sealed, sealSecret()) ?? "") : "";
      await core.audit(label, `Viewed the ID, selfie and photo of ${v.workerName}${why}`);
      return {
        details: { idType: v.idType, idLast4: v.idLast4, idNumber, image, selfie, imageMaskStatus: v.imageMaskStatus ?? (v.idType === "Aadhaar" ? "Pending" : "Confirmed"), nameOnId: v.nameOnId, phone: w?.contact.phone ?? "", nameMatches: norm(v.nameOnId) === norm(w?.name ?? v.workerName) },
        worker: w ? { name: w.name, photo: w.photo ?? "", trade: w.trade, city: w.city, area: w.area, rating: w.rating, reviews: w.reviews, jobsDone: w.jobsDone, since: w.createdAt, status: w.status, bookings: bookings.length, byStatus: by } : null,
      };
    };

    app.post("/admin/verifications/:id/open", async (req) => {
      const adm = h.admin(req);
      const v = await store.get<VerificationDoc>("verifications", h.idParam(req));
      if (!v) bad("ID check not found.", 404);
      const label = adm.label ?? "admin";
      if (!v!.openedBy) {
        await store.update("verifications", v!.id, { openedBy: label, openedAt: core.clock() });
        await core.audit(label, `Opened ID details of ${v!.workerName}`);
      }
      return unsealIdDetails(v!, label, "");
    });

    // Support view of an ID that is already on file (pending, approved or rejected). Unlike the review queue it needs the
    // admin role and a written reason, and it does not count as the "opened for review" step of a decision.
    app.post("/admin/verifications/:id/view", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(z.object({ reason: z.string().trim().min(5, "Write why you need to see this ID.").max(200) }), req.body);
      const v = await store.get<VerificationDoc>("verifications", h.idParam(req));
      if (!v) bad("No ID is on file for this worker.", 404);
      return unsealIdDetails(v!, adm.label ?? "admin", `. Reason: ${cleanText(b.reason, 200)}`);
    });

    app.post("/admin/verifications/:id/mask-review", async (req) => {
      const adm = h.admin(req);
      const b = h.parse(z.object({ decision: z.enum(["confirm", "reupload"]), note: z.string().max(200).default("") }), req.body);
      const v = await store.get<VerificationDoc>("verifications", h.idParam(req));
      if (!v) bad("ID check not found.", 404);
      if (v!.idType !== "Aadhaar") bad("Mask review applies only to Aadhaar.", 400);
      if (v!.status !== "Submitted") bad("This Aadhaar check is no longer pending.", 409);
      if (!v!.openedBy) bad("Open the Aadhaar image before reviewing its mask.", 409);
      const label = adm.label ?? "admin";
      if (b.decision === "confirm") {
        const image = await store.get<{ id: string; mime: string; sealed: string }>("verificationImages", v!.id);
        if (!image) bad("Aadhaar image is missing. Ask the worker to upload it again.", 409);
        await store.update("verificationImages", v!.id, { masked: true, maskStatus: "Confirmed", maskConfirmedBy: label, maskConfirmedAt: core.clock() });
        await store.update("verifications", v!.id, { imageMaskStatus: "Confirmed" });
        await core.audit(label, `Confirmed the Aadhaar mask for ${v!.workerName}`);
        await core.touch([v!.id]); core.invalidateAdmin();
        return { ok: true, imageMaskStatus: "Confirmed" };
      }
      const note = cleanText(b.note, 200) || "The Aadhaar number is not fully masked. Please upload a corrected front-side photo.";
      await removeAadhaarMedia(v!.id);
      await store.delete("verificationImages", v!.id);
      await store.delete("verificationSelfies", v!.id);
      await store.update("verifications", v!.id, { status: "Rejected", imageMaskStatus: "Pending", note, decidedAt: core.clock(), decidedBy: label, openedBy: "", openedAt: "" });
      await core.audit(label, `Deleted an unmasked Aadhaar image for ${v!.workerName} and requested re-upload`);
      await core.notify(v!.id, { userId: v!.id, kind: "worker", title: "Please re-upload your Aadhaar photo", text: note, to: "/worker/setup" });
      await core.touch([v!.id]); core.invalidateAdmin();
      return { ok: true, status: "Rejected", reuploadRequired: true };
    });

    // Staff cover a number the worker left visible. The new picture replaces the old one and must be confirmed again.
    app.post("/admin/verifications/:id/remask", { bodyLimit: ID_BODY_LIMIT }, async (req) => {
      const adm = h.admin(req);
      const b = h.parse(z.object({ image: z.string().max(650_000), last4: z.string().regex(/^\\d{4}$/, "Enter only the last 4 Aadhaar digits.") }).strict(), req.body);
      const v = await store.get<VerificationDoc>("verifications", h.idParam(req));
      if (!v) bad("ID check not found.", 404);
      if (v!.idType !== "Aadhaar") bad("Masking applies only to Aadhaar.", 400);
      if (v!.status !== "Submitted") bad("This Aadhaar check is no longer pending.", 409);
      if (!v!.openedBy) bad("Open the Aadhaar image first.", 409);
      const image = readIdImage(b.image);
      if (!image) bad("The masked picture could not be read.");
      const label = adm.label ?? "admin";
      await removeAadhaarMedia(v!.id);
      await store.set("verificationImages", { id: v!.id, mime: image!.mime, maskStatus: "Pending" as const, masked: false, sealed: seal(b.image, sealSecret()) });
      await store.update("verifications", v!.id, { idLast4: b.last4, imageMaskStatus: "Pending" });
      await core.audit(label, `Masked and replaced the Aadhaar image of ${v!.workerName}`);
      await core.touch([v!.id]); core.invalidateAdmin();
      return { ok: true, imageMaskStatus: "Pending" };
    });
    // Support only: clears a worker's ID on file so they can give a corrected one (a typo, a wrong ID type).
    app.post("/admin/verifications/:id/reset", async (req) => {
      const adm = h.admin(req);
      const v = await store.get<VerificationDoc>("verifications", h.idParam(req));
      if (!v) bad("ID check not found.", 404);
      await store.delete("verifications", v!.id);
      await store.delete("verificationImages", v!.id);
      await store.delete("verificationSelfies", v!.id);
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
      if (b.decision === "approve" && v!.idType === "Aadhaar" && v!.imageMaskStatus !== "Confirmed") bad("An admin must confirm the Aadhaar mask before approval.", 409);
      if (b.decision === "reject" && cleanText(b.note, 200).length < 3) bad("Write the reason so the worker knows what to fix.");
      if (b.decision === "reject" && v!.idType === "Aadhaar") await removeAadhaarMedia(v!.id);
      const status = b.decision === "approve" ? "Approved" : "Rejected";
      await store.update("verifications", v!.id, { status, note: cleanText(b.note, 200), decidedAt: core.clock(), decidedBy: adm.label ?? "admin" });
      if (status === "Rejected" && v!.idType === "Aadhaar") {
        await store.delete("verificationImages", v!.id);
        await store.delete("verificationSelfies", v!.id);
      }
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

  adminCollections: ["verifications", "businessVerifications", "verificationSelfies"] as const,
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

/** Delete any legacy R2 media reference before removing the encrypted Firestore image record. */
async function removeAadhaarMedia(userId: string): Promise<void> {
  const image = await coreRef.store.get<{ id: string; url?: string }>("verificationImages", userId);
  if (!image?.url) return; // Current Aadhaar uploads are encrypted inline records, not public R2 URLs.
  try {
    await deleteMediaStrict([image.url], userId);
  } catch (error) {
    console.error("Failed to delete rejected Aadhaar media from R2", error);
    throw new HttpError(502, "Could not securely delete the Aadhaar image. Please retry the rejection.");
  }
}

const pub = (v: VerificationDoc) => ({
  idType: v.idType, idLast4: v.idLast4, nameOnId: v.nameOnId, status: v.status, note: v.note, imageMaskStatus: v.imageMaskStatus, submittedAt: v.submittedAt, decidedAt: v.decidedAt, decidedBy: v.decidedBy,
});
