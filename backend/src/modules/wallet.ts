// The worker's wallet: visit charges released by the visit code land here, and the worker takes them out.
// A withdrawal needs at least `minWithdrawal` rupees and has one configurable payout fee. It is paid by staff
// (or, once RazorpayX is connected, automatically). The wallet drops the moment a request is made, so the same
// money can never be asked for twice; a rejected request puts it back.
import { z } from "zod";
import type { Core } from "../core.js";
import type { PayoutDoc, UserDoc } from "../domain/docs.js";
import { bad } from "../errors.js";
import type { AdminSettings } from "../shared/admin-data.js";
import { cleanText } from "../shared/contact.js";
import { newId } from "../security.js";
import { RateLimit } from "../domain/social.js";
import type { Module } from "./index.js";

const UPI = /^[A-Za-z0-9._-]{2,40}@[A-Za-z][A-Za-z0-9]{1,20}$/;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Snapshot the one payout fee and the exact amount the worker will receive. */
export function payoutQuote(amount: number, s: Pick<AdminSettings, "payoutFee">) {
  const fee = round2(s.payoutFee);
  return { amount, fee, net: round2(amount - fee) };
}
export const maskUpi = (upi: string) => (upi ? upi.replace(/^(.{2}).*(@.*)$/, "$1•••$2") : "");

let coreRef: Core;

/**
 * Sends one withdrawal to the worker's UPI through RazorpayX. Used by the "Send" button in the admin and by the automatic path.
 * It never pays twice: the withdrawal is marked "Processing" first, and RazorpayX gets the withdrawal id as its idempotency key.
 * When it cannot send, the withdrawal goes back to "Requested" for staff and this throws the reason.
 */
async function sendThroughRazorpayX(core: Core, id: string, by: string): Promise<PayoutDoc> {
  if (!core.gateway.payouts) bad("Automatic payouts are not switched on. Send the money yourself and mark it paid.");
  const at = core.clock();
  const p = await core.store.tx(async (tx) => {
    const cur = await tx.get<PayoutDoc>("payouts", id);
    if (!cur) return bad("Withdrawal not found.", 404);
    // "Processing" without a gateway id means an earlier send never got an answer. The idempotency key makes a retry safe.
    if (!(cur.status === "Requested" || (cur.status === "Processing" && !cur.gatewayId))) return bad("This withdrawal was already decided.");
    const next: PayoutDoc = { ...cur, status: "Processing", decidedAt: at, decidedBy: by, note: "Sending through RazorpayX…" };
    await tx.set("payouts", next);
    return next;
  });
  core.invalidateAdmin("payouts");
  try {
    const r = await core.gateway.payoutUpi({ amountRupees: p.net, vpa: p.upi, name: p.workerName, reference: p.id });
    if (r.status === "processed") await core.finishPayout(id, "paid", `RazorpayX ${r.id}${r.utr ? ` · UTR ${r.utr}` : ""}`, by);
    else if (["rejected", "cancelled", "reversed", "failed"].includes(r.status))
      await core.finishPayout(id, "failed", `RazorpayX ${r.status}${r.failureReason ? `: ${r.failureReason}` : ""}`, by);
    else {
      await core.store.update("payouts", id, { gatewayId: r.id, note: `Sent through RazorpayX (${r.status})` });
      core.invalidateAdmin("payouts");
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "request failed";
    await core.finishPayout(id, "failed", `Could not send: ${msg}`, by);
    return bad(`RazorpayX could not send this payout: ${msg}`, 502);
  }
  await core.audit(by, `Withdrawal ₹${p.amount} by ${p.workerName} sent to RazorpayX`);
  return p;
}

export const walletModule: Module = {
  name: "wallet",
  register(app, core, h) {
    coreRef = core;
    const limit = new RateLimit(5, 3_600_000);
    app.post("/me/payouts", async (req) => {
      const a = await h.user(req);
      const b = h.parse(z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{6,40}$/), amount: z.number().int().min(1).max(200000), upi: z.string().max(60) }), req.body);
      if (!UPI.test(b.upi.trim())) bad("Enter a valid UPI id, for example name@bank.");
      if (!limit.allow(a.userId)) bad("Too many withdrawal requests. Try again later.", 429);
      await core.fraudScreen?.(a.userId, "payout");
      const s = await core.settings();
      if (b.amount < s.minWithdrawal) bad(`The smallest withdrawal is ₹${s.minWithdrawal}.`);
      const q = payoutQuote(b.amount, s);
      if (q.net < 1) bad("This amount is too small after the payout fee.");
      const at = core.clock();
      await core.store.tx(async (tx) => {
        const dup = await tx.get<PayoutDoc>("payouts", b.id);
        if (dup) {
          if (dup.userId !== a.userId) bad("That id is taken.", 409);
          return; // the same request again: nothing more is taken
        }
        const u = await tx.get<UserDoc>("users", a.userId);
        if (!u || !u.workerId) return bad("Only workers have a wallet.");
        if ((u.wallet ?? 0) < b.amount) return bad(`Your wallet has ₹${Math.max(0, Math.floor(u.wallet ?? 0))}. You cannot take out ₹${b.amount}.`);
        await tx.update("users", u.id, { wallet: round2((u.wallet ?? 0) - b.amount) });
        await tx.set<PayoutDoc>("payouts", {
          id: b.id, userId: u.id, workerName: cleanText(u.name, 60), ...q, upi: b.upi.trim(), status: "Requested", requestedAt: at, decidedAt: "", decidedBy: "", note: "",
        });
      });
      core.dropUser(a.userId);
      // A UPI ID the worker has not been paid on before is a risk (a stolen account could redirect money), so staff look at it.
      const before = await core.store.query<{ id: string; upi?: string; status?: string }>("payouts", { where: [["userId", "==", a.userId]], limit: 50 });
      const upi = b.upi.trim();
      const fresh = before.length > 0 && !before.some((p) => p.upi === upi);
      const trusted = before.some((p) => p.id !== b.id && p.upi === upi && p.status === "Paid");
      // Small withdrawals to a UPI ID that has been paid before go out by themselves. Everything else waits for staff.
      let sentByItself = false;
      if (core.gateway.payouts && s.autoPayoutMax > 0 && b.amount <= s.autoPayoutMax && trusted) {
        try {
          await sendThroughRazorpayX(core, b.id, "Automatic");
          sentByItself = true;
        } catch {
          await core.notify(a.userId, {
            userId: a.userId, kind: "payment", title: "Your withdrawal is being checked",
            text: "We could not send it automatically. Our team will send it to you shortly. Your money is safe.", to: "/worker?tab=earnings",
          });
        }
      }
      if (!sentByItself)
        void core.tellStaff("Withdrawal requested", `₹${b.amount} to ${upi}${fresh ? " (NEW UPI ID: check the name before paying)" : ""}`, "/admin/money").catch(() => undefined);
      await core.touch([a.userId]);
      return { ok: true, ...q, auto: sentByItself };
    });

    // One click: send the worker's money to their UPI through RazorpayX, then watch for the result.
    app.post("/admin/payouts/:id/send", async (req) => {
      const adm = h.admin(req, "admin");
      await sendThroughRazorpayX(core, h.idParam(req), adm.label ?? "admin");
      return { ok: true };
    });

    app.post("/admin/payouts/:id/decide", async (req) => {
      const adm = h.admin(req, "admin");
      const b = h.parse(z.object({ decision: z.enum(["paid", "reject"]), note: z.string().max(160).default("") }), req.body);
      const id = h.idParam(req);
      const at = core.clock();
      const out = await core.store.tx(async (tx) => {
        const p = await tx.get<PayoutDoc>("payouts", id);
        if (!p) return bad("Withdrawal not found.", 404);
        if (p.status !== "Requested") return bad("This withdrawal was already decided.");
        if (b.decision === "reject" && b.note.trim().length < 3) return bad("Write the reason for the worker.");
        if (b.decision === "paid" && b.note.trim().length < 3) return bad("Enter the bank / UPI reference of the transfer.");
        const u = await tx.get<UserDoc>("users", p.userId);
        if (b.decision === "reject" && u) await tx.update("users", u.id, { wallet: round2((u.wallet ?? 0) + p.amount) });
        const next: PayoutDoc = { ...p, status: b.decision === "paid" ? "Paid" : "Rejected", decidedAt: at, decidedBy: adm.label ?? "admin", note: cleanText(b.note, 160) };
        await tx.set("payouts", next);
        return next;
      });
      core.dropUser(out.userId);
      await core.audit(adm.label ?? "admin", `Withdrawal ₹${out.amount} by ${out.workerName} → ${out.status} (${out.note})`);
      await core.notify(out.userId, {
        userId: out.userId, kind: "payment",
        title: out.status === "Paid" ? `₹${out.net} sent to your UPI` : "Withdrawal rejected",
        text: out.status === "Paid" ? `Reference: ${out.note}` : `₹${out.amount} is back in your wallet. ${out.note}`,
        to: "/worker?tab=earnings",
      });
      await core.touch([out.userId]);
      return { ok: true };
    });
  },

  async snapshot(userId, user) {
    if (!user.workerId) return null;
    const [s, rows] = await Promise.all([
      coreRef.settings(),
      coreRef.store.query<PayoutDoc>("payouts", { where: [["userId", "==", userId]], orderBy: ["requestedAt", "desc"], limit: 20 }),
    ]);
    const q = payoutQuote(s.minWithdrawal, s);
    return {
      balance: round2(user.wallet ?? 0),
      minWithdrawal: s.minWithdrawal,
      /** Whether small withdrawals to a UPI ID paid before go out by themselves, and up to how much. */
      auto: coreRef.gateway.payouts && s.autoPayoutMax > 0,
      autoMax: s.autoPayoutMax,
      fee: q.fee,
      payouts: rows.map((p) => ({ id: p.id, amount: p.amount, fee: round2(p.fee + (p.gst ?? 0)), net: p.net, upi: maskUpi(p.upi), status: p.status, at: p.requestedAt, note: p.note })),
    };
  },
  async adminSnapshot() {
    const [payouts, settings] = await Promise.all([
      coreRef.store.query<PayoutDoc>("payouts", { orderBy: ["requestedAt", "desc"], limit: 100 }),
      coreRef.settings(),
    ]);
    const payoutSetupWarning =
      settings.autoPayoutMax > 0 && coreRef.gateway.mode === "razorpay" && !coreRef.gateway.payouts
        ? "Automatic payouts are enabled in settings but RazorpayX is not ready. Set RAZORPAYX_ACCOUNT_NUMBER; automatic payouts are disabled until it is configured."
        : "";
    const testModeWarning = coreRef.paymentsHealth().testModeInProduction
      ? "Test mode in production: Razorpay test credentials are enabled by ALLOW_TEST_KEYS=1. Payments are running in test mode only; remove ALLOW_TEST_KEYS before switching to live keys."
      : "";
    return { payouts, payoutsAuto: coreRef.gateway.payouts, payoutSetupWarning, testModeWarning };
  },
  adminCollections: ["payouts"],
};
