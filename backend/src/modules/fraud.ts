// Fraud screening. Rules live in domain/fraud.ts. A person who reaches a high score is stopped from booking or
// withdrawing until staff look; a medium score only shows up on the admin list. Staff can clear a person.
import { z } from "zod";
import type { Core } from "../core.js";
import type { BookingDoc, UserDoc } from "../domain/docs.js";
import { scoreFraud } from "../domain/fraud.js";
import { bad } from "../errors.js";
import type { Module } from "./index.js";

export type FraudFlag = {
  id: string; // the person's user id
  name: string;
  score: number;
  level: "medium" | "high";
  reasons: string[];
  at: string;
  status: "Open" | "Cleared";
  clearedBy: string;
};
let coreRef: Core;

export const fraudModule: Module = {
  name: "fraud",
  register(app, core, h) {
    coreRef = core;
    core.fraudScreen = async (userId, kind) => {
      const flag = await core.store.get<FraudFlag>("fraudFlags", userId);
      if (flag?.status === "Cleared") return; // staff already looked at this person
      const [u, mine] = await Promise.all([
        core.store.get<UserDoc>("users", userId),
        core.store.query<BookingDoc>("bookings", { where: [["customerId", "==", userId]], orderBy: ["createdAt", "desc"], limit: 30 }),
      ]);
      if (!u) return;
      const same = u.phone ? await core.store.query<UserDoc>("users", { where: [["phone", "==", u.phone]], limit: 5 }) : [];
      const r = scoreFraud({
        now: Date.parse(core.clock()),
        bookings: mine.map((b) => ({ status: b.status, createdAt: b.createdAt, workerId: b.workerId, metOnly: Boolean(b.metOnly) })),
        accountsOnPhone: Math.max(1, same.length),
        leakStrikes: 0,
      });
      if (r.level === "ok") return;
      await core.store.set<FraudFlag>("fraudFlags", {
        id: userId, name: u.name || u.email, score: r.score, level: r.level, reasons: r.reasons, at: core.clock(), status: "Open", clearedBy: "",
      });
      if (r.level === "high")
        bad(kind === "booking" ? "We could not accept this booking right now. Contact support." : "Withdrawals are on hold for a check. Contact support.", 403);
    };
    app.post("/admin/fraud/:id/clear", async (req) => {
      const adm = h.admin(req);
      h.parse(z.object({}).passthrough(), req.body ?? {});
      const f = await core.store.get<FraudFlag>("fraudFlags", h.idParam(req));
      if (!f) bad("Flag not found.", 404);
      await core.store.update("fraudFlags", f!.id, { status: "Cleared", clearedBy: adm.label ?? "admin" });
      await core.audit(adm.label ?? "admin", `Fraud flag cleared for ${f!.name}`);
      return { ok: true };
    });
  },
  adminCollections: ["fraudFlags"] as const,
  async adminSnapshot() {
    return { fraud: await coreRef.store.query<FraudFlag>("fraudFlags", { orderBy: ["at", "desc"], limit: 100 }) };
  },
};
