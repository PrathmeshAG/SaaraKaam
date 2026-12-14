export type VerificationRecordState = {
  status: "Submitted" | "Approved" | "Rejected";
  note?: string | null;
} | null;

export type WorkerVerificationCardState =
  | "checking"
  | "verified"
  | "verify"
  | "rejected"
  | "submitted"
  | "approved-unverified";

/** Resolves every server-backed worker ID state to an explicit dashboard state. */
export function getWorkerVerificationCardState({
  verified,
  verification,
  serverLive,
}: {
  verified: boolean;
  verification: VerificationRecordState;
  serverLive: boolean;
}): WorkerVerificationCardState {
  if (!serverLive) return "checking";
  if (verified) return "verified";
  if (!verification) return "verify";
  if (verification.status === "Rejected") return "rejected";
  if (verification.status === "Submitted") return "submitted";
  return "approved-unverified";
}
