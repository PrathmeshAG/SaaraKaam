// Legal pages, careers, terms acceptance and the job seeker's resume.
//  - Legal pages are public. Staff edit them; every edit is audited and bumps the version.
//  - Careers are public with filters (department, city, type). Staff add, edit, close them.
//  - A resume is kept once on the person and a copy goes with each application.
import { z } from "zod";
import type { Core } from "../core.js";
import type { UserDoc } from "../domain/docs.js";
import { DEFAULT_PAGES, type PageDoc } from "../shared/legal-defaults.js";
import { bad } from "../errors.js";
import { newId } from "../security.js";
import { checkResume } from "../shared/resume.js";
import { cleanText } from "../shared/contact.js";
import type { Module } from "./index.js";

export type CareerDoc = {
  id: string; title: string; department: string; city: string; type: "Full-time" | "Part-time" | "Internship" | "Contract";
  description: string; apply: string; open: boolean; createdAt: string; updatedAt: string;
};
const SLUGS = DEFAULT_PAGES.map((p) => p.id);
let coreRef: Core;

const fill = (text: string, s: Record<string, unknown>) => text.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(s[k] ?? ""));

async function pages(core: Core): Promise<PageDoc[]> {
  const rows = await core.store.query<PageDoc>("pages", { limit: 50 });
  const byId = new Map(rows.map((r) => [r.id, r]));
  // A saved page counts only if it was edited from the current text (version above the default's). Older saved drafts
  // were written for the first version of SaaraKaam and are replaced by the launch text.
  return DEFAULT_PAGES.map((d) => {
    const saved = byId.get(d.id);
    return saved && saved.version > d.version ? saved : { ...d, updatedAt: "", updatedBy: "default draft" };
  });
}

export const contentModule: Module = {
  name: "content",
  register(app, core, h) {
    coreRef = core;
    const store = core.store;

    app.get("/legal", async () => {
      const [list, s] = await Promise.all([pages(core), core.settings()]);
      return { pages: list.map((p) => ({ id: p.id, title: p.title, version: p.version, updatedAt: p.updatedAt })), company: { name: s.companyName, grievanceEmail: s.grievanceEmail } };
    });
    app.get("/legal/:slug", async (req) => {
      const slug = h.idParam(req, "slug");
      const [list, s] = await Promise.all([pages(core), core.settings()]);
      const p = list.find((x) => x.id === slug);
      if (!p) return bad("Page not found.", 404);
      return { id: p.id, title: p.title, version: p.version, updatedAt: p.updatedAt, body: fill(p.body, { ...s, freeCancelHours: 2 }) };
    });
    app.put("/admin/legal/:slug", async (req) => {
      const adm = h.admin(req, "admin");
      const slug = h.idParam(req, "slug");
      if (!SLUGS.includes(slug)) return bad("Page not found.", 404);
      const b = h.parse(z.object({ title: z.string().min(3).max(80), body: z.string().min(20).max(30000) }), req.body);
      const prev = (await pages(core)).find((p) => p.id === slug)!;
      const next: PageDoc = { id: slug, title: b.title.trim(), body: b.body, version: prev.version + 1, updatedAt: core.clock(), updatedBy: adm.label ?? "admin" };
      await store.set("pages", next);
      await core.audit(adm.label ?? "admin", `Edited legal page "${next.title}" (v${next.version})`);
      return { ok: true, version: next.version };
    });

    // Terms: the person agrees to the current version of the terms and the privacy policy.
    app.post("/me/accept-terms", async (req) => {
      const a = await h.user(req);
      const list = await pages(core);
      const version = (list.find((p) => p.id === "terms")?.version ?? 1) * 1000 + (list.find((p) => p.id === "privacy")?.version ?? 1);
      await core.patchUser(a.userId, { acceptedTermsAt: core.clock(), acceptedTermsVersion: version });
      return { ok: true, version };
    });

    // Careers.
    app.get("/careers", async (req) => {
      const q = h.parse(z.object({ department: z.string().max(40).optional(), city: z.string().max(40).optional(), type: z.string().max(20).optional() }), req.query);
      const rows = await store.query<CareerDoc>("careers", { where: [["open", "==", true]], limit: 100 });
      const same = (a: string, b?: string) => !b || a.toLowerCase() === b.toLowerCase();
      const list = rows.filter((c) => same(c.department, q.department) && same(c.city, q.city) && same(c.type, q.type)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const uniq = (f: (c: CareerDoc) => string) => [...new Set(rows.map(f))].sort();
      return { careers: list, filters: { departments: uniq((c) => c.department), cities: uniq((c) => c.city), types: uniq((c) => c.type) } };
    });
    const careerBody = z.object({
      title: z.string().min(3).max(80), department: z.string().min(2).max(40), city: z.string().min(2).max(40),
      type: z.enum(["Full-time", "Part-time", "Internship", "Contract"]), description: z.string().min(10).max(3000),
      apply: z.string().min(3).max(120), open: z.boolean().default(true),
    });
    app.post("/admin/careers", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(careerBody, req.body);
      const at = core.clock();
      const doc: CareerDoc = { id: newId("c"), ...b, createdAt: at, updatedAt: at };
      await store.set("careers", doc);
      await core.audit(adm.label ?? "admin", `Added opening "${doc.title}"`);
      return { career: doc };
    });
    app.put("/admin/careers/:id", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(careerBody, req.body);
      const prev = await store.get<CareerDoc>("careers", h.idParam(req));
      if (!prev) return bad("Opening not found.", 404);
      const doc = { ...prev, ...b, updatedAt: core.clock() };
      await store.set("careers", doc);
      await core.audit(adm.label ?? "admin", `Edited opening "${doc.title}"${prev.open !== doc.open ? (doc.open ? " (reopened)" : " (closed)") : ""}`);
      return { career: doc };
    });
    app.delete("/admin/careers/:id", async (req) => {
      const adm = h.admin(req, "admin");
      const prev = await store.get<CareerDoc>("careers", h.idParam(req));
      if (!prev) return bad("Opening not found.", 404);
      await store.delete("careers", prev.id);
      await core.audit(adm.label ?? "admin", `Deleted opening "${prev.title}"`);
      return { ok: true };
    });

    // Resume file: PDF or Word, up to 500 KB, kept as base64 in one document per person.
    app.put("/me/resume-file", { bodyLimit: 900_000 }, async (req) => {
      const a = await h.user(req);
      const b = h.parse(z.object({ name: z.string().min(1).max(120), data: z.string().min(8).max(800_000) }), req.body);
      const bytes = Buffer.from(b.data, "base64");
      if (bytes.length > RESUME_MAX_BYTES) bad("The file is too big. Keep it under 500 KB.", 413);
      const mime = sniffResume(bytes);
      if (!mime) bad("Upload a PDF or Word file (.pdf, .doc, .docx).");
      const name = cleanText(b.name.replace(/[\\/]/g, "_"), 80);
      const at = core.clock();
      await core.store.set("resumeFiles", { id: a.userId, name, mime, size: bytes.length, data: b.data, updatedAt: at });
      await core.patchUser(a.userId, { resumeFile: { name, mime: mime!, size: bytes.length, at } });
      return { resumeFile: { name, mime, size: bytes.length, at } };
    });
    app.delete("/me/resume-file", async (req) => {
      const a = await h.user(req);
      await core.store.delete("resumeFiles", a.userId);
      await core.patchUser(a.userId, { resumeFile: null });
      return { ok: true };
    });
    /** The employer who got the application (or the applicant) can download the file. */
    app.get("/applications/:id/resume", async (req) => {
      const a = await h.user(req);
      const x = await core.store.get<{ id: string; applicantId: string; ownerId: string }>("applications", h.idParam(req));
      if (!x || (x.applicantId !== a.userId && x.ownerId !== a.userId)) bad("Application not found.", 404);
      const f = await core.store.get<{ id: string; name: string; mime: string; data: string }>("resumeFiles", x!.applicantId);
      if (!f) bad("No resume file.", 404);
      return { name: f!.name, mime: f!.mime, data: f!.data };
    });

    // Resume.
    app.put("/me/resume", async (req) => {
      const a = await h.user(req);
      const r = checkResume((req.body ?? {}) as never);
      if (!r.ok) return bad(r.error);
      await core.patchUser(a.userId, { resume: r.resume });
      return { resume: r.resume };
    });
    app.delete("/me/resume", async (req) => {
      const a = await h.user(req);
      await core.patchUser(a.userId, { resume: null });
      return { ok: true };
    });
  },
  async snapshot(_id: string, user: UserDoc) {
    return { resume: user.resume ?? null, resumeFile: user.resumeFile ?? null, termsVersion: user.acceptedTermsVersion ?? 0 };
  },
  async adminSnapshot() {
    const [p, careers] = await Promise.all([pages(coreRef), coreRef.store.query<CareerDoc>("careers", { orderBy: ["createdAt", "desc"], limit: 100 })]);
    return { pages: p, careers };
  },
  adminCollections: ["pages", "careers"],
};

const RESUME_MAX_BYTES = 500_000;
/** Decides the real type from the first bytes, so a renamed .exe cannot pass as a resume. */
function sniffResume(b: Buffer): string | null {
  if (b.length < 8) return null;
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return "application/msword";
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04)
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return null;
}
