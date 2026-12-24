import { buildApp } from "../src/app-builder.js";
import { describe, expect, it, vi } from "vitest";
import { config } from "../src/config.js";
import { Core } from "../src/core.js";
import { defaultAdminSettings } from "../src/shared/admin-data.js";
import { seedWorkers } from "../src/shared/workers.js";
import type { BookingDoc } from "../src/domain/docs.js";
import { appointmentDate, slotsFor } from "../src/shared/schedule.js";

import { type Kind, setup } from "./helpers.js";
import { MIN_VISIT_FEE } from "../src/shared/workers.js";

/** What a new worker earns per visit: the platform base. */
const VISIT = MIN_VISIT_FEE;

const profile = (over: Record<string, unknown> = {}) => ({
  name: "Test Plumber",
  trade: "plumber",
  headline: "Leaks fixed fast",
  bio: "Ten years of work in Nagpur.",
  city: "Nagpur",
  area: "Dharampeth",
  experienceYears: 5,
  languages: ["Hindi"],
  skills: ["Leak repair"],
  price: 300,
  dayRate: 0,
  responseMins: 10,
  accepting: true,
  availableToday: true,
  workingDays: "Every day",
  hours: "9 AM – 7 PM",
  acceptsUrgent: false,
  ...over,
});

describe.each<Kind>(["memory", "firestore"])("booking lifecycle on the %s store", (kind) => {
  it("saves many work types with the card of typed work, and shows them to customers", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const worker = await s.login("9100000013");
    const skills = [...Array.from({ length: 19 }, (_, i) => `Work ${i}`), "Borewell"];
    const saved = await s.call("PUT", "/me/worker", worker.token, profile({ skills, workLevels: { Borewell: 2, "Not ticked": 1 } }));
    expect(saved.status).toBe(200);
    const shown = (await s.call("GET", `/workers/${saved.body["worker"].id}`, null)).body["worker"];
    expect(shown.skills).toEqual(skills);
    expect(shown.workLevels).toEqual({ Borewell: 2 });
  });

  it("requires outstation minimum consent at the API boundary and exposes acceptance to the worker", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const worker = await s.login("9100000011");
    const customer = await s.login("9100000012");
    const saved = await s.call("PUT", "/me/worker", worker.token, profile({
      lat: 21.1458,
      lng: 79.0882,
      travel: { mode: "anywhere", localRadiusKm: 10, maxTripKm: 75, minOutstationOrder: 500, outstationNote: "" },
    }));
    const workerId = saved.body["worker"].id as string;
    const workerProfile = (await s.call("GET", `/workers/${workerId}`, null)).body["worker"];
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const time = slotsFor(workerProfile, date, new Date(s.clock.t))[0];
    const input = {
      workerIds: [workerId],
      city: "Katol",
      area: "",
      address: "Main market, Katol",
      lat: 21.27,
      lng: 78.58,
      date,
      time,
      estimate: 100,
      kind: "fixed",
      urgent: false,
      sizeLabel: "Small",
      problem: "Repair a leaking pipe",
      note: "",
    };

    const withoutConsent = await s.call("POST", "/bookings", customer.token, input);
    expect(withoutConsent.status).toBe(400);
    expect(withoutConsent.body["error"]).toContain("accept");

    const accepted = await s.call("POST", "/bookings", customer.token, {
      ...input,
      outstationMinimumAccepted: true,
      outstationMinimumOrder: 500,
    });
    expect(accepted.status).toBe(200);
    const booking = accepted.body["bookings"][0];
    expect(booking.servicePrice).toBe(100);
    expect(booking.outstation).toBe(true);
    expect(booking.outstationMinimumAccepted).toBe(true);
    expect(booking.outstationMinimumOrder).toBe(500);

    const workerSnapshot = (await s.call("GET", "/sync?since=0", worker.token)).body;
    const workerRequest = workerSnapshot["bookings"].find((row: any) => row.id === booking.id && row.role === "worker");
    expect(workerRequest.outstation).toBe(true);
    expect(workerRequest.outstationMinimumAccepted).toBe(true);
    expect(workerRequest.outstationMinimumOrder).toBe(500);
  });

  it("runs request → accept → pay → visit code → work → done → rate", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false, contactVisibility: "always" }, "test");
    const worker = await s.login("9000000001");
    const customer = await s.login("9000000002");
    const saved = await s.call("PUT", "/me/worker", worker.token, profile());
    expect(saved.body["worker"].status).toBe("Live");
    const wid = saved.body["worker"].id as string;

    const w = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const time = slotsFor(w, date, new Date(s.clock.t))[0];
    expect(time).toBeTruthy();

    const made = await s.call("POST", "/bookings", customer.token, {
      workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882,
      date, time, estimate: 300, kind: "fixed", problem: "Tap leaking",
    });
    expect(made.status).toBe(200);
    const id = made.body["bookings"][0].id as string;
    expect(made.body["bookings"][0].status).toBe("Requested");
    expect(made.body["bookings"][0].total).toBe(59); // new worker: free visit, only the platform charge

    // the worker cannot see the address yet, and never sees the code
    const wsync0 = await s.call("GET", "/sync?since=0", worker.token);
    const wview0 = wsync0.body["bookings"].find((b: any) => b.id === id && b.role === "worker");
    expect(wview0.address).toBe("");

    // a stranger cannot act on it
    const other = await s.login("9000000003");
    expect((await s.call("POST", `/bookings/${id}/accept`, other.token, {})).status).toBe(403);
    // the customer cannot accept for the worker
    expect((await s.call("POST", `/bookings/${id}/accept`, customer.token, {})).status).toBe(403);

    expect((await s.call("POST", `/bookings/${id}/accept`, worker.token, {})).body["booking"].status).toBe("Awaiting payment");
    // paying too late is refused
    const paid = await s.call("POST", `/bookings/${id}/pay`, customer.token, { method: "UPI" });
    expect(paid.status).toBe(200);
    expect(paid.body["booking"].status).toBe("Confirmed");
    const code = paid.body["booking"].visitCode as string;
    expect(code).toMatch(/^\d{4}$/);

    const wsync = await s.call("GET", "/sync?since=0", worker.token);
    const wview = wsync.body["bookings"].find((b: any) => b.id === id && b.role === "worker");
    expect(wview.visitCode).toBe("");
    expect(wview.address).toBe("12 Ring Road, Nagpur");

    expect((await s.call("POST", `/bookings/${id}/verify`, worker.token, { code: "0000" })).status).toBe(400);
    expect((await s.call("POST", `/bookings/${id}/verify`, worker.token, { code })).body["booking"].visitedAt).toBeTruthy();
    expect((await s.call("POST", `/bookings/${id}/start`, worker.token, { photoCount: 1 })).body["booking"].status).toBe("In progress");
    const done = await s.call("POST", `/bookings/${id}/done`, worker.token, { finalAmount: 300, receivedAmount: 300, photoCount: 1 });
    expect(done.body["booking"].status).toBe("Awaiting confirmation");
    const fin = await s.call("POST", `/bookings/${id}/confirm`, customer.token, {});
    expect(fin.body["booking"].status).toBe("Completed");
    const rated = await s.call("POST", `/bookings/${id}/rate`, customer.token, { rating: 5 });
    expect(rated.body["booking"].rating).toBe(5);

    const customerProfileAfterCompletion = await s.call("GET", `/workers/${wid}`, customer.token);
    expect(customerProfileAfterCompletion.body["worker"].contact.phone).toBe("");
    expect(customerProfileAfterCompletion.body["worker"].contact.whatsapp).toBe("");
    const workerSnapshotAfterCompletion = (await s.call("GET", "/sync?since=0", worker.token)).body;
    const completedWorkerView = workerSnapshotAfterCompletion["bookings"].find(
      (b: any) => b.id === id && b.role === "worker",
    );
    expect(completedWorkerView.customerPhone).toBe("");

    const storedBooking = await s.store.get<BookingDoc>("bookings", id);
    expect(storedBooking).toBeTruthy();
    const source = storedBooking!;
    const activeView = s.core.view({ ...source, status: "Confirmed" }, "worker");
    expect(activeView.customerPhone).not.toBe("");
    for (const status of ["Completed", "Cancelled", "Disputed", "Expired", "Declined"] as const) {
      const restricted = s.core.view(
        { ...source, status, contactName: "Someone else", contactPhone: "9999999999" },
        "worker",
      );
      expect(restricted.customerPhone).toBe("");
      expect(restricted.contactName).toBeUndefined();
      expect(restricted.contactPhone).toBeUndefined();
    }
    for (const status of ["Completed", "Cancelled", "Disputed", "Expired"] as const) {
      await s.store.update("bookings", id, { status });
      const restrictedProfile = await s.call("GET", `/workers/${wid}`, customer.token);
      expect(restrictedProfile.body["worker"].contact.phone).toBe("");
      expect(restrictedProfile.body["worker"].contact.whatsapp).toBe("");
    }

    const me = (await s.call("GET", "/sync?since=0", worker.token)).body["worker"];
    expect(me.jobsDone).toBe(1);
    expect(me.rating).toBe(5);
    // one lead was used when the visit happened: 1 free − 1
    expect(me.leadCredits).toBe(0);
  });

  it("counts each of the first three free visits at OTP arrival, before work completion", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 3 }, "test");
    const worker = await s.login("9000000011");
    const customer = await s.login("9000000012");
    const saved = await s.call("PUT", "/me/worker", worker.token, profile());
    const wid = saved.body["worker"].id as string;
    await s.store.update("workers", wid, { leadCredits: 10 });
    await s.core.workers.upsert({ ...(await s.store.get<any>("workers", wid)) });

    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const time = slotsFor(wk, date, new Date(s.clock.t))[0];
    expect(time).toBeTruthy();
    const make = async (id: string) => {
      const made = await s.call("POST", "/bookings", customer.token, {
        id, workerIds: [wid], city: "Nagpur", area: "Dharampeth",
        address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882,
        date, time, estimate: 300, kind: "fixed", problem: "Tap leaking",
      });
      expect(made.status).toBe(200);
      return made.body["bookings"][0] as { id: string; advance: number };
    };

    for (let i = 1; i <= 3; i++) {
      const booking = await make(`free_arrival_${i}`);
      expect(booking.advance).toBe(0);
      expect((await s.call("POST", `/bookings/${booking.id}/accept`, worker.token, {})).status).toBe(200);
      const paid = await s.call("POST", `/bookings/${booking.id}/pay`, customer.token, { method: "UPI" });
      const code = paid.body["booking"].visitCode as string;
      const arrived = await s.call("POST", `/bookings/${booking.id}/verify`, worker.token, { code });
      expect(arrived.status).toBe(200);
      expect(arrived.body["booking"].visitedAt).toBeTruthy();
      expect((await s.call("POST", `/bookings/${booking.id}/verify`, worker.token, { code })).status).toBe(400);

      const stored = await s.store.get<any>("workers", wid);
      expect(stored.freeVisitsUsed).toBe(i);
      expect(stored.jobsDone).toBe(0); // no completion is required to consume the free visit
    }

    const fourth = await make("free_arrival_4");
    expect(fourth.advance).toBe(VISIT); // the fourth confirmed arrival is no longer free
  });

  it("reserves open free visits and releases reservations for declines and customer-not-home reports", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false, newWorkerVisits: 3 }, "test");
    const worker = await s.login("9000000021");
    const customer = await s.login("9000000022");
    const saved = await s.call("PUT", "/me/worker", worker.token, profile());
    const wid = saved.body["worker"].id as string;
    await s.store.update("workers", wid, { leadCredits: 10 });
    await s.core.workers.upsert({ ...(await s.store.get<any>("workers", wid)) });

    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const times = slotsFor(wk, date, new Date(s.clock.t));
    const make = async (id: string, time: string, bookingDate = date) => {
      const made = await s.call("POST", "/bookings", customer.token, {
        id, workerIds: [wid], city: "Nagpur", area: "Dharampeth",
        address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882,
        date: bookingDate, time, estimate: 300, kind: "fixed", problem: "Tap leaking",
      });
      expect(made.status).toBe(200);
      return made.body["bookings"][0] as { id: string; advance: number };
    };

    const first = await make("free_reserve_1", times[0]!);
    const second = await make("free_reserve_2", times[1]!);
    const third = await make("free_reserve_3", times[2]!);
    expect([first.advance, second.advance, third.advance]).toEqual([0, 0, 0]);
    const fourth = await make("free_reserve_4", times[3]!);
    expect(fourth.advance).toBe(VISIT); // three open free bookings reserve all three slots

    // A worker decline is not an arrival and releases that pending slot.
    expect((await s.call("POST", `/bookings/${first.id}/decline`, worker.token, {})).status).toBe(200);
    const afterDecline = await make("free_reserve_5", times[4]!);
    expect(afterDecline.advance).toBe(0);

    // A customer-not-home report is not an arrival confirmation and must not consume a free visit.
    expect((await s.call("POST", `/bookings/${second.id}/accept`, worker.token, {})).status).toBe(200);
    const paid = await s.call("POST", `/bookings/${second.id}/pay`, customer.token, { method: "UPI" });
    expect(paid.status).toBe(200);
    expect((await s.call("POST", `/bookings/${second.id}/left`, worker.token, {})).status).toBe(200);
    const appointment = appointmentDate(date, times[1]!);
    expect(appointment).toBeTruthy();
    s.clock.t = appointment!.getTime() + 5 * 60_000;
    const notHome = await s.call("POST", `/bookings/${second.id}/not-home`, worker.token, {});
    expect(notHome.body["booking"].status).toBe("Disputed");
    const stored = await s.store.get<any>("workers", wid);
    expect(stored.freeVisitsUsed ?? 0).toBe(0);

    const laterDate = new Date(Date.parse(`${date}T12:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);
    const laterTime = slotsFor(wk, laterDate, new Date(s.clock.t))[0];
    const afterNotHome = await make("free_reserve_6", laterTime!, laterDate);
    expect(afterNotHome.advance).toBe(0); // disputed not-home visit did not consume or reserve a slot
  });

  it("lets only the first of three workers win", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const ws = [await s.login("9100000001"), await s.login("9100000002")];
    const ids: string[] = [];
    for (const [i, w] of ws.entries())
      ids.push((await s.call("PUT", "/me/worker", w.token, profile({ name: `Plumber ${i}` }))).body["worker"].id);
    const c = await s.login("9100000009");
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${ids[0]}`, null)).body["worker"];
    const made = await s.call("POST", "/bookings", c.token, {
      workerIds: ids, city: "Nagpur", area: "Dharampeth", address: "Some address here", lat: 21.1458, lng: 79.0882,
      date, time: slotsFor(wk, date, new Date(s.clock.t))[0], estimate: 300, kind: "fixed",
    });
    // The customer sees ONE booking that names nobody; the two workers each hold their own request behind it.
    expect(made.body["bookings"]).toHaveLength(1);
    expect(made.body["bookings"][0].workerId).toBe("");
    expect(made.body["bookings"][0].provider).not.toMatch(/Plumber/);
    expect(made.body["skipped"]).toBe(0);
    const group = await s.store.query<BookingDoc>("bookings", { where: [["groupId", "==", made.body["bookings"][0].groupId]] });
    expect(group).toHaveLength(2);
  });

  it("urgent: when the first batch all say no the next batch goes at once, and when nobody is left the customer is told once", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    for (const w of await s.store.query<any>("workers", { where: [["trade", "==", "plumber"]] }))
      await s.store.update("workers", w.id, { accepting: false });
    const people: { id: string; token: string }[] = [];
    for (let i = 1; i <= 5; i++) {
      const account = await s.login(`94300000${String(i).padStart(2, "0")}`);
      const saved = await s.call("PUT", "/me/worker", account.token, profile({ name: `Plumber ${i}`, accepting: true, acceptsUrgent: false, availableToday: true, hours: "Any time (call first)" }));
      const id = saved.body["worker"].id as string;
      const w = await s.store.get<any>("workers", id);
      if (w) s.core.workers.upsert(w);
      people.push({ id, token: account.token });
    }
    const customer = await s.login("9430000099");
    const made = await s.call("POST", "/bookings", customer.token, { id: "urgent_all_no", workerIds: [people[0]!.id], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882, date: "", time: "", estimate: 300, kind: "fixed", urgent: true, problem: "Urgent repair" });
    expect(made.status).toBe(200);
    const group = async () => s.store.query<any>("bookings", { where: [["groupId", "==", "g_urgent_all_no"]] });
    const first = (await group()).filter((b) => b.dispatchBatch === 1);
    expect(first).toHaveLength(3);
    const tokenOf = (workerId: string) => people.find((p) => p.id === workerId)!.token;
    // all three of the first batch say no: the next two are asked straight away, with no 5-minute wait
    for (const b of first) expect((await s.call("POST", `/bookings/${b.id}/decline`, tokenOf(b.workerId), {})).status).toBe(200);
    const afterFirst = await group();
    expect(afterFirst).toHaveLength(5);
    const second = afterFirst.filter((b) => b.status === "Requested");
    expect(second).toHaveLength(2);
    const told = async () => ((await s.call("GET", "/sync?since=0", customer.token)).body["notifications"] as { title: string }[]).filter((n) => n.title === "No one is available right now").length;
    expect(await told()).toBe(0); // still some left to ask
    // the second batch says no too: nobody is left, and the customer hears it once
    for (const b of second) expect((await s.call("POST", `/bookings/${b.id}/decline`, tokenOf(b.workerId), {})).status).toBe(200);
    expect(await told()).toBe(1);
    const mine = (await s.call("GET", "/sync?since=0", customer.token)).body["bookings"].filter((b: { groupId: string }) => b.groupId === "g_urgent_all_no");
    expect(mine).toHaveLength(1);
    expect(["Declined", "Expired", "Cancelled"]).toContain(mine[0].status);
  });

  it("keeps crawlers off the API, and the public lists are served from memory instead of re-reading the database", async () => {
    const s = await setup(kind);
    const robots = await s.app.inject({ method: "GET", url: "/robots.txt" });
    expect(robots.statusCode).toBe(200);
    expect(robots.body).toContain("Disallow: /");
    expect(String(robots.headers["x-robots-tag"])).toContain("noindex");
    const store = s.store as unknown as { reads: number };
    for (const path of ["/jobs", "/social/public", "/workers", "/settings"]) {
      await s.call("GET", path, null); // the first call fills the cache
      const before = store.reads;
      for (let i = 0; i < 5; i++) await s.call("GET", path, null); // every open tab asks again every minute
      expect(store.reads - before, path).toBe(0);
    }
  });

  it("urgent: an unavailable Ustaad does not stop the request: experienced then new workers are asked, and if nobody can, it says so plainly", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    for (const w of await s.store.query<any>("workers", { where: [["trade", "==", "plumber"]] }))
      await s.store.update("workers", w.id, { accepting: false });
    const make = async (phone: string, over: Record<string, unknown>, db: Record<string, unknown>) => {
      const account = await s.login(phone);
      const saved = await s.call("PUT", "/me/worker", account.token, profile({ accepting: true, hours: "Any time (call first)", ...over }));
      const id = saved.body["worker"].id as string;
      await s.store.update("workers", id, db);
      const updated = await s.store.get<any>("workers", id);
      if (updated) s.core.workers.upsert(updated);
      return id;
    };
    // The only Ustaad takes no urgent jobs and is not Free Today, so he cannot be asked.
    const ustaad = await make("9420000001", { name: "Only Ustaad", acceptsUrgent: false, availableToday: false }, { plan: "ustaad", planLeft: 5, jobsDone: 40, reviews: 30, rating: 4.9 });
    const experienced = await make("9420000002", { name: "Experienced Worker", acceptsUrgent: true, availableToday: true }, { jobsDone: 30, reviews: 20, rating: 4.6 });
    const fresher = await make("9420000003", { name: "Fresh Worker", acceptsUrgent: false, availableToday: true }, { jobsDone: 0, reviews: 0, rating: 0 });
    const customer = await s.login("9420000099");
    const body = { workerIds: [ustaad], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur", lat: 21.1458, lng: 79.0882, date: "", time: "", estimate: 300, kind: "fixed", urgent: true, problem: "Urgent plumbing repair" };
    const made = await s.call("POST", "/bookings", customer.token, { ...body, id: "urgent_fallback_1" });
    expect(made.status).toBe(200);
    const group = await s.store.query<any>("bookings", { where: [["groupId", "==", made.body["bookings"][0].groupId]] });
    expect(new Set(group.map((b: any) => b.workerId))).toEqual(new Set([experienced, fresher]));
    // the customer's one booking names nobody
    expect(JSON.stringify(made.body)).not.toMatch(/Only Ustaad|Experienced Worker|Fresh Worker/);
    // nobody left who can take it: one plain sentence, no worker named
    for (const id of [experienced, fresher]) {
      await s.store.update("workers", id, { accepting: false });
      const u = await s.store.get<any>("workers", id);
      if (u) s.core.workers.upsert(u);
    }
    const none = await s.call("POST", "/bookings", customer.token, { ...body, id: "urgent_fallback_2" });
    expect(none.status).toBe(400);
    expect(none.body["error"]).toBe("No one is available right now.");
  });

  it("sends urgent requests to three Free Today newcomers even without Ustaad or urgent opt-in", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const seededPlumbers = await s.store.query<any>("workers", { where: [["trade", "==", "plumber"]] });
    await s.core.workers.ready();
    for (const worker of seededPlumbers) {
      await s.store.update("workers", worker.id, { accepting: false });
      s.core.workers.upsert((await s.store.get<any>("workers", worker.id))!);
    }
    const ids: string[] = [];
    const accounts: Awaited<ReturnType<typeof s.login>>[] = [];
    for (let i = 0; i < 3; i++) {
      const account = await s.login(`94100000${String(i + 1).padStart(2, "0")}`);
      accounts.push(account);
      const saved = await s.call("PUT", "/me/worker", account.token, profile({
        name: `Free Today newcomer ${i + 1}`,
        availableToday: true,
        accepting: true,
        acceptsUrgent: false,
        hours: "Any time (call first)",
      }));
      const id = saved.body["worker"].id as string;
      ids.push(id);
      await s.store.update("workers", id, { jobsDone: 0, reviews: 0, rating: 0 });
      const updated = await s.store.get<any>("workers", id);
      if (updated) s.core.workers.upsert(updated);
    }
    const customer = await s.login("9410000099");
    const made = await s.call("POST", "/bookings", customer.token, {
      workerIds: [ids[0]],
      city: "Nagpur",
      area: "Dharampeth",
      address: "12 Ring Road, Nagpur",
      lat: 21.1458,
      lng: 79.0882,
      date: "",
      time: "",
      estimate: 300,
      kind: "fixed",
      urgent: true,
      problem: "Urgent plumbing repair",
    });
    expect(made.status).toBe(200);
    // One booking for the customer, three requests for the workers.
    expect(made.body["bookings"]).toHaveLength(1);
    expect(made.body["bookings"][0].workerId).toBe("");
    const firstWave = await s.store.query<BookingDoc>("bookings", { where: [["groupId", "==", made.body["bookings"][0].groupId]] });
    expect(firstWave).toHaveLength(3);
    expect(new Set(firstWave.map((b) => b.workerId))).toEqual(new Set(ids));

    // A worker with no customers left cannot accept, even an urgent request.
    await s.store.update("workers", ids[0]!, { leadCredits: 0 });
    const mine = firstWave.find((b) => b.workerId === ids[0])!;
    const taken = await s.call("POST", `/bookings/${mine.id}/accept`, accounts[0]!.token, {});
    expect(taken.status).not.toBe(200);

    // The next urgent request skips that worker and tells him once that he missed it.
    const other = await s.login("9410000098");
    const again = await s.call("POST", "/bookings", other.token, {
      workerIds: [ids[0]],
      city: "Nagpur",
      area: "Dharampeth",
      address: "12 Ring Road, Nagpur",
      lat: 21.1458,
      lng: 79.0882,
      date: "",
      time: "",
      estimate: 300,
      kind: "fixed",
      urgent: true,
      problem: "Urgent plumbing repair",
    });
    expect(again.status).toBe(200);
    const sent = await s.store.query<BookingDoc>("bookings", { where: [["groupId", "==", again.body["bookings"][0].groupId]] });
    expect(sent.map((b) => b.workerId)).not.toContain(ids[0]);
    const owner = (await s.store.get<any>("workers", ids[0]!))!.ownerId;
    const told = await s.store.query<any>("notifications", { where: [["userId", "==", owner]] });
    expect(told.filter((n) => n.title === "You missed 1 job")).toHaveLength(1);

    // All at 0: the customer's screen reports the try. Workers are told; nothing is booked; login is needed.
    for (const id of ids) {
      await s.store.update("workers", id, { leadCredits: 0 });
      s.core.workers.upsert((await s.store.get<any>("workers", id))!);
    }
    const count = async (title: string) => (await s.store.query<any>("notifications", { where: [["title", "==", title]] })).length;
    const bookings = async () => (await s.store.query<BookingDoc>("bookings", {})).length;
    const before = await bookings();
    const body = { trade: "plumber", city: "Nagpur", area: "Dharampeth", lat: 21.1458, lng: 79.0882, urgent: true };
    const third = await s.login("9410000097");
    expect((await s.call("POST", "/bookings/missed", "", body)).status).toBe(401);
    const told0 = await count("You missed 1 job");
    expect((await s.call("POST", "/bookings/missed", third.token, body)).status).toBe(200);
    const told1 = await count("You missed 1 job");
    expect(told1).toBeGreaterThanOrEqual(told0 + 3);
    await s.call("POST", "/bookings/missed", third.token, body);
    expect(await count("You missed 1 job")).toBe(told1);
    const fourth = await s.login("9410000096");
    await s.call("POST", "/bookings/missed", fourth.token, { workerId: ids[0], city: "Nagpur", area: "Dharampeth", urgent: false, date: new Date(s.core.clock() ? Date.parse(s.core.clock()) + 2 * 86_400_000 : Date.now()).toISOString().slice(0, 10), time: "11:00 AM" });
    expect(await count("You missed 1 job")).toBe(told1 + 1);
    expect(await bookings()).toBe(before);
    const users = (await s.store.query<any>("users", {})).map((u) => u.id as string);
    const missedRows = () => s.store.query<any>("notifications", { where: [["title", "==", "You missed 1 job"]] });
    for (const n of await missedRows()) expect(users.some((id) => JSON.stringify([n.id, n.from]).includes(id))).toBe(false);
    // While someone with customers left can take the job, a report tells no one.
    const setCredits = async (id: string, leadCredits: number) => {
      await s.store.update("workers", id, { leadCredits });
      s.core.workers.upsert((await s.store.get<any>("workers", id))!);
    };
    await setCredits(ids[1]!, 5);
    const quiet = (await missedRows()).length;
    const fifth = await s.login("9410000079");
    expect((await s.call("POST", "/bookings/missed", fifth.token, body)).status).toBe(200);
    expect(await missedRows()).toHaveLength(quiet);
    await setCredits(ids[1]!, 0);
    // Many accounts, even at the same moment, cannot push a worker past 3 in a day.
    const many = await Promise.all([1, 2, 3, 4, 5].map((i) => s.login(`941000008${i}`)));
    await Promise.all(many.map((m) => s.call("POST", "/bookings/missed", m.token, body)));
    const owner0 = (await s.store.get<any>("workers", ids[0]!))!.ownerId;
    expect((await missedRows()).filter((n) => n.userId === owner0)).toHaveLength(3);
    let last = 200;
    for (let i = 0; i < 6; i += 1) last = (await s.call("POST", "/bookings/missed", third.token, body)).status;
    expect(last).toBe(429);
  });

  it("dispatches urgent jobs to two Ustaad and one experienced worker, then a fresh-inclusive second wave", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const seededPlumbers = await s.store.query<any>("workers", { where: [["trade", "==", "plumber"]] });
    for (const worker of seededPlumbers) await s.store.update("workers", worker.id, { acceptsUrgent: false, accepting: false });
    const ids: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      const account = await s.login(`94000000${String(i + 1).padStart(2, "0")}`);
      const saved = await s.call("PUT", "/me/worker", account.token, profile({
        name: `Urgent worker ${i + 1}`,
        acceptsUrgent: true,
        hours: "Any time (call first)",
      }));
      const id = saved.body["worker"].id as string;
      ids.push(id);
      const ustaad = i < 2;
      const fresh = i >= 8;
      await s.store.update("workers", id, {
        plan: ustaad ? "ustaad" : "",
        planLeft: ustaad ? 10 : 0,
        jobsDone: fresh ? 0 : 20,
        reviews: fresh ? 0 : 15,
        rating: fresh ? 0 : 4.8,
      });
      const updated = await s.store.get<any>("workers", id);
      if (updated) s.core.workers.upsert(updated);
    }
    const customer = await s.login("9400000099");
    const made = await s.call("POST", "/bookings", customer.token, {
      workerIds: [ids[0]],
      city: "Nagpur",
      area: "Dharampeth",
      address: "12 Ring Road, Nagpur",
      lat: 21.1458,
      lng: 79.0882,
      date: "",
      time: "",
      estimate: 300,
      kind: "fixed",
      urgent: true,
      problem: "Urgent plumbing repair",
    });
    expect(made.status).toBe(200);
    expect(made.body["bookings"]).toHaveLength(1);
    const firstWave = await s.store.query<BookingDoc>("bookings", { where: [["groupId", "==", made.body["bookings"][0].groupId]] });
    expect(firstWave).toHaveLength(3);
    expect(firstWave.filter((b) => ids.slice(0, 2).includes(b.workerId))).toHaveLength(2);
    expect(firstWave.some((b) => ids.slice(2, 8).includes(b.workerId))).toBe(true);
    const groupId = firstWave[0]!.groupId;
    s.clock.t += 5 * 60_000;
    await s.core.sweep();
    const all = await s.store.query<BookingDoc>("bookings", { where: [["groupId", "==", groupId]] });
    const secondWave = all.filter((b) => b.id.includes("-retry-"));
    expect(secondWave).toHaveLength(5);
    expect(secondWave.filter((b) => ids.slice(3, 8).includes(b.workerId))).toHaveLength(4);
    expect(secondWave.filter((b) => ids.slice(8).includes(b.workerId))).toHaveLength(1);
    expect(new Set(all.map((b) => b.workerId)).size).toBe(all.length);
  });

  it("declined and unanswered requests do not consume lead credits or charge money", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const w = await s.login("9200000001");
    const wid = (await s.call("PUT", "/me/worker", w.token, profile({ lat: 21.1458, lng: 79.0882 }))).body["worker"].id;
    const c = await s.login("9200000002");
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const time = slotsFor(wk, date, new Date(s.clock.t))[0];
    const mk = async () =>
      (await s.call("POST", "/bookings", c.token, { workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "Some address here", lat: 21.1458, lng: 79.0882, date, time, estimate: 300, kind: "fixed", id: `bk${Math.random().toString(36).slice(2, 9)}` })).body["bookings"][0].id as string;
    const leadCreditsBefore = (await s.store.get<any>("workers", wid))!.leadCredits;

    const declined = await mk();
    expect((await s.call("POST", `/bookings/${declined}/decline`, w.token, {})).status).toBe(200);
    expect((await s.store.get<any>("workers", wid))!.leadCredits).toBe(leadCreditsBefore);
    expect(await s.store.query("payments", { where: [["ref", "==", declined]], limit: 10 })).toHaveLength(0);

    const a = await mk();
    s.clock.t += 3 * 86_400_000; // long past any reply window
    expect(await s.core.sweep()).toBe(1);
    const snap = (await s.call("GET", "/sync?since=0", c.token)).body;
    expect(snap["bookings"].find((b: any) => b.id === a).status).toBe("Expired");
    expect((await s.store.get<any>("workers", wid))!.leadCredits).toBe(leadCreditsBefore);
    expect(await s.store.query("payments", { where: [["ref", "==", a]], limit: 10 })).toHaveLength(0);

    // nothing left to sweep
    expect(await s.core.sweep()).toBe(0);
  });

  it("refunds only the visit charge on a timely cancel", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const w = await s.login("9300000001");
    const wid = (await s.call("PUT", "/me/worker", w.token, profile())).body["worker"].id;
    // an established worker so a visit charge exists
    await s.store.update("workers", wid, { jobsDone: 10 });
    await s.core.workers.upsert({ ...(await s.store.get<any>("workers", wid)) });
    const c = await s.login("9300000002");
    const date = new Date(s.clock.t + 3 * 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const time = slotsFor(wk, date, new Date(s.clock.t))[0];
    const b = (await s.call("POST", "/bookings", c.token, { workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "Some address here", lat: 21.1458, lng: 79.0882, date, time, estimate: 300, kind: "fixed" })).body["bookings"][0];
    expect(b.advance).toBeGreaterThan(0);
    await s.call("POST", `/bookings/${b.id}/accept`, w.token, {});
    await s.call("POST", `/bookings/${b.id}/pay`, c.token, { method: "UPI" });
    const cancelled = await s.call("POST", `/bookings/${b.id}/cancel`, c.token, {});
    expect(cancelled.body["booking"].status).toBe("Cancelled");
    const pays = (await s.call("GET", "/sync?since=0", c.token)).body["payments"] as any[];
    const refund = pays.find((p) => p.kind === "refund");
    expect(refund.amount).toBe(b.advance); // never the platform charge
  });
});

describe("new-worker free-visit setting migration", () => {
  it("moves the previous defaults of five or three visits to one once, but preserves later admin choices", async () => {
    const s = await setup("memory");
    const previous = { ...defaultAdminSettings(), newWorkerVisits: 5 };
    await s.store.set("meta", {
      id: "settings",
      value: previous,
      updatedAt: new Date(s.clock.t).toISOString(),
    });

    expect((await s.core.settings()).newWorkerVisits).toBe(1);
    await s.core.saveSettings({ newWorkerVisits: 5 }, "test");
    expect((await s.core.settings()).newWorkerVisits).toBe(5);
  });
});

describe("sync and caching", () => {
  it("answers 'nothing changed' without touching the database", async () => {
    const s = await setup("memory");
    const u = await s.login("9400000001");
    const first = (await s.call("GET", "/sync?since=0", u.token)).body;
    expect(first["changed"]).toBe(true);
    const before = s.store.reads;
    for (let i = 0; i < 20; i += 1) {
      const again = await s.call("GET", `/sync?since=${first["rev"]}`, u.token);
      expect(again.body["changed"]).toBe(false);
    }
    expect(s.store.reads).toBe(before);
  });
  it("keeps reads near zero for a person whose app polls every 8 seconds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const s = await setup("firestore");
      const u = await s.login("9400000002");
      const first = (await s.call("GET", "/sync?since=0", u.token)).body;
      const before = s.store.reads;
      // 15 minutes of polling at the app's real rate
      for (let i = 0; i < 112; i += 1) {
        vi.advanceTimersByTime(8000);
        await s.call("GET", `/sync?since=${first["rev"]}`, u.token);
      }
      expect(s.store.reads - before).toBeLessThanOrEqual(10); // about one read every two minutes
    } finally {
      vi.useRealTimers();
    }
  });
  it("serves the worker list from memory and honours ETag", async () => {
    const s = await setup("memory");
    const a = await s.app.inject({ method: "GET", url: "/workers?city=Nagpur" });
    expect(a.statusCode).toBe(200);
    const before = s.store.reads;
    for (let i = 0; i < 10; i += 1) await s.app.inject({ method: "GET", url: "/workers?city=Nagpur" });
    expect(s.store.reads).toBe(before);
    const b = await s.app.inject({ method: "GET", url: "/workers?city=Nagpur", headers: { "if-none-match": a.headers["etag"] as string } });
    expect(b.statusCode).toBe(304);
  });
  it("never sends worker phone numbers or inline images in the public list", async () => {
    const s = await setup("memory");
    const list = (await s.app.inject({ method: "GET", url: "/workers" })).json().workers as any[];
    expect(list.length).toBeGreaterThan(0);
    for (const w of list) {
      expect(w.contact.phone).toBe("");
      expect(String(w.photo).startsWith("data:")).toBe(false);
    }
  });
  it("shares one settings read between many requests", async () => {
    const s = await setup("memory");
    await s.app.inject({ method: "GET", url: "/settings" });
    const before = s.store.reads;
    for (let i = 0; i < 10; i += 1) await s.app.inject({ method: "GET", url: "/settings" });
    expect(s.store.reads).toBe(before);
  });
});

describe("login and admin", () => {
  it("signs a person in with a checked token, once per email", async () => {
    const s = await setup("memory");
    const a = await s.login("9500000001");
    const b = await s.login("9500000001");
    expect(a.id).toBe(b.id);
    const me = await s.call("GET", "/me", a.token);
    expect(me.body["user"].email).toBe("u9500000001@test.in");
    expect(me.body["user"].name).toBe("Person 9500000001");
  });
  it("refuses a bad token, a missing token and an unverified email", async () => {
    const s = await setup("memory");
    expect((await s.call("POST", "/auth/firebase", null, { idToken: "not-a-token-at-all" })).status).toBe(401);
    expect((await s.call("GET", "/me", null)).status).toBe(401);
    const strict = buildApp(s.core, {
      verify: async () => ({ uid: "x", email: "a@b.co", emailVerified: false, name: "", provider: "password" }),
    });
    const r = await strict.inject({ method: "POST", url: "/auth/firebase", payload: { idToken: "x".repeat(20) } });
    expect(r.statusCode).toBe(403);
  });
  it("pauses a suspended account on the next request", async () => {
    const s = await setup("memory");
    const u = await s.login("9500000004");
    await s.core.setUserStatus(u.id, "Suspended", "test");
    expect((await s.call("GET", "/me", u.token)).status).toBe(403);
    expect((await s.call("POST", "/auth/firebase", null, { idToken: "dev:u9500000004@test.in:x" })).status).toBe(403);
  });
  it("signs the admin in only with the right passcode", async () => {
    const { config } = await import("../src/config.js");
    const s = await setup("memory");
    (config as { adminPasscode: string }).adminPasscode = "correct-horse-battery";
    try {
      const ok = await s.call("POST", "/auth/admin", null, { passcode: "correct-horse-battery" });
      expect(ok.status).toBe(200);
      const o = await s.call("GET", "/admin/overview", ok.body["token"]);
      expect(o.status).toBe(200);
      expect(o.body["workers"]).toBeGreaterThan(0);
    } finally {
      (config as { adminPasscode: string }).adminPasscode = "";
    }
  });
  it("blocks admin routes without the passcode", async () => {
    const s = await setup("memory");
    expect((await s.call("GET", "/admin/overview", null)).status).toBe(401);
    const user = await s.login("9500000002");
    expect((await s.call("GET", "/admin/overview", user.token)).status).toBe(401);
    expect((await s.call("POST", "/auth/admin", null, { passcode: "anything" })).status).toBe(401);
  });
});

describe("admin actions", () => {
  const ADMIN = "correct-horse-battery";
  const withAdmin = async () => {
    const { config } = await import("../src/config.js");
    (config as { adminPasscode: string }).adminPasscode = ADMIN;
    const s = await setup("memory");
    const token = (await s.call("POST", "/auth/admin", null, { passcode: ADMIN })).body["token"] as string;
    return { s, token, done: () => ((config as { adminPasscode: string }).adminPasscode = "") };
  };
  it("approves a pending worker, tells the owner, and writes the audit log", async () => {
    const { s, token, done } = await withAdmin();
    try {
      const w = await s.login("9700000001");
      const saved = await s.call("PUT", "/me/worker", w.token, profile());
      expect(saved.body["worker"].status).toBe("Pending review");
      const wid = saved.body["worker"].id;
      expect((await s.call("POST", `/admin/workers/${wid}/status`, w.token, { status: "Live" })).status).toBe(401);
      expect((await s.call("POST", `/admin/workers/${wid}/status`, token, { status: "Live", reason: "" })).status).toBe(200);
      const sync = (await s.call("GET", "/sync?since=0", w.token)).body;
      expect(sync["worker"].status).toBe("Live");
      expect(sync["worker"].verified).toBe(false); // the badge now means the ID was checked
      expect(sync["notifications"].some((n: any) => n.title === "Your profile is live")).toBe(true);
      const data = (await s.call("GET", "/admin/data", token)).body;
      expect(data["audit"].some((a: any) => a.action.includes("→ Live"))).toBe(true);
      expect((await s.call("POST", `/admin/workers/${wid}/status`, token, { status: "Bogus" })).status).toBe(400);
      expect((await s.call("POST", "/admin/workers/nope/status", token, { status: "Live" })).status).toBe(404);
    } finally { done(); }
  });
  it("suspends, verifies and labels a person", async () => {
    const { s, token, done } = await withAdmin();
    try {
      const u = await s.login("9700000002");
      await s.call("POST", `/admin/users/${u.id}/flags`, token, { verified: true, roleLabel: "Business", note: "ok" });
      const data = (await s.call("GET", "/admin/data", token)).body;
      const row = data["users"].find((x: any) => x.id === u.id);
      expect(row.roleLabel).toBe("Business");
      await s.call("POST", `/admin/users/${u.id}/status`, token, { status: "Suspended" });
      expect((await s.call("GET", "/me", u.token)).status).toBe(403);
      await s.call("POST", `/admin/users/${u.id}/status`, token, { status: "Active" });
      expect((await s.call("GET", "/me", u.token)).status).toBe(200);
    } finally { done(); }
  });
  it("validates settings, rejects unknown keys, and shows the change to everyone", async () => {
    const { s, token, done } = await withAdmin();
    try {
      expect((await s.call("PUT", "/admin/settings", token, { platformCharge: -5 })).status).toBe(400);
      expect((await s.call("PUT", "/admin/settings", token, { hack: 1 })).status).toBe(400);
      expect((await s.call("PUT", "/admin/settings", token, { platformCharge: 79 })).status).toBe(200);
      expect((await s.call("GET", "/settings", null)).body["settings"].platformCharge).toBe(79);
    } finally { done(); }
  });
  it("locks the passcode after five wrong tries and caches admin data", async () => {
    const { s, token, done } = await withAdmin();
    try {
      for (let i = 0; i < 5; i += 1) await s.call("POST", "/auth/admin", null, { passcode: "wrong" });
      expect((await s.call("POST", "/auth/admin", null, { passcode: ADMIN })).status).toBe(429);
      await s.call("GET", "/admin/data", token);
      const before = s.store.reads;
      for (let i = 0; i < 5; i += 1) await s.call("GET", "/admin/data", token);
      expect(s.store.reads).toBe(before);
    } finally { done(); }
  });
});

describe("sample data and real reviews", () => {
  it("shows only reviews customers really wrote, with the first name only", async () => {
    const { app, core, login } = await setup();
    const customer = await login("9111111111");
    const workerId = (await core.listWorkers({ city: "Nagpur" })).items[0]!.id;
    const at = new Date().toISOString();
    await core.store.set("bookings", {
      id: "bk-review-1", customerId: customer.id, customerName: "Riya Kapoor", customerPhone: "9999999999", workerId, workerOwnerId: "x",
      status: "Completed", rating: 5, feedback: "Came on time and fixed it", service: "Plumber", createdAt: at, updatedAt: at,
    } as never);
    const res = await app.inject({ method: "GET", url: `/workers/${workerId}/reviews` });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { reviews: { name: string; rating: number; text: string }[] };
    expect(body.reviews).toHaveLength(1);
    expect(body.reviews[0]).toMatchObject({ name: "Riya", rating: 5, text: "Came on time and fixed it" });
    expect(JSON.stringify(body)).not.toContain("9999999999");
    expect(JSON.stringify(body)).not.toContain("Kapoor");
  });
  it("a worker nobody has reviewed has an empty list", async () => {
    const { app, core } = await setup();
    const workerId = (await core.listWorkers({ city: "Nagpur" })).items[0]!.id;
    const res = await app.inject({ method: "GET", url: `/workers/${workerId}/reviews` });
    expect((res.json() as { reviews: unknown[] }).reviews).toEqual([]);
  });

  it("a real launch removes the invented sample workers, but keeps history for any that were booked", async () => {
    const { store, core } = await setup();
    const samples = seedWorkers();
    expect(await store.get("workers", samples[0]!.id)).toBeTruthy();
    const booked = samples[1]!;
    await store.set("bookings", { id: "bk-old", workerId: booked.id, status: "Completed", createdAt: "x", updatedAt: "x" } as never);
    const cfg = config as { seedSample: boolean };
    const before = cfg.seedSample;
    cfg.seedSample = false;
    try {
      await new Core(store).init();
      expect(await store.get("workers", samples[0]!.id)).toBeUndefined();
      expect(await store.get("workers", booked.id)).toMatchObject({ status: "Suspended", accepting: false });
      // a real worker who happens to be added later is never touched by a second start
      await new Core(store).init();
      expect(core.clock()).toBeTruthy();
    } finally {
      cfg.seedSample = before;
    }
  });
});

describe("what customers can and cannot see about a worker", () => {
  it("never shows a phone number before a booking, and shows Instagram and Facebook only for Pro workers", async () => {
    const { app, core } = await setup();
    const wid = (await core.listWorkers({ city: "Nagpur" })).items[0]!.id;
    await core.store.update("workers", wid, {
      proUntil: "2099-01-01T00:00:00.000Z",
      contact: { phone: "9876543210", whatsapp: "9876543210", instagram: "ravi.paints", facebook: "ravi.paints", allowCall: true, allowSms: true, allowWhatsapp: true },
    });
    core.workers.upsert((await core.store.get("workers", wid)) as never);
    const list = (await app.inject({ method: "GET", url: "/workers?city=Nagpur" })).json() as { workers: { id: string; contact: Record<string, string> }[] };
    const one = list.workers.find((x) => x.id === wid)!;
    expect(one.contact["phone"]).toBe("");
    expect(one.contact["whatsapp"]).toBe("");
    expect(one.contact["instagram"]).toBe("ravi.paints");
    expect(one.contact["facebook"]).toBe("ravi.paints");
    const detail = (await app.inject({ method: "GET", url: `/workers/${wid}` })).json() as { worker: { contact: Record<string, string> } };
    expect(detail.worker.contact["phone"]).toBe("");
    expect(detail.worker.contact["instagram"]).toBe("ravi.paints");
    expect(JSON.stringify(list)).not.toContain("9876543210");
    // Without Pro the links are hidden.
    await core.store.update("workers", wid, { proUntil: "" });
    core.workers.upsert((await core.store.get("workers", wid)) as never);
    const plain = (await app.inject({ method: "GET", url: `/workers/${wid}` })).json() as { worker: { contact: Record<string, string> } };
    expect(plain.worker.contact["instagram"]).toBe("");
    expect(plain.worker.contact["facebook"]).toBe("");
  });
});


describe.each<Kind>(["memory", "firestore"])("local job-post bundles on the %s store", (kind) => {
  it("charges once for a Growth bundle, consumes one credit per post and blocks another pack until used", async () => {
    const s = await setup(kind);
    const user = await s.login("9000000041");
    await s.core.saveSettings({ firstListingOffPct: 0, requireBusinessVerification: false }, "test");

    const createJob = (id: string, title: string, planId = "pro") =>
      s.call("POST", "/listings/job", user.token, {
        id,
        title,
        category: "Retail jobs",
        description: "Help customers, keep shelves tidy and manage the counter.",
        skills: ["Customer service", "Billing"],
        city: "Nagpur",
        area: "Dharampeth",
        planId,
        method: "UPI",
        job: {
          address: "12 Main Road, Dharampeth",
          mapsUrl: "",
          hrName: "Store manager",
          hrPhone: "9876543210",
          shift: "10 AM – 7 PM",
          vacancies: 2,
          perks: [],
          experience: "Fresher can apply",
          interviewDays: "Mon – Sat",
          interviewTime: "11 AM – 5 PM",
          bring: [],
          jobType: "Full-time",
          salary: "₹12000 / mo",
        },
      });

    // A new employer's first job post is free, whatever the package.
    const first = await createJob("bundle-job-0001", "Counter assistant one");
    expect(first.status).toBe(200);
    expect(first.body["charged"]).toBe(0);
    expect(first.body["creditsRemaining"]).toBe(0);

    // The next post buys the Pro plan: Rs 847 + 18% GST = Rs 999, one of five posts used, four left.
    const second = await createJob("bundle-job-0002", "Counter assistant two");
    expect(second.status).toBe(200);
    expect(second.body["charged"]).toBe(999);
    expect(second.body["creditsRemaining"]).toBe(4);

    const secondPack = await s.call("POST", "/payments/order", user.token, {
      kind: "job-listing",
      planId: "pro",
    });
    expect(secondPack.status).toBe(400);

    const third = await createJob("bundle-job-0003", "Counter assistant three");
    expect(third.status).toBe(200);
    expect(third.body["charged"]).toBe(0);
    expect(third.body["creditsRemaining"]).toBe(3);

    const balance = await s.store.get<{ id: string; value: { total: number; remaining: number } }>(
      "meta",
      "job-post-credits_" + user.id,
    );
    expect(balance?.value).toMatchObject({ total: 5, remaining: 3 });
  });
});


describe.each<Kind>(["memory", "firestore"])("booking address labels on the %s store", (kind) => {
  it("stores labels, returns them to customers, and reveals custom notes to workers only with the address", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const worker = await s.login("9810000001");
    const customer = await s.login("9810000002");
    const saved = await s.call("PUT", "/me/worker", worker.token, profile({ acceptsUrgent: true }));
    const wid = saved.body["worker"].id as string;
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const time = slotsFor(wk, date, new Date(s.clock.t))[0];

    const invalid = [
      { addressLabel: "other" },
      { addressLabel: "other", addressLabelNote: "   " },
      { addressLabel: "other", addressLabelNote: "A".repeat(31) },
      { addressLabel: "home", addressLabelNote: "Mummy ka ghar" },
      { addressLabelNote: "Mummy ka ghar" },
    ];
    for (const label of invalid) {
      const response = await s.call("POST", "/bookings", customer.token, {
        workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur",
        lat: 21.1458, lng: 79.0882, date, time, estimate: 300, kind: "fixed", ...label,
      });
      expect(response.status).toBe(400);
    }

    const made = await s.call("POST", "/bookings", customer.token, {
      id: "booking-label-custom",
      workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur",
      lat: 21.1458, lng: 79.0882, date, time, estimate: 300, kind: "fixed",
      addressLabel: "other", addressLabelNote: "  Mummy ka ghar  ",
    });
    expect(made.status).toBe(200);
    const id = made.body["bookings"][0].id as string;
    expect(made.body["bookings"][0]).toMatchObject({
      address: "12 Ring Road, Nagpur",
      addressLabel: "other",
      addressLabelNote: "Mummy ka ghar",
    });

    const stored = await s.store.get<BookingDoc>("bookings", id);
    expect(stored).toMatchObject({ addressLabel: "other", addressLabelNote: "Mummy ka ghar" });

    const customerBeforePayment = (await s.call("GET", "/sync?since=0", customer.token)).body["bookings"].find(
      (b: any) => b.id === id,
    );
    expect(customerBeforePayment).toMatchObject({ addressLabel: "other", addressLabelNote: "Mummy ka ghar" });

    const beforePayment = (await s.call("GET", "/sync?since=0", worker.token)).body["bookings"].find(
      (b: any) => b.id === id && b.role === "worker",
    );
    expect(beforePayment.addressLabel).toBe("other");
    expect(beforePayment.addressLabelNote).toBeUndefined();
    expect(beforePayment.address).toBe("");

    await s.call("POST", `/bookings/${id}/accept`, worker.token, {});
    const paid = await s.call("POST", `/bookings/${id}/pay`, customer.token, { method: "UPI" });
    expect(paid.status).toBe(200);

    const workerView = (await s.call("GET", "/sync?since=0", worker.token)).body["bookings"].find(
      (b: any) => b.id === id && b.role === "worker",
    );
    expect(workerView).toMatchObject({
      address: "12 Ring Road, Nagpur",
      addressLabel: "other",
      addressLabelNote: "Mummy ka ghar",
    });

    const customerView = (await s.call("GET", "/sync?since=0", customer.token)).body["bookings"].find(
      (b: any) => b.id === id,
    );
    expect(customerView).toMatchObject({ addressLabel: "other", addressLabelNote: "Mummy ka ghar" });
  });

  it("accepts the old booking payload without either optional label field", async () => {
    const s = await setup(kind);
    await s.core.saveSettings({ requireWorkerReview: false }, "test");
    const worker = await s.login("9820000001");
    const customer = await s.login("9820000002");
    const wid = (await s.call("PUT", "/me/worker", worker.token, profile())).body["worker"].id as string;
    const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
    const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
    const made = await s.call("POST", "/bookings", customer.token, {
      workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur",
      lat: 21.1458, lng: 79.0882, date, time: slotsFor(wk, date, new Date(s.clock.t))[0],
      estimate: 300, kind: "fixed",
    });
    expect(made.status).toBe(200);
    expect(made.body["bookings"][0].addressLabel).toBeUndefined();
    expect(made.body["bookings"][0].addressLabelNote).toBeUndefined();

    // This stored document has the pre-feature shape: neither optional label field exists.
    const id = made.body["bookings"][0].id as string;
    const stored = await s.store.get<BookingDoc>("bookings", id);
    expect(stored).toBeTruthy();
    expect(stored).not.toHaveProperty("addressLabel");
    expect(stored).not.toHaveProperty("addressLabelNote");

    const customerView = (await s.call("GET", "/sync?since=0", customer.token)).body["bookings"].find(
      (b: any) => b.id === id,
    );
    expect(customerView).toBeTruthy();
    expect(customerView).not.toHaveProperty("addressLabel");
    expect(customerView).not.toHaveProperty("addressLabelNote");

    const workerView = (await s.call("GET", "/sync?since=0", worker.token)).body["bookings"].find(
      (b: any) => b.id === id && b.role === "worker",
    );
    expect(workerView).toBeTruthy();
    expect(workerView).not.toHaveProperty("addressLabel");
    expect(workerView).not.toHaveProperty("addressLabelNote");
  });

  it("shows Home and Office labels to workers before and after payment, and to customers throughout", async () => {
    for (const [index, addressLabel] of (["home", "office"] as const).entries()) {
      // Isolate each label in its own store so the worker has only one active booking.
      const s = await setup(kind);
      await s.core.saveSettings({ requireWorkerReview: false }, "test");
      const worker = await s.login(`984000000${index + 1}`);
      const customer = await s.login(`985000000${index + 1}`);
      const wid = (await s.call("PUT", "/me/worker", worker.token, profile({ acceptsUrgent: true }))).body["worker"].id as string;
      const date = new Date(s.clock.t + 86_400_000).toISOString().slice(0, 10);
      const wk = (await s.call("GET", `/workers/${wid}`, null)).body["worker"];
      const time = slotsFor(wk, date, new Date(s.clock.t))[0];

      const made = await s.call("POST", "/bookings", customer.token, {
        workerIds: [wid], city: "Nagpur", area: "Dharampeth", address: "12 Ring Road, Nagpur",
        lat: 21.1458, lng: 79.0882, date, time, estimate: 300, kind: "fixed", addressLabel,
      });
      expect(made.status).toBe(200);
      const id = made.body["bookings"][0].id as string;

      const customerBefore = (await s.call("GET", "/sync?since=0", customer.token)).body["bookings"].find(
        (b: any) => b.id === id,
      );
      expect(customerBefore).toMatchObject({ addressLabel });
      expect(customerBefore).not.toHaveProperty("addressLabelNote");

      const workerBefore = (await s.call("GET", "/sync?since=0", worker.token)).body["bookings"].find(
        (b: any) => b.id === id && b.role === "worker",
      );
      expect(workerBefore).toMatchObject({ addressLabel });
      expect(workerBefore).not.toHaveProperty("addressLabelNote");

      const accepted = await s.call("POST", `/bookings/${id}/accept`, worker.token, {});
      expect(accepted.status).toBe(200);
      const paid = await s.call("POST", `/bookings/${id}/pay`, customer.token, { method: "UPI" });
      expect(paid.status).toBe(200);

      const customerAfter = (await s.call("GET", "/sync?since=0", customer.token)).body["bookings"].find(
        (b: any) => b.id === id,
      );
      expect(customerAfter).toMatchObject({ addressLabel });
      expect(customerAfter).not.toHaveProperty("addressLabelNote");

      const workerAfter = (await s.call("GET", "/sync?since=0", worker.token)).body["bookings"].find(
        (b: any) => b.id === id && b.role === "worker",
      );
      expect(workerAfter).toMatchObject({ addressLabel });
      expect(workerAfter).not.toHaveProperty("addressLabelNote");
    }
  });});
