import { describe, expect, it } from "vitest";
import { Channels } from "../src/channels.js";
import { config } from "../src/config.js";
import { signToken, verifyToken } from "../src/security.js";
import { slotsFor } from "../src/shared/schedule.js";
import { setup } from "./helpers.js";

const profile = {
  name: "Test Plumber", trade: "plumber", headline: "Leaks fixed fast", bio: "Ten years of work in Nagpur.", city: "Nagpur", area: "Dharampeth",
  experienceYears: 5, languages: ["Hindi"], skills: ["Leak repair"], price: 300, dayRate: 0, responseMins: 10, accepting: true,
  availableToday: true, workingDays: "Every day", hours: "9 AM – 7 PM", acceptsUrgent: false,
};

async function bookOne() {
  const s = await setup("memory");
  await s.core.saveSettings({ requireWorkerReview: false }, "test");
  const worker = await s.login("9000000001");
  const customer = await s.login("9000000002");
  const saved = await s.call("PUT", "/me/worker", worker.token, profile);
  const wid = saved.body["worker"].id as string;
  const w = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
  const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
  const time = slotsFor(w, date, new Date(s.clock.t))[0];
  const made = await s.call("POST", "/bookings", customer.token, {
    workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882,
    date, time, estimate: 300, kind: "fixed", problem: "Tap leaking",
  });
  expect(made.status).toBe(200);
  return { s, worker, customer, id: made.body["bookings"][0].id as string };
}
const tokenFor = (id: string, user: string, ttl = 300) => signToken({ k: "respond", b: id, u: user }, config.jwtSecret, ttl);

describe("phone alert for a booking request", () => {
  it("rings and carries Accept / Reject buttons with a token for that one booking", async () => {
    const sent: string[] = [];
    const ch = new Channels(
      async (id) => ({ id, status: "Active", phone: "", pushSubs: ["sub-1"] }) as never,
      async () => undefined,
      { push: { publicKey: "k", privateKey: "p", subject: "mailto:a@b.in" }, sms: config.sms, whatsapp: config.whatsapp, http: (async () => ({ ok: true, status: 200 })) as never, pushSender: async (_s, p) => { sent.push(p); } },
    );
    const soon = new Date(Date.now() + 300_000).toISOString();
    await ch.run({ userId: "u1", kind: "worker", title: "New booking request", text: "Plumber · Dharampeth · about ₹300", to: "/worker?tab=requests", respondable: true, bookingId: "b1", expiresAt: soon });
    await ch.run({ userId: "u1", kind: "payment", title: "Paid", text: "x", to: "/profile" });
    const [req, plain] = sent.map((p) => JSON.parse(p));
    expect(req.urgent).toBe(true);
    expect(req.ring).toBe(true);
    expect(req.actions.map((a: { action: string }) => a.action)).toEqual(["accept", "decline"]);
    expect(req.body).toContain("Dharampeth");
    const t = verifyToken(req.token, config.jwtSecret)!;
    expect(t["b"]).toBe("b1");
    expect(t["u"]).toBe("u1");
    expect((t["exp"] as number) - Date.now() / 1000).toBeLessThanOrEqual(301);
    expect(plain.actions).toBeUndefined();
    expect(plain.token).toBeUndefined();
  });

  it("sends a separate cancel_request push with the original booking notification tag", async () => {
    const sent: { subscription: string; payload: string }[] = [];
    const ch = new Channels(
      async (id) => ({ id, status: "Active", phone: "", pushSubs: ["original-sub"] }) as never,
      async () => undefined,
      { push: { publicKey: "k", privateKey: "p", subject: "mailto:a@b.in" }, sms: config.sms, whatsapp: config.whatsapp, http: (async () => ({ ok: true, status: 200 })) as never, pushSender: async (subscription, payload) => { sent.push({ subscription, payload }); } },
    );
    await ch.sendCancelPush("worker-1", "booking-1");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.subscription).toBe("original-sub");
    expect(JSON.parse(sent[0]!.payload)).toEqual({
      type: "cancel_request",
      bookingId: "booking-1",
      tag: "req-booking-1",
    });
  });

  it("the Accept button answers the booking without a login; wrong, stale or reused buttons do not", async () => {
    const { s, worker, customer, id } = await bookOne();
    expect((await s.call("POST", "/push/respond", null, { token: "x".repeat(40), action: "accept" })).status).toBe(401);
    expect((await s.call("POST", "/push/respond", null, { token: tokenFor(id, worker.id, -10), action: "accept" })).status).toBe(401);
    // a token made for someone else cannot answer this booking
    expect((await s.call("POST", "/push/respond", null, { token: tokenFor(id, customer.id), action: "accept" })).status).toBe(403);
    const ok = await s.call("POST", "/push/respond", null, { token: tokenFor(id, worker.id), action: "accept" });
    expect(ok.status).toBe(200);
    expect(ok.body["status"]).toBe("Awaiting payment");
    // pressing it again (or Reject after Accept) is refused
    const again = await s.call("POST", "/push/respond", null, { token: tokenFor(id, worker.id), action: "decline" });
    expect(again.status).toBeGreaterThanOrEqual(400);
  });

  it("the Reject button declines the booking", async () => {
    const { s, worker, customer, id } = await bookOne();
    const r = await s.call("POST", "/push/respond", null, { token: tokenFor(id, worker.id), action: "decline" });
    expect(r.status).toBe(200);
    expect(r.body["status"]).toBe("Declined");
    const mine = (await s.call("GET", "/sync?since=0", customer.token)).body["bookings"].find((b: any) => b.id === id);
    expect(mine.status).toBe("Declined");
  });
});
