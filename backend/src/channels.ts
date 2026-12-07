// Sending an alert outside the app: browser push (free, VAPID), SMS and WhatsApp (when a provider is set up).
// Each channel switches on only when its keys exist, and a person gets SMS / WhatsApp only after they opt in.
// Sending never blocks or breaks the booking: a failure is reported and forgotten.
import { inBackground } from "./background.js";
import webpush from "web-push";
import { config } from "./config.js";
import type { UserDoc } from "./domain/docs.js";
import { reportError } from "./monitoring.js";
import { signToken } from "./security.js";
import { normalizeIndianMobile } from "./shared/sabkaam.js";

export type Alert = {
  userId: string;
  kind: string;
  title: string;
  text: string;
  to: string;
  /** A booking request: the phone alert gets Accept / Reject buttons that answer it without opening the app. */
  respondable?: boolean;
  bookingId?: string;
  expiresAt?: string;
};
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number }>;
export type PushSender = (subscription: string, payload: string) => Promise<void>;

/** Only things a person acts on go to SMS / WhatsApp, so a text is never noise. */
const TEXT_KINDS = new Set(["booking", "payment", "worker", "job"]);

class Hourly {
  private seen = new Map<string, number[]>();
  allow(key: string, max: number): boolean {
    const now = Date.now();
    const list = (this.seen.get(key) ?? []).filter((t) => now - t < 3_600_000);
    if (list.length >= max) return false;
    list.push(now);
    this.seen.set(key, list);
    return true;
  }
}

export class Channels {
  private readonly cap = new Hourly();
  readonly pushOn: boolean;
  readonly smsOn: boolean;
  readonly whatsappOn: boolean;
  constructor(
    private readonly lookup: (id: string) => Promise<UserDoc | undefined>,
    private readonly dropSub: (userId: string, sub: string) => Promise<void>,
    private readonly opts = {
      push: config.push,
      sms: config.sms,
      whatsapp: config.whatsapp,
      http: fetch as unknown as FetchLike,
      pushSender: undefined as PushSender | undefined,
    },
  ) {
    this.pushOn = Boolean(opts.push.publicKey && opts.push.privateKey) || Boolean(opts.pushSender);
    this.smsOn = Boolean(opts.sms.provider === "msg91" && opts.sms.authKey && opts.sms.templates);
    this.whatsappOn = Boolean(opts.whatsapp.token && opts.whatsapp.phoneId);
    if (opts.push.publicKey && opts.push.privateKey && !opts.pushSender)
      webpush.setVapidDetails(opts.push.subject, opts.push.publicKey, opts.push.privateKey);
  }

  /** Fire and forget a booking-request cancellation to the worker's registered push subscriptions. */
  cancelRequest(userId: string, bookingId: string) {
    inBackground(this.sendCancelPush(userId, bookingId).catch((e) => reportError(e, { where: "booking-cancel-push", bookingId })));
  }

  /** Sends only the cancellation control message; it never invokes SMS or WhatsApp. */
  async sendCancelPush(userId: string, bookingId: string): Promise<void> {
    if (!this.pushOn) return;
    const u = await this.lookup(userId);
    if (!u || u.status !== "Active" || !u.pushSubs?.length) return;
    const payload = JSON.stringify({ type: "cancel_request", bookingId, tag: `req-${bookingId}` });
    for (const sub of u.pushSubs) {
      try {
        if (this.opts.pushSender) await this.opts.pushSender(sub, payload);
        else await webpush.sendNotification(JSON.parse(sub) as webpush.PushSubscription, payload, { TTL: 60, urgency: "high" });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await this.dropSub(u.id, sub).catch(() => undefined);
        else reportError(e, { where: "booking-cancel-push", bookingId });
      }
    }
  }

  /** Fire and forget. */
  deliver(a: Alert) {
    inBackground(this.run(a).catch((e) => reportError(e, { where: "channels" })));
  }
  async run(a: Alert): Promise<{ push: number; sms: boolean; whatsapp: boolean }> {
    const out = { push: 0, sms: false, whatsapp: false };
    if (!this.pushOn && !this.smsOn && !this.whatsappOn) return out;
    const u = await this.lookup(a.userId);
    if (!u || u.status !== "Active") return out;
    const url = a.to.startsWith("/") ? a.to : "/";
    if (this.pushOn && u.pushSubs?.length && this.cap.allow(`push:${u.id}`, 40)) {
      // A booking request rings and carries two buttons. The buttons use a token that can only answer this one booking,
      // for this one worker, and stops working when the request lapses. The payload is end-to-end encrypted.
      const left = a.expiresAt ? Math.floor((Date.parse(a.expiresAt) - Date.now()) / 1000) : 600;
      const ttl = Math.min(900, Math.max(60, left));
      const respond = a.respondable && a.bookingId
        ? {
            urgent: true,
            ring: true,
            bookingId: a.bookingId,
            token: signToken({ k: "respond", b: a.bookingId, u: u.id }, config.jwtSecret, ttl),
            actions: [{ action: "accept", title: "Accept" }, { action: "decline", title: "Reject" }],
          }
        : {};
      const payload = JSON.stringify({ title: a.title, body: a.text.slice(0, 180), url, tag: respond.bookingId ? `req-${respond.bookingId}` : a.kind, ...respond });
      for (const sub of u.pushSubs) {
        try {
          if (this.opts.pushSender) await this.opts.pushSender(sub, payload);
          else await webpush.sendNotification(JSON.parse(sub) as webpush.PushSubscription, payload, { TTL: respond.urgent ? ttl : 3600, urgency: respond.urgent ? "high" : "normal" });
          out.push += 1;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await this.dropSub(u.id, sub).catch(() => undefined);
          else reportError(e, { where: "push" });
        }
      }
    }
    const mobile = normalizeIndianMobile(u.phone);
    if (mobile && TEXT_KINDS.has(a.kind)) {
      if (this.smsOn && u.channels?.sms && this.cap.allow(`sms:${u.id}`, 10)) out.sms = await this.sms(mobile, a);
      if (this.whatsappOn && u.channels?.whatsapp && this.cap.allow(`wa:${u.id}`, 10)) out.whatsapp = await this.whatsapp(mobile, a);
    }
    return out;
  }
  /** MSG91 "flow" API. The template (with its DLT id) has two variables: ##title## and ##text##. */
  private async sms(mobile: string, a: Alert): Promise<boolean> {
    const s = this.opts.sms;
    const r = await this.opts.http("https://control.msg91.com/api/v5/flow/", {
      method: "POST",
      headers: { authkey: s.authKey, "content-type": "application/json" },
      body: JSON.stringify({ template_id: s.templates, short_url: "0", recipients: [{ mobiles: `91${mobile}`, title: a.title.slice(0, 30), text: a.text.slice(0, 80) }] }),
    });
    return r.ok;
  }
  /** WhatsApp Cloud API. Only approved template messages can start a conversation. */
  private async whatsapp(mobile: string, a: Alert): Promise<boolean> {
    const w = this.opts.whatsapp;
    const r = await this.opts.http(`https://graph.facebook.com/v20.0/${encodeURIComponent(w.phoneId)}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${w.token}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to: `91${mobile}`, type: "template",
        template: { name: w.template, language: { code: "en" }, components: [{ type: "body", parameters: [{ type: "text", text: a.title.slice(0, 60) }, { type: "text", text: a.text.slice(0, 200) }] }] },
      }),
    });
    return r.ok;
  }
}
