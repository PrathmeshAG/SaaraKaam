// Upload photos and voice intros. The file goes to the server, which checks it and stores it in Cloudflare R2.
import { z } from "zod";
import { bad } from "../errors.js";
import { RateLimit } from "../domain/social.js";
import { newId } from "../security.js";
import {
  MEDIA_TYPES,
  allowedType,
  baseType,
  keyFor,
  looksLike,
  maxBytes,
  mediaEnabled,
  publicUrl,
  putMedia,
  type MediaKind,
} from "../media.js";
import type { Module } from "./index.js";

const kinds = z.enum(["photo", "work", "voice"]);

export const mediaModule: Module = {
  name: "media",
  register(app, core, h) {
    // 60 uploads a day per person is far more than a profile needs, and keeps storage operations tiny.
    const limit = new RateLimit(60, 86_400_000);
    app.addContentTypeParser(MEDIA_TYPES, { parseAs: "buffer", bodyLimit: 800 * 1024 }, (_req, body, done) => done(null, body));

    app.get("/uploads/config", async (_req, reply) => {
      void reply.header("cache-control", "public, max-age=300");
      return { enabled: mediaEnabled(), imageMaxKb: Math.round(maxBytes("photo") / 1024), audioMaxKb: Math.round(maxBytes("voice") / 1024) };
    });

    app.post("/uploads/:kind", { bodyLimit: 800 * 1024 }, async (req) => {
      const a = await h.user(req);
      const kind = h.parse(kinds, (req.params as { kind?: string }).kind) as MediaKind;
      const account = await core.mustUser(a.userId);
      if (!account.workerId) bad("Create your worker profile before uploading profile media.", 403);
      const worker = await core.store.get<{ id: string; ownerId: string }>("workers", account.workerId);
      if (!worker || worker.ownerId !== a.userId) bad("A valid worker profile is required for media uploads.", 403);
      if (!mediaEnabled()) bad("Photo upload is not switched on yet.", 503);
      const type = baseType(String(req.headers["content-type"] ?? ""));
      if (!allowedType(kind, type)) bad(kind === "voice" ? "Use a short voice recording." : "Use a JPG, PNG or WebP photo.", 415);
      const body = req.body as Buffer | undefined;
      if (!Buffer.isBuffer(body) || body.length < 32) bad("The file is empty.");
      if (body.length > maxBytes(kind)) bad(`The file is too big (limit ${Math.round(maxBytes(kind) / 1024)} KB).`, 413);
      if (!looksLike(type, body)) bad("That file is not a real photo or recording.", 415);
      if (!limit.allow(a.userId)) bad("Too many uploads today. Try again tomorrow.", 429);
      // A worker may only upload once they have a profile in the making; customers have no use for it.
      const key = keyFor(a.userId, kind, type, newId("m").slice(2, 10));
      try {
        await putMedia(key, type, body);
      } catch {
        bad("Could not save the file. Please try again.", 502);
      }
      return { url: publicUrl(key) };
    });
  },
};
