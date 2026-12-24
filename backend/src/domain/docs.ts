import type { Risk } from "./risk.js";
import type { AdminSettings } from "../shared/admin-data.js";
import type { Flow } from "../shared/flow.js";
import type { PaymentMethod } from "../shared/payments.js";
import type { Resume } from "../shared/resume.js";
import type { Worker } from "../shared/workers.js";

export type UserDoc = {
  id: string;
  /** Sign-in email, always lowercase. */
  email: string;
  /** Firebase user id. */
  authUid: string;
  /** Optional mobile number the person adds to their profile. */
  phone: string;
  name: string;
  city: string;
  locality: string;
  status: "Active" | "Suspended" | "Deleted";
  /** Separate reversible account-deletion lifecycle; does not change the meaning of status. */
  deletionStatus?: "pending deletion";
  deletedAt?: string;
  purgeAt?: string;
  /** Money the person can withdraw (a worker's released visit charges, less withdrawals), in rupees. */
  wallet?: number;
  /** Browser push subscriptions (JSON), newest last, at most 5. */
  pushSubs?: string[];
  /** Alerts by SMS / WhatsApp the person agreed to. Both off until they say yes. */
  channels?: { sms: boolean; whatsapp: boolean };
  /** The basic resume attached to job applications. */
  resume?: Resume;
  /** Details of the uploaded resume file (PDF or Word). The file itself is in the `resumeFiles` collection. */
  resumeFile?: { name: string; mime: string; size: number; at: string } | null;
  /** When the person agreed to the terms and privacy policy, and which version. */
  acceptedTermsAt?: string;
  acceptedTermsVersion?: number;
  /** Id of this person's worker profile, or "" when they are only a customer. */
  workerId: string;
  referralCode: string;
  referralCredit: number;
  referralApplied: string;
  referralRewarded: boolean;
  invited: { name: string; at: string }[];
  verified: boolean;
  /** Label the team gives the person in the admin screens (for example "Business"). Empty = worked out from what they do. */
  roleLabel: string;
  /** Private team note. Never sent to the person. */
  note: string;
  createdAt: string;
  updatedAt: string;
  /** Moves forward on every change that the person's screens must pick up. */
  rev: number;
};

export type WorkerDoc = Worker & { updatedAt: string };

export type BookingStatus =
  | "Awaiting payment"
  | "Requested"
  | "Confirmed"
  | "Quote sent"
  | "In progress"
  | "Awaiting confirmation"
  | "Completed"
  | "Disputed"
  | "Declined"
  | "Expired"
  | "Cancelled";

export type BookingDoc = Flow & {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  workerId: string;
  /** The user id of the worker, so a worker can list their requests with one query. */
  workerOwnerId: string;
  trade: string;
  service: string;
  provider: string;
  date: string;
  time: string;
  servicePrice: number;
  fee: number;
  advance: number;
  total: number;
  balance: number;
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
  txn: string;
  orderId: string;
  method: PaymentMethod | "";
  rating: number;
  problem: string;
  note: string;
  city: string;
  area: string;
  address: string;
  /** Optional customer-selected label for this booking address. */
  addressLabel?: "home" | "office" | "other";
  /** Custom label, present only when addressLabel is "other". */
  addressLabelNote?: string;
  mapsUrl: string;
  /** The exact spot the customer pinned on the map. The worker sees it only after payment. */
  lat?: number;
  lng?: number;
  /** Set when the booking is for someone else: who the worker will meet there, and their number. */
  contactName?: string | undefined;
  contactPhone?: string | undefined;
  /** Who opened the complaint. Missing means the customer. "worker" means the worker reached the address and nobody was there. */
  issueBy?: "customer" | "worker" | undefined;
  /** The fraud check made when the booking was created. Missing means nothing unusual was seen. */
  risk?: Risk | undefined;
  outstation: boolean;
  /** Customer accepted the worker's minimum order for this outstation booking. */
  outstationMinimumAccepted?: boolean;
  /** The worker's minimum order, snapshotted when the request was created. */
  outstationMinimumOrder?: number;
  /** Approx straight-line km from the worker's pin to the job pin. */
  approxKm?: number;
  expiresAt: string;
  creditUsed: number;
  /** How many proof photos the worker took. The photos themselves are not stored yet. */
  proofBeforeCount: number;
  proofAfterCount: number;
  /** Mirrors of the times a sweep looks for. Empty when nothing is waiting. */
  watchAt: string;
  /** Server-managed Pick Any dispatch state. */
  pickAny?: boolean;
  dispatchBatch?: 1 | 2;
  dispatchAt?: string;
};

export type NotificationDoc = {
  id: string;
  userId: string;
  kind: "booking" | "payment" | "worker" | "system" | "job" | "admin" | "message";
  title: string;
  text: string;
  at: string;
  read: boolean;
  to: string;
};

export type PaymentDoc = {
  id: string;
  userId: string;
  kind: "booking" | "job-listing" | "worker-pro" | "lead-pack" | "worker-plan" | "refund";
  ref: string;
  label: string;
  amount: number;
  /** Original charged amount on new GST-disabled records; absent on older records. */
  baseAmount?: number;
  /** Legacy GST amount retained for historical records; new records store zero. */
  gst: number;
  method: PaymentMethod | "";
  status: "Paid" | "Failed" | "Refunded" | "Refund pending";
  /** The gateway's id for the refund, once it has one. */
  gatewayRefundId?: string;
  at: string;
  orderId: string;
  paymentId: string;
  note: string;
};

export type AuditDoc = {
  id: string; at: string; actor: string; action: string;
  /** Structured, append-only details for staff profile edits. */
  adminId?: string; targetUserId?: string; field?: string;
  oldValue?: unknown; newValue?: unknown; reason?: string;
};
export type AdminRole = "owner" | "admin" | "reviewer";
/** Rank of each role. A higher role can do everything a lower one can. */
export const ADMIN_RANK: Record<AdminRole, number> = { reviewer: 1, admin: 2, owner: 3 };
export type AdminDoc = {
  /** The Google email, lowercase. Also the document id. */
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  active: boolean;
  addedBy: string;
  addedAt: string;
  lastLoginAt: string;
};
export type MetaDoc<T> = { id: string; value: T; updatedAt: string };
export type SettingsValue = AdminSettings;

/** A worker's request to take money out of the wallet. */
export type PayoutDoc = {
  id: string;
  userId: string;
  workerName: string;
  /** Requested amount taken out of the wallet, in rupees. */
  amount: number;
  /** New records store the complete payout fee here. Older records may also have a legacy gst field. */
  fee: number;
  /** Legacy fee component on historical records; new records omit it. */
  gst?: number;
  /** Exact amount to pay. Existing withdrawals must continue using this stored snapshot. */
  net: number;
  upi: string;
  status: "Requested" | "Processing" | "Paid" | "Rejected";
  requestedAt: string;
  decidedAt: string;
  decidedBy: string;
  /** Bank / UPI reference once paid, or the reason when rejected. */
  note: string;
  /** The gateway's id for the transfer (RazorpayX), once it has been sent. */
  gatewayId?: string;
};
