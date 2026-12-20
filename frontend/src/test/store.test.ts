import { describe, expect, it } from "vitest";
import { YOU_ID } from "@/lib/admin-data";
import {
  cleanText,
  containsPhoneNumber,
  instagramUrl,
  parseFacebook,
  parseInstagram,
  smsUrl,
  telUrl,
  whatsappUrl,
} from "@/lib/contact";
import { bestMapsLink, cityDistanceKm, isSafeMapsUrl, mapsPinUrl } from "@/lib/geo";
import {
  DEFAULT_JOB_PLANS,
  bookingQuote,
  cardBrand,
  isTestFailure,
  isValidUpiId,
  luhnValid,
  planQuote,
  validExpiry,
} from "@/lib/payments";
import {
  isDemoPhone,
  jobs,
  matchesQuery,
  monthlyPay,
  nextApplicationStatus,
  normalizeIndianMobile,
  sampleApplicants,
} from "@/lib/sabkaam";
import {
  type Action,
  bookingProblem,
  initialState,
  isBlocked,
  keywordHit,
  reducer,
  sanitizeSaved,
  shouldHydrateFromStorage,
  visitCodeFor,
  visibleJobs,
  visibleWorkers,
} from "@/lib/store";
import { addDays, appointmentDate, isWorkerLateCancel, isoDate, worksOn } from "@/lib/schedule";
import { getWorkerVerificationCardState } from "@/lib/verification-status";
import {
  type Worker,
  canWorkerCancelBooking,
  adjustedRating,
  pickForMe,
  seedWorkers,
  serveability,
  sortWorkers,
  tradeFromText,
} from "@/lib/workers";

const at = "2026-10-21T09:00:00.000Z";
const run = (actions: Action[], start = initialState()) => actions.reduce(reducer, start);
const workers = seedWorkers();
const nagpurPlumber = workers.find(
  (w) => w.trade === "plumber" && w.city === "Nagpur" && w.status === "Live" && w.accepting,
)!;

/** The first day after `at` the worker works on, as YYYY-MM-DD. */
const workDay = (w: Worker, skip = 1) => {
  let found = 0;
  for (let i = 1; i < 30; i += 1) {
    const d = addDays(new Date(at), i);
    if (worksOn(w, d) && (found += 1) >= skip) return isoDate(d);
  }
  throw new Error("no working day");
};
const book = (over: Partial<Extract<Action, { type: "createBooking" }>> = {}): Action => ({
  type: "createBooking",
  id: "bk-1",
  at,
  workerId: nagpurPlumber.id,
  city: "Nagpur",
  area: "Dharampeth",
  address: "12 Ring Road, Dharampeth",
  mapsUrl: "",
  lat: 21.1458,
  lng: 79.0882,
  date: workDay(nagpurPlumber),
  time: "10:00 AM",
  estimate: 800,
  kind: "fixed",
  urgent: false,
  sizeLabel: "",
  problem: "Tap leaking",
  note: "",
  ...over,
});
const paid = (id = "bk-1"): Action => ({
  type: "confirmPayment",
  id,
  at,
  method: "UPI",
  orderId: "order_x",
  paymentId: "pay_x",
});

const PHOTO = "data:image/jpeg;base64,AAAA";
/** accept → start → worker marks done, for a fixed-price booking. */
const doneSteps = (id: string, amount = 800): Action[] => [
  { type: "startWork", id, at, photos: [PHOTO] } as Action,
  {
    type: "markDone",
    id,
    at: "2026-10-22T09:00:00.000Z",
    finalAmount: amount,
    receivedAmount: 0,
    note: "done",
    photos: [PHOTO],
  } as Action,
];
const accept = (id = "bk-1"): Action => ({
  type: "workerRespondBooking",
  id,
  response: "accept",
  at,
});
/** request → worker says yes → customer pays: Confirmed, with a visit code. */
const confirmed = (over: Partial<Extract<Action, { type: "createBooking" }>> = {}): Action[] => [
  book(over),
  accept(),
  paid(),
];
const visited = (id = "bk-1"): Action => ({
  type: "verifyVisit",
  id,
  code: visitCodeFor(id, at),
  at,
});
/** Confirmed and the worker has reached and entered the code. */
const accepted = (over: Partial<Extract<Action, { type: "createBooking" }>> = {}): Action[] => [
  ...confirmed(over),
  visited(),
];

describe("phone and text rules", () => {
  it("accepts only valid Indian mobile numbers", () => {
    expect(normalizeIndianMobile("98765 43210")).toBe("9876543210");
    expect(normalizeIndianMobile("+91 9876543210")).toBe("9876543210");
    expect(normalizeIndianMobile("1234567890")).toBeNull();
    expect(normalizeIndianMobile("98765")).toBeNull();
  });
  it("keeps a real number that happens to start with 91", () => {
    expect(normalizeIndianMobile("9198765432")).toBe("9198765432");
    expect(normalizeIndianMobile("919198765432")).toBe("9198765432");
  });
  it("never dials sample numbers", () => {
    expect(isDemoPhone("9000012345")).toBe(true);
    expect(isDemoPhone("9876543210")).toBe(false);
  });
  it("builds safe tel, sms and whatsapp links", () => {
    expect(telUrl("98765 43210")).toBe("tel:+919876543210");
    expect(telUrl("abc")).toBe("");
    expect(smsUrl("9876543210", "Hi there")).toBe("sms:+919876543210?&body=Hi%20there");
    expect(whatsappUrl("9876543210", "a b")).toBe("https://wa.me/919876543210?text=a%20b");
  });
  it("parses Instagram and Facebook handles and rejects look-alike links", () => {
    expect(parseInstagram("@riya.photo")).toBe("riya.photo");
    expect(parseInstagram("https://www.instagram.com/riya.photo/")).toBe("riya.photo");
    expect(parseInstagram("https://evil.com/instagram.com/riya")).toBeNull();
    expect(parseInstagram("a b")).toBeNull();
    expect(instagramUrl("javascript:alert(1)")).toBe("");
    expect(parseFacebook("https://facebook.com/riya.studio")).toBe("riya.studio");
  });
  it("catches phone numbers typed into free text and strips control characters", () => {
    expect(containsPhoneNumber("call me on 98765 43210")).toBe(true);
    expect(containsPhoneNumber("Open 9 AM to 6 PM")).toBe(false);
    expect(cleanText("  hi\u0000  there  ", 50)).toBe("hi there");
  });
  it("matches search text loosely and reads monthly pay", () => {
    expect(matchesQuery("Store associate", "store")).toBe(true);
    expect(monthlyPay("₹12,000 / month")).toBeGreaterThan(0);
  });
});

describe("maps links", () => {
  it("accepts only real Google Maps links", () => {
    expect(isSafeMapsUrl("https://maps.app.goo.gl/abc123")).toBe(true);
    expect(isSafeMapsUrl("https://www.google.com/maps/place/Nagpur")).toBe(true);
    expect(isSafeMapsUrl("http://www.google.com/maps/place/x")).toBe(false);
    expect(isSafeMapsUrl("https://google.com.evil.com/maps/x")).toBe(false);
    expect(isSafeMapsUrl("https://user:pw@www.google.com/maps/x")).toBe(false);
    expect(isSafeMapsUrl("javascript:alert(1)")).toBe(false);
  });
  it("builds a pin link and prefers a pasted safe link", () => {
    expect(mapsPinUrl({ lat: 21.1458, lng: 79.0882 })).toContain("query=21.145800,79.088200");
    expect(mapsPinUrl({ lat: 999, lng: 0 })).toBe("");
    expect(bestMapsLink({ pasted: "https://evil.com", lat: 21, lng: 79 })).toContain(
      "google.com/maps",
    );
    expect(bestMapsLink({ pasted: "https://maps.app.goo.gl/x", address: "a" })).toBe(
      "https://maps.app.goo.gl/x",
    );
  });
  it("measures city distance", () => {
    const d = cityDistanceKm("Nagpur", "Mumbai") ?? 0;
    expect(d).toBeGreaterThan(600);
    expect(d).toBeLessThan(900);
    expect(cityDistanceKm("Nagpur", "Nowhere")).toBeNull();
  });
});

describe("money rules", () => {
  it("quotes a booking with an advance, a platform fee and a balance", () => {
    const q = bookingQuote(800);
    expect(q.advance).toBe(160);
    expect(q.fee).toBe(40);
    expect(q.payNow).toBe(200);
    expect(q.balance).toBe(640);
    expect(q.workerPayout).toBe(720);
  });
  it("never lets the advance exceed the estimate and keeps a minimum", () => {
    expect(bookingQuote(250).advance).toBe(99);
    expect(bookingQuote(50).advance).toBe(50);
    expect(bookingQuote(0).payNow).toBe(0 + bookingQuote(0).fee);
  });
  it("preserves job-plan totals without a GST split and keeps the first-listing discount", () => {
    const pro = DEFAULT_JOB_PLANS.find((p) => p.id === "pro")!;
    // The established Pro customer total remains Rs 999 for 5 posts. The first-listing discount applies to one post (a fifth of the price).
    const first = planQuote(pro, true, 50);
    expect(first.discount).toBe(85);
    expect(first.gst).toBe(0);
    expect(first.total).toBe(899);
    expect(planQuote(pro, false, 50).total).toBe(999);
    const full = planQuote(pro, true, 100);
    expect(full.discount).toBe(169);
    expect(full.total).toBe(800);
  });
  it("validates UPI ids and cards like a gateway form", () => {
    expect(isValidUpiId("success@razorpay")).toBe(true);
    expect(isValidUpiId("bad id@upi")).toBe(false);
    expect(luhnValid("4111 1111 1111 1111")).toBe(true);
    expect(luhnValid("4111 1111 1111 1112")).toBe(false);
    expect(cardBrand("4111111111111111")).toBe("Visa");
    expect(validExpiry("01/20")).toBe(false);
    expect(validExpiry("12/99")).toBe(true);
    expect(isTestFailure("UPI", "failure@razorpay")).toBe(true);
    expect(isTestFailure("Card", "4000 0000 0000 0002")).toBe(true);
  });
});

describe("worker travel and ranking", () => {
  const photographer = workers.find(
    (w) => w.trade === "photographer" && w.city === "Nagpur" && w.travel.mode !== "local",
  )!;
  const stayer = workers.find((w) => w.travel.mode === "local" && w.city === "Nagpur")!;
  it("serves its own city and refuses cities a local-only worker does not travel to", () => {
    expect(serveability(stayer, "Nagpur", 0).ok).toBe(true);
    const far = serveability(stayer, "Mumbai", 100000);
    expect(far.ok).toBe(false);
  });
  it("only travels far for a big enough order", () => {
    const small = serveability(photographer, "Mumbai", 500);
    const big = serveability(photographer, "Mumbai", 200000);
    expect(small.ok && !small.needsBudget).toBe(false);
    expect(big.distanceKm).toBeGreaterThan(0);
  });
  it("damps ratings from very few reviews", () => {
    const base = workers[0]!;
    expect(adjustedRating({ ...base, rating: 5, reviews: 1 })).toBeLessThan(
      adjustedRating({ ...base, rating: 4.8, reviews: 200 }),
    );
  });
  it("sorts and picks only from eligible workers", () => {
    const ctx = { city: "Nagpur", area: "Dharampeth" };
    const plumbers = visibleWorkers(initialState()).filter((w) => w.trade === "plumber");
    const sorted = sortWorkers(plumbers, "Best match", ctx);
    expect(sorted.length).toBe(plumbers.length);
    const pick = pickForMe(plumbers, ctx, () => 0);
    expect(pick).not.toBeNull();
    expect(serveability(pick!, "Nagpur", 0).ok).toBe(true);
    expect(pickForMe([], ctx)).toBeNull();
  });
  it("understands trade words", () => {
    expect(tradeFromText("plumber")?.key).toBe("plumber");
    expect(tradeFromText("nal kharab plumbing")?.key).toBe("plumber");
    expect(tradeFromText("zzz")).toBeUndefined();
  });
});

describe("booking and payment flow", () => {
  it("sends a request with nothing charged, then asks for payment only after the worker accepts", () => {
    const s1 = run([book()]);
    expect(s1.bookings[0]?.status).toBe("Requested");
    expect(s1.payments).toHaveLength(0);
    const s2 = run([accept()], s1);
    expect(s2.bookings[0]?.status).toBe("Awaiting payment");
    expect(s2.bookings[0]?.payBy).not.toBe("");
    expect(run([paid()], s1).bookings[0]?.status).toBe("Requested");
    const s3 = run([paid()], s2);
    expect(s3.bookings[0]?.status).toBe("Confirmed");
    expect(s3.bookings[0]?.visitCode).toMatch(/^\d{4}$/);
    expect(s3.payments.some((p) => p.kind === "booking" && p.status === "Paid")).toBe(true);
  });
  it("charges the platform charge plus the visit charge, and no visit charge for a new worker", () => {
    const s = run([book(), accept()]);
    const b = s.bookings[0]!;
    expect(b.fee).toBe(s.adminSettings.platformCharge);
    expect(b.advance).toBeGreaterThan(0);
    expect(b.total).toBe(b.fee + b.advance);
    const fresh = { ...nagpurPlumber, id: "w-new", jobsDone: 0 };
    const withNew = { ...initialState(), workers: [fresh, ...initialState().workers] };
    const n = run(
      [book({ workerId: "w-new" }), accept()].map((a) => a),
      withNew,
    );
    expect(n.bookings[0]?.advance).toBe(0);
    expect(n.bookings[0]?.total).toBe(n.adminSettings.platformCharge);
  });
  it("lets a customer book as many times as they like, even with a new worker", () => {
    const fresh = { ...nagpurPlumber, id: "w-new", jobsDone: 0 };
    const start = { ...initialState(), workers: [fresh, ...initialState().workers] };
    const s = run([book({ workerId: "w-new" })], start);
    expect(
      bookingProblem(s, {
        workerId: "w-new",
        city: "Nagpur",
        estimate: 800,
        address: "12 Ring Road",
        at,
      }),
    ).toBeNull();
    expect(run([book({ id: "bk-2", workerId: "w-new" })], s).bookings).toHaveLength(2);
  });
  it("asks up to three workers; the first to accept wins and the others are released", () => {
    const others = workers.filter(
      (w) =>
        w.id !== nagpurPlumber.id &&
        w.trade === "plumber" &&
        w.city === "Nagpur" &&
        w.status === "Live" &&
        w.accepting,
    );
    expect(others.length).toBeGreaterThan(1);
    const s = run([book({ alsoWorkerIds: others.slice(0, 2).map((w) => w.id) })]);
    expect(s.bookings.length).toBeGreaterThanOrEqual(2);
    const second = s.bookings.find((b) => b.id === "bk-1-2");
    expect(second?.groupId).toBe("bk-1");
    const won = run(
      [{ type: "workerRespondBooking", id: second!.id, response: "accept", at } as Action],
      s,
    );
    expect(won.bookings.find((b) => b.id === second!.id)?.status).toBe("Awaiting payment");
    expect(won.bookings.find((b) => b.id === "bk-1")?.status).toBe("Expired");
    // The slower worker cannot accept any more.
    expect(run([accept()], won).bookings.find((b) => b.id === "bk-1")?.status).toBe("Expired");
  });
  it("releases the worker when the customer does not pay in time, and gives credit back", () => {
    const s0 = { ...initialState(), referral: { ...initialState().referral, credit: 30 } };
    const s1 = run([book(), accept()], s0);
    expect(s1.bookings[0]?.creditUsed).toBe(30);
    expect(s1.referral.credit).toBe(0);
    const late = reducer(s1, { type: "expireStale", at: "2027-01-01T00:00:00.000Z" } as Action);
    expect(late.bookings[0]?.status).toBe("Expired");
    expect(late.referral.credit).toBe(30);
    expect(late.payments).toHaveLength(0);
    // paying after the window is refused
    expect(
      reducer(s1, { ...paid(), at: "2027-01-01T00:00:00.000Z" } as Action).bookings[0]?.status,
    ).toBe("Expired");
  });
  it("releases the visit charge only when the right code is entered", () => {
    const c = run(confirmed());
    const wrong = reducer(c, { type: "verifyVisit", id: "bk-1", code: "0000", at } as Action);
    expect(wrong.bookings[0]?.visitedAt).toBe("");
    const before = c.workers.find((w) => w.id === nagpurPlumber.id)!.leadCredits;
    const ok = run([visited()], c);
    expect(ok.bookings[0]?.visitedAt).not.toBe("");
    expect(ok.bookings[0]?.released).toBe(0); // held until the job is finished
    expect(ok.workers.find((w) => w.id === nagpurPlumber.id)?.leadCredits).toBe(before - 1);
    // no price or work before the visit
    expect(
      reducer(c, { type: "startWork", id: "bk-1", at, photos: [PHOTO] } as Action).bookings[0]
        ?.status,
    ).toBe("Confirmed");
  });
  it("stops a worker with no customers left from accepting, and a pack adds more", () => {
    const me = { ...nagpurPlumber, id: "w-me", ownerId: "u-other", leadCredits: 0 };
    const start = { ...initialState(), workers: [me, ...initialState().workers] };
    // a worker with no customers left cannot be booked, and is hidden from customers
    expect(run([book({ workerId: "w-me" })], start).bookings).toHaveLength(0);
    expect(visibleWorkers(start).some((w) => w.id === "w-me")).toBe(false);
    const pack = {
      type: "buyLeadPack",
      at,
      payment: { amount: 118, gst: 18, method: "UPI", orderId: "o", paymentId: "p" },
    } as Action;
    const mine = {
      ...initialState(),
      workers: [{ ...me, ownerId: YOU_ID }, ...initialState().workers],
    };
    const s = run([pack], mine);
    expect(s.workers.find((w) => w.id === "w-me")?.leadCredits).toBe(
      s.adminSettings.leadPackCredits,
    );
    expect(s.payments.some((p) => p.kind === "lead-pack")).toBe(true);
  });
  it("rejects bookings that fail the rules", () => {
    const s = initialState();
    expect(
      bookingProblem(s, {
        workerId: nagpurPlumber.id,
        city: "Nagpur",
        estimate: 800,
        address: "x",
      }),
    ).toMatch(/address/i);
    expect(
      bookingProblem(s, {
        workerId: "nobody",
        city: "Nagpur",
        estimate: 800,
        address: "12 Ring Road",
      }),
    ).toMatch(/not available/i);
    expect(
      bookingProblem(s, {
        workerId: nagpurPlumber.id,
        city: "Nagpur",
        estimate: 800,
        address: "12 Ring Road",
      }),
    ).toBeNull();
    expect(run([book({ address: "x" })]).bookings).toHaveLength(0);
  });
  it("charges nothing when the worker declines or does not reply", () => {
    const d = run([
      book(),
      { type: "workerRespondBooking", id: "bk-1", response: "decline", at } as Action,
    ]);
    expect(d.bookings[0]?.status).toBe("Declined");
    expect(d.payments).toHaveLength(0);
    const e = reducer(run([book()]), {
      type: "expireStale",
      at: "2027-01-01T00:00:00.000Z",
    } as Action);
    expect(e.bookings[0]?.status).toBe("Expired");
    expect(e.payments).toHaveLength(0);
  });
  it("refunds the visit charge for an early cancel but never the platform charge", () => {
    const s = run([
      ...confirmed(),
      { type: "setBookingStatus", id: "bk-1", status: "Cancelled", at, actor: "user" } as Action,
    ]);
    const refund = s.payments.find((p) => p.kind === "refund");
    expect(s.bookings[0]?.status).toBe("Cancelled");
    expect(refund?.amount).toBe(s.bookings[0]!.advance);
  });
  it("keeps the visit charge when the cancel is too close to the visit", () => {
    const day = workDay(nagpurPlumber);
    // One hour before the 10:00 AM visit, in whatever time zone the test runs in.
    const close = new Date(
      (appointmentDate(day, "10:00 AM")?.getTime() ?? 0) - 3_600_000,
    ).toISOString();
    const s = run([
      ...confirmed(),
      {
        type: "setBookingStatus",
        id: "bk-1",
        status: "Cancelled",
        at: close,
        actor: "user",
      } as Action,
    ]);
    expect(s.bookings[0]?.status).toBe("Cancelled");
    expect(s.payments.some((p) => p.kind === "refund")).toBe(false);
  });
  it("does not let a customer cancel after the visit", () => {
    const s = run([
      ...accepted(),
      { type: "setBookingStatus", id: "bk-1", status: "Cancelled", at, actor: "user" } as Action,
    ]);
    expect(s.bookings[0]?.status).toBe("Confirmed");
  });
  it("lets a customer rate only a completed booking, once", () => {
    const done = run([
      ...accepted(),
      ...doneSteps("bk-1"),
      { type: "confirmDone", id: "bk-1", at, actor: "customer" } as Action,
    ]);
    const rated = reducer(done, { type: "rateBooking", id: "bk-1", rating: 5 });
    expect(rated.bookings[0]?.rating).toBe(5);
    const twice = reducer(rated, { type: "rateBooking", id: "bk-1", rating: 1 });
    expect(twice.bookings[0]?.rating).toBe(5);
    expect(
      reducer(run([book()]), { type: "rateBooking", id: "bk-1", rating: 5 }).bookings[0]?.rating,
    ).toBe(0);
  });
  it("blocks a suspended user from booking", () => {
    const s = run([{ type: "setUserStatus", id: YOU_ID, status: "Suspended", at } as Action]);
    expect(isBlocked(s)).toBe(true);
    expect(run([book()], s).bookings).toHaveLength(0);
  });
});

describe("jobs and applications", () => {
  it("lists live jobs with shop details", () => {
    const list = visibleJobs(initialState());
    expect(list.length).toBeGreaterThan(8);
    const pizza = list.find((j) => j.id === "pizza-crew");
    expect(pizza?.extras?.address).toBeTruthy();
    expect(isDemoPhone(pizza!.extras!.hrPhone)).toBe(true);
  });
  it("walks an application through the hiring steps in order", () => {
    expect(nextApplicationStatus("Application sent")).toBe("Under review");
    expect(nextApplicationStatus("Interview scheduled")).toBe("Hired");
    expect(nextApplicationStatus("Hired")).toBe("Hired");
  });
  it("stores an application once with its extra details", () => {
    const job = jobs[0]!;
    const apply = {
      type: "apply",
      job,
      note: "hi",
      id: "a1",
      at,
      details: { phone: "9876543210", availability: "Within a week", expectedPay: "₹12,000" },
    } as Action;
    const s = run([apply]);
    expect(s.applications).toHaveLength(1);
    expect(s.applications[0]?.phone).toBe("9876543210");
    expect(run([apply, { ...apply, id: "a2" } as Action]).applications).toHaveLength(1);
  });
  it("sets the interview on the application and lets the candidate answer", () => {
    const job = jobs[0]!;
    const iv = {
      date: "2026-10-30",
      time: "11:00",
      address: "x",
      mapsUrl: "",
      hrName: "Asha",
      hrPhone: "9000011111",
      bring: [],
      message: "",
      response: "Pending" as const,
    };
    let s = run([{ type: "apply", job, note: "", id: "a1", at } as Action]);
    s = run(
      ["Under review", "Shortlisted", "Interview scheduled"].map(
        () => ({ type: "advanceApplication", id: "a1", at, interview: iv }) as Action,
      ),
      s,
    );
    expect(s.applications[0]?.status).toBe("Interview scheduled");
    expect(s.applications[0]?.interview?.response).toBe("Pending");
    s = reducer(s, { type: "respondInterview", id: "a1", response: "Confirmed" });
    expect(s.applications[0]?.interview?.response).toBe("Confirmed");
  });
  it("gives each job some sample applicants", () => {
    expect(sampleApplicants("pizza-crew").length).toBeGreaterThan(0);
  });
  it("flags unsafe keywords", () => {
    expect(keywordHit("Pay registration fee first", "registration fee, deposit")).toBe(
      "registration fee",
    );
    expect(keywordHit("Great shop", "deposit")).toBeNull();
  });
});

describe("worker profiles and moderation", () => {
  it("submits a new worker for review and lets admin approve it", () => {
    const base = {
      ...workers[0]!,
      id: "w-me",
      ownerId: YOU_ID,
      status: "Pending review" as const,
      accepting: true,
    };
    let s = run([{ type: "saveWorker", worker: base, at } as Action]);
    expect(s.workers.some((w) => w.id === "w-me")).toBe(true);
    expect(visibleWorkers(s).some((w) => w.id === "w-me")).toBe(false);
    s = reducer(s, { type: "moderateWorker", id: "w-me", status: "Live", reason: "", at });
    expect(visibleWorkers(s).some((w) => w.id === "w-me")).toBe(true);
  });
  it("does not let a user book their own profile", () => {
    const mine = {
      ...workers[0]!,
      id: "w-me",
      ownerId: YOU_ID,
      status: "Live" as const,
      accepting: true,
    };
    const s = run([
      { type: "saveWorker", worker: mine, at } as Action,
      { type: "moderateWorker", id: "w-me", status: "Live", reason: "", at } as Action,
    ]);
    expect(
      bookingProblem(s, {
        workerId: "w-me",
        city: mine.city,
        estimate: 500,
        address: "12 Ring Road",
      }),
    ).toMatch(/own/i);
  });
});

describe("saved data safety", () => {
  it("drops fields with the wrong shape instead of crashing", () => {
    expect(sanitizeSaved(null)).toEqual({});
    expect(sanitizeSaved([1, 2])).toEqual({});
    const out = sanitizeSaved({ bookings: "oops", workers: [], signedIn: "yes" });
    expect(out.bookings).toBeUndefined();
    expect(out.signedIn).toBeUndefined();
  });
});

describe("job lifecycle after the worker accepts", () => {
  it("rejects dates the worker is not free, in the past, or off hours", () => {
    const off = [0, 1, 2, 3, 4, 5, 6]
      .map((n) => addDays(new Date(at), n + 1))
      .find((d) => !worksOn(nagpurPlumber, d));
    if (off) expect(run([book({ date: isoDate(off) })]).bookings).toHaveLength(0);
    expect(run([book({ date: "2026-10-01" })]).bookings).toHaveLength(0);
    expect(run([book({ time: "3:00 AM" })]).bookings).toHaveLength(0);
    expect(run([book({ date: "Tomorrow" })]).bookings).toHaveLength(0);
  });
  it("rejects a phone number typed into the booking note", () => {
    expect(run([book({ note: "call 98765 43210" })]).bookings).toHaveLength(0);
  });
  it("walks fixed work: visit → done → customer confirms, no commission", () => {
    const before = nagpurPlumber.jobsDone;
    const s = run([
      ...accepted(),
      ...doneSteps("bk-1"),
      { type: "confirmDone", id: "bk-1", at, actor: "customer" } as Action,
    ]);
    const b = s.bookings[0]!;
    expect(b.status).toBe("Completed");
    expect(b.daysTaken).toBeGreaterThanOrEqual(1);
    expect(b.commission).toBe(0);
    expect(b.released).toBe(b.advance);
    expect(s.workers.find((w) => w.id === nagpurPlumber.id)!.jobsDone).toBe(before + 1);
  });
  it("needs no photo or price: the worker taps done, the customer confirms, and rating comes after", () => {
    const done = {
      type: "markDone",
      id: "bk-1",
      at,
      finalAmount: 0,
      receivedAmount: 0,
      note: "",
      photos: [],
    } as Action;
    const waiting = run([...accepted(), done]);
    expect(waiting.bookings[0]?.status).toBe("Awaiting confirmation");
    // a rating alone neither confirms the work nor releases the visit charge
    const early = reducer(waiting, { type: "rateBooking", id: "bk-1", rating: 5, at });
    expect(early.bookings[0]?.status).toBe("Awaiting confirmation");
    expect(early.bookings[0]?.rating).toBeFalsy();
    const confirmed = reducer(waiting, { type: "confirmDone", id: "bk-1", at, actor: "customer" });
    expect(confirmed.bookings[0]?.status).toBe("Completed");
    expect(confirmed.bookings[0]?.released).toBe(confirmed.bookings[0]?.advance);
    const rated = reducer(confirmed, { type: "rateBooking", id: "bk-1", rating: 5, at });
    expect(rated.bookings[0]?.rating).toBe(5);
  });
  it("accepts a job automatically when the customer stays silent", () => {
    const s = run([...accepted(), ...doneSteps("bk-1")]);
    const b = s.bookings[0]!;
    expect(b.status).toBe("Awaiting confirmation");
    const early = reducer(s, { type: "expireStale", at: "2026-10-22T10:00:00.000Z" });
    expect(early.bookings[0]?.status).toBe("Awaiting confirmation");
    const late = reducer(s, {
      type: "expireStale",
      at: new Date(Date.parse(b.confirmBy) + 1000).toISOString(),
    });
    expect(late.bookings[0]?.status).toBe("Completed");
  });
  it("visit-first: quote, accept, then work; declining keeps the visit charge", () => {
    const base = accepted({ kind: "visit", sizeLabel: "Full-home furniture" });
    const quoted = run([
      ...base,
      {
        type: "workerQuote",
        id: "bk-1",
        at,
        amount: 24000,
        days: 6,
        note: "Teak, polish",
      } as Action,
    ]);
    expect(quoted.bookings[0]?.status).toBe("Quote sent");
    // cannot start before the customer agrees
    expect(
      reducer(quoted, { type: "startWork", id: "bk-1", at, photos: [] }).bookings[0]?.status,
    ).toBe("Quote sent");
    const yes = reducer(quoted, { type: "respondQuote", id: "bk-1", at, accept: true });
    expect(yes.bookings[0]?.finalAmount).toBe(24000);
    expect(
      reducer(yes, { type: "startWork", id: "bk-1", at, photos: [] }).bookings[0]?.status,
    ).toBe("In progress");
    const no = reducer(quoted, { type: "respondQuote", id: "bk-1", at, accept: false });
    expect(no.bookings[0]?.status).toBe("Completed");
    expect(no.bookings[0]?.metOnly).toBe(true);
    expect(no.bookings[0]?.released).toBe(no.bookings[0]?.advance);
    expect(no.payments.some((p) => p.kind === "refund")).toBe(false);
  });
  it("validates quotes", () => {
    const base = accepted({ kind: "visit" });
    expect(
      run([
        ...base,
        { type: "workerQuote", id: "bk-1", at, amount: 5, days: 1, note: "" } as Action,
      ]).bookings[0]?.status,
    ).toBe("Confirmed");
    expect(
      run([
        ...base,
        { type: "workerQuote", id: "bk-1", at, amount: 5000, days: 0, note: "" } as Action,
      ]).bookings[0]?.status,
    ).toBe("Confirmed");
    expect(
      run([
        ...base,
        {
          type: "workerQuote",
          id: "bk-1",
          at,
          amount: 5000,
          days: 2,
          note: "call 98765 43210",
        } as Action,
      ]).bookings[0]?.status,
    ).toBe("Confirmed");
  });
  it("moves a dispute to the team, and a refund pays everything back", () => {
    const s = run([
      ...accepted(),
      ...doneSteps("bk-1"),
      { type: "raiseIssue", id: "bk-1", at, reason: "The tap still leaks badly" } as Action,
    ]);
    expect(s.bookings[0]?.status).toBe("Disputed");
    // too short a reason is ignored
    expect(
      run([
        ...accepted(),
        ...doneSteps("bk-1"),
        { type: "raiseIssue", id: "bk-1", at, reason: "bad" } as Action,
      ]).bookings[0]?.status,
    ).toBe("Awaiting confirmation");
    const refunded = reducer(s, {
      type: "resolveDispute",
      id: "bk-1",
      at,
      outcome: "refund",
      note: "photos show leak",
    });
    expect(refunded.bookings[0]?.status).toBe("Cancelled");
    expect(refunded.payments.find((p) => p.kind === "refund")?.amount).toBe(s.bookings[0]!.total);
    const released = reducer(s, {
      type: "resolveDispute",
      id: "bk-1",
      at,
      outcome: "release",
      note: "work is fine",
    });
    expect(released.bookings[0]?.status).toBe("Completed");
  });
  it("customers cannot mark work done themselves any more", () => {
    const s = run([
      ...accepted(),
      { type: "setBookingStatus", id: "bk-1", status: "Completed", at, actor: "user" } as Action,
    ]);
    expect(s.bookings[0]?.status).toBe("Confirmed");
  });
});

describe("referral, Pro, shops and chat", () => {
  it("gives credit once for a valid friend code and uses it on the platform fee", () => {
    let s = run([{ type: "applyReferralCode", code: "SABAB2CD", at } as Action]);
    expect(s.referral.credit).toBe(s.adminSettings.referralCredit);
    s = reducer(s, { type: "applyReferralCode", code: "SABXY9ZW", at });
    expect(s.referral.credit).toBe(s.adminSettings.referralCredit);
    expect(
      reducer(initialState(), { type: "applyReferralCode", code: "bad", at }).referral.credit,
    ).toBe(0);
    s = run([book(), accept()], s);
    const b = s.bookings[0]!;
    expect(b.creditUsed).toBeGreaterThan(0);
    expect(b.total).toBe(b.advance + b.fee - b.creditUsed);
    s = reducer(s, paid());
    expect(s.referral.credit).toBe(s.adminSettings.referralCredit - b.creditUsed);
    expect(s.bookings[0]?.status).toBe("Confirmed");
  });
  it("blocks phone numbers in chat", () => {
    const s = run([
      { type: "startConversation", id: "c1", name: "A", role: "x", topic: "y" } as Action,
      { type: "sendMessage", convId: "c1", id: "m1", text: "my number 98765 43210", at } as Action,
      { type: "sendMessage", convId: "c1", id: "m2", text: "hello", at } as Action,
    ]);
    expect(s.conversations[0]?.messages).toHaveLength(1);
  });
  it("lists a shop review once per person and rejects numbers", () => {
    const base = { type: "reviewShop", shopId: "s1", shopName: "S", at } as const;
    let s = run([{ ...base, id: "r1", rating: 5, text: "Good place to work" } as Action]);
    s = reducer(s, { ...base, id: "r2", rating: 3, text: "Okay on second visit" } as Action);
    expect(s.shopReviews).toHaveLength(1);
    expect(s.shopReviews[0]?.rating).toBe(3);
    expect(
      reducer(s, { ...base, id: "r3", rating: 5, text: "call 98765 43210 now" } as Action)
        .shopReviews,
    ).toHaveLength(1);
  });
  it("fills new fields on old saved data", () => {
    const old = sanitizeSaved({
      bookings: [{ id: "b", status: "Confirmed" }],
      workers: [{ id: "x", name: "Old" }],
    });
    expect((old.bookings as { events: unknown[] }[])[0]?.events).toEqual([]);
    expect(old.workers?.find((w) => w.id === "x")?.serviceAreas).toEqual([]);
  });
});

describe("review fixes", () => {
  it("ignores a duplicate booking id and a NaN estimate", () => {
    expect(run([book(), book()]).bookings).toHaveLength(1);
    expect(run([book({ estimate: Number.NaN })]).bookings).toHaveLength(0);
  });
  it("reserves referral credit at booking time so it cannot be spent twice", () => {
    let s = run([
      { type: "applyReferralCode", code: "SABAB2CD", at } as Action,
      book({ id: "a" }),
      book({ id: "b" }),
    ]);
    const used = s.bookings.reduce((n, b) => n + b.creditUsed, 0);
    expect(used).toBeLessThanOrEqual(s.adminSettings.referralCredit);
    expect(s.referral.credit).toBe(s.adminSettings.referralCredit - used);
    s = reducer(s, { type: "setBookingStatus", id: "a", status: "Cancelled", at, actor: "user" });
    s = reducer(s, { type: "setBookingStatus", id: "b", status: "Cancelled", at, actor: "user" });
    expect(s.referral.credit).toBe(s.adminSettings.referralCredit);
  });
  it("does not let an admin refund or complete a booking twice", () => {
    let s = run([...accepted()]);
    s = reducer(s, {
      type: "setBookingStatus",
      id: "bk-1",
      status: "Cancelled",
      at,
      actor: "admin",
    });
    const refunds = s.payments.filter((p) => p.kind === "refund").length;
    s = reducer(s, {
      type: "setBookingStatus",
      id: "bk-1",
      status: "Cancelled",
      at,
      actor: "admin",
    });
    expect(s.payments.filter((p) => p.kind === "refund")).toHaveLength(refunds);
    expect(
      reducer(s, { type: "setBookingStatus", id: "bk-1", status: "Completed", at, actor: "admin" })
        .bookings[0]?.status,
    ).toBe("Cancelled");
  });
  it("does not let a customer cancel after agreeing a price", () => {
    const s = run([
      ...accepted({ kind: "visit" }),
      { type: "workerQuote", id: "bk-1", at, amount: 9000, days: 2, note: "" } as Action,
      { type: "respondQuote", id: "bk-1", at, accept: true } as Action,
    ]);
    expect(
      reducer(s, { type: "setBookingStatus", id: "bk-1", status: "Cancelled", at, actor: "user" })
        .bookings[0]?.status,
    ).toBe("Confirmed");
    expect(
      reducer(s, { type: "workerQuote", id: "bk-1", at, amount: 1000, days: 1, note: "" })
        .bookings[0]?.quoteAmount,
    ).toBe(9000);
  });
  it("treats an answer after the deadline as no answer", () => {
    const s = run([book(), paid()]);
    const late = new Date(Date.parse(s.bookings[0]!.expiresAt) + 60000).toISOString();
    const out = reducer(s, {
      type: "workerRespondBooking",
      id: "bk-1",
      response: "accept",
      at: late,
    });
    expect(out.bookings[0]?.status).toBe("Expired");
  });
  it("auto-declines a price nobody answers for 3 days", () => {
    const s = run([
      ...accepted({ kind: "visit" }),
      { type: "workerQuote", id: "bk-1", at, amount: 9000, days: 2, note: "" } as Action,
    ]);
    const out = reducer(s, {
      type: "expireStale",
      at: new Date(Date.parse(at) + 73 * 3_600_000).toISOString(),
    });
    expect(out.bookings[0]?.status).toBe("Completed");
    expect(out.bookings[0]?.metOnly).toBe(true);
  });
  it("fills new admin settings on old saves", () => {
    const old = sanitizeSaved({ adminSettings: { platformFeePct: 5 } });
    expect(old.adminSettings?.confirmHours).toBeGreaterThan(0);
  });
});


describe("server-owned worker verification state", () => {
  it("keeps a rejected verification through server sync and ignores server-mode storage events", () => {
    const synced = reducer(initialState(), {
      type: "serverSync",
      snapshot: {
        rev: 1,
        user: { id: "user-1", email: "worker@example.com", phone: "", name: "Worker", city: "Nagpur", locality: "" },
        worker: null,
        bookings: [],
        notifications: [],
        payments: [],
        referral: { code: "", credit: 0, appliedCode: "", invited: [] },
        x: { verification: { verification: { status: "Rejected", note: "Name mismatch" } } },
      },
    });
    expect(synced.serverLive).toBe(true);
    expect(getWorkerVerificationCardState({
      verified: false,
      verification: synced.verification,
      serverLive: synced.serverLive,
      apiEnabled: true,
    })).toBe("rejected");

    expect(shouldHydrateFromStorage(true, "active-token")).toBe(false);
    expect(shouldHydrateFromStorage(false, "")).toBe(true);
    const afterStorageEvent = shouldHydrateFromStorage(true, "active-token")
      ? reducer(synced, { type: "hydrate", data: { verification: null } })
      : synced;

    expect(afterStorageEvent.serverLive).toBe(true);
    expect(afterStorageEvent.verification?.status).toBe("Rejected");
    expect(getWorkerVerificationCardState({
      verified: false,
      verification: afterStorageEvent.verification,
      serverLive: afterStorageEvent.serverLive,
      apiEnabled: true,
    })).toBe("rejected");
  });
});

describe("worker booking cancellation", () => {
  it("shows cancellation only for eligible pre-visit worker bookings", () => {
    const base = { status: "Accepted" as const, visitedAt: "", kind: "fixed" as const, quoteStatus: "" as const };
    expect(canWorkerCancelBooking(base)).toBe(true);
    expect(canWorkerCancelBooking({ ...base, status: "Awaiting payment" })).toBe(true);
    expect(canWorkerCancelBooking({ ...base, status: "Requested" as never })).toBe(false);
    expect(canWorkerCancelBooking({ ...base, visitedAt: at })).toBe(false);
    expect(canWorkerCancelBooking({ ...base, kind: "visit", quoteStatus: "Accepted" })).toBe(false);
  });

  it("cancels an accepted demo booking with one customer-facing event and returns reserved credit", () => {
    const accepted = run([
      book(),
      { type: "workerRespondBooking", id: "bk-1", response: "accept", at } as Action,
    ]);
    const before = accepted.bookings.find((b) => b.id === "bk-1")!;
    const after = reducer(accepted, { type: "workerCancelBooking", id: "bk-1", reason: "sick", at });
    const cancelled = after.bookings.find((b) => b.id === "bk-1")!;
    expect(cancelled.status).toBe("Cancelled");
    expect(cancelled.closedReason).toBe("worker-cancelled");
    expect(cancelled.events.at(-1)?.label).toBe("Cancelled by the worker");
    expect(cancelled.events.at(-1)?.label).not.toContain("sick");
    expect(after.referral.credit).toBe(accepted.referral.credit + (before.creditUsed || 0));
  });

  it("marks urgent bookings late and scheduled bookings late only inside the three-hour window", () => {
    const appointment = appointmentDate("2026-10-22", "10:00 AM")!.getTime();
    expect(isWorkerLateCancel({ date: "2026-10-22", time: "10:00 AM" }, appointment - 2 * 60 * 60 * 1000)).toBe(true);
    expect(isWorkerLateCancel({ date: "2026-10-22", time: "10:00 AM" }, appointment - 4 * 60 * 60 * 1000)).toBe(false);
    expect(isWorkerLateCancel({ date: "2026-10-22", time: "ASAP", urgent: true }, appointment - 24 * 60 * 60 * 1000)).toBe(true);
  });
});
