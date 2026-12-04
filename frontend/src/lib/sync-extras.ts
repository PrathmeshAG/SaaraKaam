// Server-only extras that need no reducer: the worker wallet, the job seeker's resume, legal pages and deletions.
// Whatever the server sends is kept as is under state.extras[name] (people) and state.extras["admin:" + name] (staff).
import type { ClientModule } from "@/lib/modules";
import { useDemoState } from "@/lib/demo-state";

const keep = (name: string): ClientModule => ({
  name,
  apply: (state, x) => ({ ...state, extras: { ...state.extras, [name]: x } }),
  applyAdmin: (state, x) => ({ ...state, extras: { ...state.extras, [`admin:${name}`]: x } }),
});
export const extrasModules: ClientModule[] = ["wallet", "account", "content", "fraud"].map(keep);

export type WalletInfo = {
  balance: number;
  minWithdrawal: number;
  /** Small withdrawals to a UPI ID that was paid before go out by themselves, up to `autoMax` rupees. */
  auto?: boolean;
  autoMax?: number;
  fee: number;
  payouts: {
    id: string;
    amount: number;
    fee: number;
    net: number;
    upi: string;
    status: string;
    at: string;
    note: string;
  }[];
} | null;
export type AdminPayout = {
  id: string;
  userId: string;
  workerName: string;
  amount: number;
  fee: number;
  /** Legacy fee component retained only for historical payout rows. */
  gst?: number;
  net: number;
  upi: string;
  status: string;
  requestedAt: string;
  note: string;
  /** Set once RazorpayX has the transfer. */
  gatewayId?: string;
};
export type DeletionRow = {
  id: string;
  name: string;
  email: string;
  status: string;
  requestedAt: string;
  note: string;
};
export type LegalPage = {
  id: string;
  title: string;
  body: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
};
export type CareerRow = {
  id: string;
  title: string;
  department: string;
  city: string;
  type: string;
  description: string;
  apply: string;
  open: boolean;
  createdAt: string;
};

/** Reads one extra, or undefined when the server has not sent it (demo mode). */
export function useExtra<T>(key: string): T | undefined {
  const { state } = useDemoState();
  return state.extras[key] as T | undefined;
}
