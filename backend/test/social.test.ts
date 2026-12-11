import { describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { conversationId } from "../src/domain/social.js";
import { type Kind, setup } from "./helpers.js";

const ADMIN = "correct-horse-battery";

describe.each<Kind>(["memory", "firestore"])("social on the %s store", (kind) => {
  it("chat: only members, unread counts, phone block, idempotent ids, rate limit", async () => {
    const s = await setup(kind);
    const a = await s.login("chata");
    const b = await s.login("chatb");
    const c = await s.login("chatc");
    expect((await s.call("POST", "/conversations", null, { withUserId: b.id })).status).toBe(401);
    expect((await s.call("POST", "/conversations", a.token, { withUserId: a.id })).status).toBe(400);
    expect((await s.call("POST", "/conversations", a.token, { withUserId: "nobody-here" })).status).toBe(404);
    const made = await s.call("POST", "/conversations", a.token, { withUserId: b.id, role: "Plumber", topic: "Tap repair" });
    const cid = conversationId(a.id, b.id, "Tap repair");
    expect(made.body["id"]).toBe(cid);
    // opening again from the other side gives the same thread
    expect((await s.call("POST", "/conversations", b.token, { withUserId: a.id, topic: "Tap repair" })).body["id"]).toBe(cid);

    expect((await s.call("POST", `/conversations/${cid}/messages`, c.token, { id: "m_stranger", text: "hi" })).status).toBe(404);
    expect((await s.call("POST", `/conversations/${cid}/messages`, a.token, { id: "m_phone1", text: "call 9876543210" })).status).toBe(400);
    expect((await s.call("POST", `/conversations/${cid}/messages`, a.token, { id: "m_empty1", text: "   " })).status).toBe(400);
    expect((await s.call("POST", `/conversations/${cid}/messages`, a.token, { id: "m_one11", text: "Hello! Are you available?" })).status).toBe(200);
    // before a booking only ready-made messages pass; split numbers and usernames are caught
    expect((await s.call("POST", `/conversations/${cid}/messages`, a.token, { id: "m_free11", text: "my own words here" })).status).toBe(400);
    expect((await s.call("POST", `/conversations/${cid}/messages`, a.token, { id: "m_user11", text: "aman_gupta" })).status).toBe(400);
    // sending the same message id again does not duplicate it or add unread
    await s.call("POST", `/conversations/${cid}/messages`, a.token, { id: "m_one11", text: "Hello! Are you available?" });

    const bSnap = (await s.call("GET", "/sync?since=0", b.token)).body["x"]["social"];
    expect(bSnap.conversations).toHaveLength(1);
    const cv = bSnap.conversations[0];
    expect(cv.withUserId).toBe(a.id);
    expect(cv.unread).toBe(1);
    expect(cv.messages).toEqual([expect.objectContaining({ id: "m_one11", own: false })]);
    const aSnap = (await s.call("GET", "/sync?since=0", a.token)).body["x"]["social"];
    expect(aSnap.conversations[0].messages[0].own).toBe(true);
    expect(aSnap.conversations[0].name).toBe("Person chatb");
    expect(aSnap.conversations[0].role).toBe("Plumber");
    expect(((await s.call("GET", "/sync?since=0", c.token)).body["x"]["social"].conversations)).toHaveLength(0);

    // b was notified once, reads, unread resets
    expect((await s.call("POST", `/conversations/${cid}/read`, c.token, {})).status).toBe(404);
    await s.call("POST", `/conversations/${cid}/read`, b.token, {});
    expect((await s.call("GET", "/sync?since=0", b.token)).body["x"]["social"].conversations[0].unread).toBe(0);
    const notes = (await s.call("GET", "/sync?since=0", b.token)).body["notifications"] as { kind: string }[];
    expect(notes.filter((n) => n.kind === "message")).toHaveLength(1);

    // rate limit: 30/min
    let last = 200;
    for (let i = 0; i < 32; i++) last = (await s.call("POST", `/conversations/${cid}/messages`, b.token, { id: `m_fast${i}x`, text: `msg ${i}` })).status;
    expect(last).toBe(429);
    // only the latest 40 are kept
    expect((await s.call("GET", "/sync?since=0", a.token)).body["x"]["social"].conversations[0].messages.length).toBeLessThanOrEqual(40);
  });

  it("job chat: an employer and a seeker talk freely; worker chats keep the rules", async () => {
    const s = await setup(kind);
    const hr = await s.login("jobchathr");
    const seeker = await s.login("jobchatseeker");
    const made = await s.call("POST", "/conversations", seeker.token, { withUserId: hr.id, role: "Employer", topic: "Counter staff", kind: "job" });
    const cid = made.body["id"] as string;
    // not locked, any words, even a number: nobody is booking anything here
    const free = await s.call("POST", `/conversations/${cid}/messages`, seeker.token, { id: "jm_1", text: "Can I come for the interview on Monday? My number is 9876543210." });
    expect(free.status).toBe(200);
    const listed = (await s.call("GET", "/sync?since=0", hr.token)).body["x"]["social"].conversations.find((c: { id: string }) => c.id === cid);
    expect(listed.kind).toBe("job");
    expect(listed.open).toBe(true);
    // a worker and customer chat with no booking is still locked to ready-made messages
    const other = await s.call("POST", "/conversations", seeker.token, { withUserId: hr.id, role: "Plumber", topic: "Tap repair" });
    const locked = await s.call("POST", `/conversations/${other.body["id"]}/messages`, seeker.token, { id: "jm_2", text: "Come tomorrow, please." });
    expect(locked.status).toBe(400);
  });

  it("reviews, reports, tickets, categories and suggestions", async () => {
    (config as { adminPasscode: string }).adminPasscode = ADMIN;
    try {
      const s = await setup(kind);
      const admin = (await s.call("POST", "/auth/admin", null, { passcode: ADMIN })).body["token"] as string;
      const u = await s.login("socu");
      const v = await s.login("socv");

      // public data starts with seeded categories and is cacheable
      const pub = await s.call("GET", "/social/public", null);
      expect(pub.body["categories"].length).toBeGreaterThan(3);
      expect(pub.body["reviews"]).toEqual([]);

      // reviews: one per person per shop, updating replaces
      expect((await s.call("POST", "/shops/shop_x1/review", null, { rating: 5, text: "Great food here" })).status).toBe(401);
      expect((await s.call("POST", "/shops/shop_x1/review", u.token, { rating: 9, text: "Great food here" })).status).toBe(400);
      expect((await s.call("POST", "/shops/shop_x1/review", u.token, { rating: 5, text: "x" })).status).toBe(400);
      expect((await s.call("POST", "/shops/shop_x1/review", u.token, { rating: 5, text: "call me 9876543210" })).status).toBe(400);
      await s.call("POST", "/shops/shop_x1/review", u.token, { rating: 5, text: "Great food here" });
      await s.call("POST", "/shops/shop_x1/review", u.token, { rating: 4, text: "Still good, slower now" });
      await s.call("POST", "/shops/shop_x1/review", v.token, { rating: 3, text: "Average place overall" });
      const after = (await s.call("GET", "/social/public", null)).body["reviews"] as { rating: number; userId?: string }[];
      expect(after).toHaveLength(2);
      expect(after.some((r) => r.rating === 4)).toBe(true);
      expect(after.every((r) => r.userId === undefined)).toBe(true);

      // reports
      const rep = { id: "rep_aaa1", targetType: "Listing", targetId: "l1", targetName: "Fake shop", reason: "Scam", details: "Asked money" };
      expect((await s.call("POST", "/reports", u.token, { ...rep, targetType: "Nope" })).status).toBe(400);
      expect((await s.call("POST", "/reports", u.token, rep)).status).toBe(200);
      expect((await s.call("POST", "/reports", u.token, rep)).status).toBe(200); // same id: idempotent
      expect((await s.call("POST", "/reports", v.token, rep)).status).toBe(409); // someone else's id
      expect((await s.call("POST", "/reports", u.token, { ...rep, id: "rep_aaa2" })).status).toBe(409); // already open
      const mine = (await s.call("GET", "/sync?since=0", u.token)).body["x"]["social"].reports;
      expect(mine).toHaveLength(1);
      expect(mine[0].reporterId).toBeUndefined();
      expect((await s.call("POST", "/admin/reports/rep_aaa1", u.token, { status: "Resolved" })).status).toBe(401);
      expect((await s.call("POST", "/admin/reports/rep_aaa1", admin, { status: "Resolved", resolution: "Listing removed" })).status).toBe(200);
      expect((await s.call("GET", "/sync?since=0", u.token)).body["x"]["social"].reports[0].status).toBe("Resolved");

      // tickets
      const tk = { id: "tik_aaa1", subject: "Refund help", message: "My booking was cancelled" };
      expect((await s.call("POST", "/tickets", u.token, { ...tk, message: "x" })).status).toBe(400);
      expect((await s.call("POST", "/tickets", u.token, tk)).status).toBe(200);
      expect((await s.call("POST", "/tickets", v.token, tk)).status).toBe(409);
      // the team sees who wrote it, the writer's own view has no such field
      const seen = ((await s.call("GET", "/admin/data", admin)).body["modules"]["social"] as { tickets: { id: string; sender?: { email: string; kind: string } }[] }).tickets.find((x) => x.id === "tik_aaa1");
      expect(seen?.sender?.email).toMatch(/@test\.in$/);
      expect(seen?.sender?.kind).toBeTruthy();
      expect((await s.call("GET", "/sync?since=0", u.token)).body["x"]["social"].tickets[0].sender).toBeUndefined();
      expect((await s.call("POST", "/admin/tickets/tik_aaa1/answer", u.token, { answer: "ok" })).status).toBe(401);
      expect((await s.call("POST", "/admin/tickets/tik_aaa1/answer", admin, { answer: "Refund sent to wallet." })).status).toBe(200);
      const t = (await s.call("GET", "/sync?since=0", u.token)).body["x"]["social"].tickets[0];
      expect(t.status).toBe("Answered");
      expect(t.answer).toBe("Refund sent to wallet.");
      expect((await s.call("GET", "/sync?since=0", v.token)).body["x"]["social"].tickets).toHaveLength(0);

      // categories + suggestions
      const categoryPayload = { name: "Tailoring", slug: "tailoring", icon: "scissors", image: "https://example.test/tailoring.jpg" };
      expect((await s.call("POST", "/admin/categories", u.token, categoryPayload)).status).toBe(401);
      expect((await s.call("POST", "/admin/categories", admin, categoryPayload)).status).toBe(200);
      expect((await s.call("POST", "/admin/categories", admin, { ...categoryPayload, name: "Tailoring service" })).status).toBe(409);
      expect((await s.call("POST", "/admin/categories/tailoring", admin, {
        name: "Decoration", slug: "decoration", icon: "sparkles", image: "https://example.test/decoration.jpg",
      })).status).toBe(200);
      const edited = (await s.call("GET", "/social/public", null)).body["categories"] as { id: string; name: string; slug?: string; icon?: string; image?: string }[];
      expect(edited.find((c) => c.id === "tailoring")).toMatchObject({
        name: "Decoration", slug: "decoration", icon: "sparkles", image: "https://example.test/decoration.jpg",
      });
      expect((await s.call("DELETE", "/admin/categories/tailoring", u.token)).status).toBe(401);
      expect((await s.call("DELETE", "/admin/categories/tailoring", admin)).status).toBe(200);
      const cats = (await s.call("GET", "/social/public", null)).body["categories"] as { id: string; enabled: boolean }[];
      expect(cats.find((c) => c.id === "tailoring")?.enabled).toBe(false);
      await s.store.set("suggestions", { id: "sug_t1", name: "Kite repair", nameLower: "kite repair", parent: "", requestedBy: "u", requesterId: u.id, from: "x", status: "Pending", mergedInto: "", createdAt: s.core.clock() });
      expect((await s.call("POST", "/admin/suggestions/sug_t1", admin, { decision: "merge" })).status).toBe(400);
      expect((await s.call("POST", "/admin/suggestions/sug_t1", admin, { decision: "approve" })).status).toBe(200);
      expect((await s.call("POST", "/admin/suggestions/sug_t1", admin, { decision: "reject" })).status).toBe(409);
      expect(((await s.call("GET", "/social/public", null)).body["categories"] as { name: string }[]).some((c) => c.name === "Kite repair")).toBe(true);
      const ad = (await s.call("GET", "/admin/data", admin)).body;
      expect(JSON.stringify(ad)).toContain("Refund help");
    } finally {
      (config as { adminPasscode: string }).adminPasscode = "";
    }
  });
});

import { findSplitLeak } from "../src/shared/contact.js";
describe("split number detection", () => {
  it("joins short numeric messages", () => {
    expect(findSplitLeak(["34", "98", "21", "55"], "77")).toBe("phone");
    expect(findSplitLeak(["hello", "34"], "ok")).toBeNull();
    expect(findSplitLeak(["34", "thanks", "98"], "21")).toBeNull();
  });
});

import { scoreFraud } from "../src/domain/fraud.js";
describe("fraud rules", () => {
  const base = { now: Date.parse("2026-11-02T10:00:00Z"), bookings: [], accountsOnPhone: 1, leakStrikes: 0 };
  it("scores velocity, churn, collusion and shared phones", () => {
    expect(scoreFraud(base).level).toBe("ok");
    const fast = Array.from({ length: 6 }, () => ({ status: "Requested", createdAt: "2026-11-02T09:30:00Z", workerId: "w", metOnly: false }));
    expect(scoreFraud({ ...base, bookings: fast }).level).toBe("medium");
    const collude = Array.from({ length: 3 }, () => ({ status: "Completed", createdAt: "2026-11-01T09:30:00Z", workerId: "w1", metOnly: true }));
    expect(scoreFraud({ ...base, bookings: collude, accountsOnPhone: 3 }).level).toBe("high");
  });
});
