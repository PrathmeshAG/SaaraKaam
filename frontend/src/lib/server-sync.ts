// Turns what the server sends into the shapes the screens already use, and sends screen actions to the server.
import type { Action, AppNotification, Booking } from "@/lib/store";
import type { Payment } from "@/lib/payments";
import type { RequestStatus, Worker, WorkRequest } from "@/lib/workers";
import { ApiError, api, apiEnabled, getToken } from "@/lib/api";
import { type SendContext, clientModules } from "@/lib/modules";

export type ServerBooking = Booking & {
  role: "customer" | "worker";
  customerName: string;
  customerPhone: string;
};
export type ServerSnapshot = {
  rev: number;
  businessFlowAccess?: boolean;
  user: { id: string; email: string; phone: string; name: string; city: string; locality: string };
  worker: Worker | null;
  bookings: ServerBooking[];
  /** What each plug-in module sent, by module name. */
  x?: Record<string, unknown>;
  notifications: AppNotification[];
  payments: Payment[];
  referral: {
    code: string;
    credit: number;
    appliedCode: string;
    invited: { name: string; at: string }[];
  };
};

export const serverMode = () => apiEnabled && getToken() !== "";

const REQUEST_STATUS: Record<string, RequestStatus> = { Requested: "New", Confirmed: "Accepted" };

/** A booking as the worker sees it: a request from a customer. */
export function toWorkRequest(b: ServerBooking): WorkRequest {
  const { role: _r, customerName, customerPhone, ...rest } = b;
  return {
    ...(rest as Omit<ServerBooking, "role" | "customerName" | "customerPhone">),
    customer: customerName || "Customer",
    phone: customerPhone,
    budget: b.servicePrice,
    outstation: b.outstation,
    outstationMinimumAccepted: b.outstationMinimumAccepted === true,
    outstationMinimumOrder: b.outstationMinimumOrder ?? 0,
    ...(b.approxKm ? { approxKm: b.approxKm } : {}),
    advancePaid: b.advance,
    // Only money that comes through SaaraKaam: the visit charge. The work price is settled directly and is never shown.
    payout: b.status === "Completed" ? b.released : b.advance,
    status: REQUEST_STATUS[b.status] ?? (b.status as RequestStatus),
  } as unknown as WorkRequest;
}
export function toBooking(b: ServerBooking): Booking {
  const { role: _r, customerName: _n, customerPhone: _p, ...rest } = b;
  return rest as Booking;
}

// ---------- screen action → server call ----------
type Sent = { done: true } | { done: false };
const post = (path: string, body: unknown = {}, method = "POST") => api(path, { method, body });

/** Razorpay's answer after a real payment. Only the server checks it; without it the server (with Razorpay on) gives nothing. */
export const proofOf = (p?: {
  orderId: string;
  paymentId: string;
  signature?: string | undefined;
}) =>
  p?.signature
    ? {
        razorpay_order_id: p.orderId,
        razorpay_payment_id: p.paymentId,
        razorpay_signature: p.signature,
      }
    : {};

/** Sends an action to the server when the server owns it. Returns false when the screen should handle it locally. */
export async function sendToServer(
  a: Action,
  ownWorkerId: string | undefined,
  ctx: SendContext,
): Promise<boolean> {
  for (const m of clientModules) {
    const sent = m.send?.(a, ctx);
    if (sent) return sent;
  }
  switch (a.type) {
    case "createBooking": {
      const { type: _t, at: _a, alsoWorkerIds, workerId, pickAny, ...rest } = a;
      await post("/bookings", { ...rest, pickAny: Boolean(pickAny), workerIds: [workerId, ...(alsoWorkerIds ?? [])] });
      return true;
    }
    case "confirmPayment":
      await post(`/bookings/${a.id}/pay`, {
        method: a.method || "UPI",
        ...(a.signature
          ? {
              razorpay_order_id: a.orderId,
              razorpay_payment_id: a.paymentId,
              razorpay_signature: a.signature,
            }
          : {}),
      });
      return true;
    case "workerCancelBooking":
      await post(`/bookings/${a.id}/cancel-worker`, { reason: a.reason });
      return true;
    case "workerRespondBooking":
    case "respondRequest":
      await post(`/bookings/${a.id}/${a.response}`);
      return true;
    case "setBookingStatus":
      if (a.actor === "admin" || a.status !== "Cancelled") return false;
      await post(`/bookings/${a.id}/cancel`);
      return true;
    case "verifyVisit":
      await post(`/bookings/${a.id}/verify`, { code: a.code });
      return true;
    case "workerQuote":
      await post(`/bookings/${a.id}/quote`, { amount: a.amount, days: a.days, note: a.note });
      return true;
    case "respondQuote":
      await post(`/bookings/${a.id}/quote/${a.accept ? "accept" : "decline"}`);
      return true;
    case "rejectVisit":
      await post(`/bookings/${a.id}/reject-visit`, { reason: a.reason ?? "" });
      return true;
    case "leftForVisit":
      await post(`/bookings/${a.id}/left`);
      return true;
    case "reportNotHome":
      await post(`/bookings/${a.id}/not-home`);
      return true;
    case "answerNotHome":
      await post(`/bookings/${a.id}/home-reply`, { home: a.wasHome });
      return true;
    case "startWork":
      await post(`/bookings/${a.id}/start`, { photoCount: a.photos.length });
      return true;
    case "markDone":
      await post(`/bookings/${a.id}/done`, {
        finalAmount: a.finalAmount,
        receivedAmount: a.receivedAmount,
        note: a.note,
        photoCount: a.photos.length,
      });
      return true;
    case "confirmDone":
      if (a.actor === "admin") return false;
      if (a.actor === "auto") return true; // the server confirms by itself after the waiting time
      await post(`/bookings/${a.id}/confirm`);
      return true;
    case "raiseIssue":
      await post(`/bookings/${a.id}/issue`, { reason: a.reason });
      return true;
    case "rescheduleBooking":
      await post(`/bookings/${a.id}/reschedule`, { date: a.date, time: a.time });
      return true;
    case "rateBooking":
      await post(`/bookings/${a.id}/rate`, { rating: a.rating, feedback: a.feedback ?? "" });
      return true;
    case "readNotification":
      await post("/notifications/read", { ids: [a.id] });
      return false; // also mark it locally so the dot goes away at once
    case "readAllNotifications":
      await post("/notifications/read", { ids: "all" });
      return false;
    case "updateProfile": {
      const { name, city, locality, phone } = a.patch;
      if ([name, city, locality, phone].every((v) => v === undefined)) return false;
      await post(
        "/me",
        {
          ...(name !== undefined ? { name } : {}),
          ...(city !== undefined ? { city } : {}),
          ...(locality !== undefined ? { locality } : {}),
          ...(phone !== undefined ? { phone } : {}),
        },
        "PATCH",
      );
      return false;
    }
    case "saveWorker": {
      const w = a.worker;
      // Worker name is the account name too; update account first so both profile surfaces stay aligned.
      if (w.name) await post("/me", { name: w.name }, "PATCH");
      await post(
        "/me/worker",
        {
          name: w.name,
          dateOfBirth: w.dateOfBirth,
          trade: w.trade,
          headline: w.headline,
          bio: w.bio,
          city: w.city,
          area: w.area,
          ...(typeof w.lat === "number" && typeof w.lng === "number" ? { lat: w.lat, lng: w.lng } : {}),
          experienceYears: w.experienceYears,
          languages: w.languages,
          skills: w.skills,
          price: w.price,
          dayRate: w.dayRate,
          ...(typeof w.visitFee === "number" ? { visitFee: w.visitFee } : {}),
          priceTiers: w.priceTiers ?? [],
          ...(w.jobPrices !== undefined ? { jobPrices: w.jobPrices } : {}),
          responseMins: w.responseMins,
          accepting: w.accepting,
          availableToday: w.availableToday,
          workingDays: w.workingDays,
          hours: w.hours,
          busyDates: w.busyDates,
          busyUntil: w.busyUntil,
          serviceAreas: w.serviceAreas,
          acceptsUrgent: w.acceptsUrgent,
          acceptsNight: w.acceptsNight,
          travel: w.travel,
          contact: w.contact,
          notify: w.notify,
          // Uploaded R2 URLs must be sent with the profile save; otherwise the backend never stores them.
          photo: w.photo,
          portfolio: w.portfolio,
          // Only sent with a first registration. The server keeps it locked afterwards.
          ...(a.govId ? { govId: a.govId } : {}),
        },
        "PUT",
      );
      return true;
    }
    case "setWorkerAccepting":
      await post("/me/worker", { accepting: a.accepting }, "PUT");
      return true;
    case "setWorkerSchedule": {
      if (!ownWorkerId) return false;
      await post("/me/worker", a.patch, "PUT");
      return true;
    }
    case "subscribePro":
      await post("/me/worker/pro", {
        days: a.days ?? 30,
        method: a.payment.method || "UPI",
        ...proofOf(a.payment),
      });
      return true;
    case "buyWorkerPlan":
      await post("/me/worker/plan", {
        planId: a.planId,
        method: a.payment.method || "UPI",
        ...proofOf(a.payment),
      });
      return true;
    case "buyLeadPack":
      await post("/me/worker/lead-pack", {
        method: a.payment.method || "UPI",
        ...proofOf(a.payment),
      });
      return true;
    case "applyReferralCode":
      await post("/me/referral", { code: a.code });
      return true;
    // Stand-ins that only exist in the demo: the server has real customers and a real clock.
    case "customerPaid":
    case "receiveWorkRequest":
    case "expireStale":
    case "demoReferralJoin":
      return true;
    default:
      return false;
  }
}

export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : "Something went wrong. Try again.";
export type { Sent };
