// Features that plug into the server connection. Each lives in its own file and is listed here.
import { adminModule } from "@/lib/sync-admin";
import { extrasModules } from "@/lib/sync-extras";
import { jobsModule } from "@/lib/sync-jobs";
import { socialModule } from "@/lib/sync-social";
import { verificationModule } from "@/lib/sync-verification";
import type { Action, AppState } from "@/lib/store";

export type SendContext = {
  state: AppState;
  /** True when the staff member signed in with the admin passcode on this device. */
  admin: boolean;
};

export type ClientModule = {
  name: string;
  /** Puts this module's part of GET /sync (`x[name]`) into the state. Must return a new state. */
  apply?(state: AppState, x: unknown): AppState;
  /** Puts this module's part of GET /admin/data (`modules[name]`) into the state. */
  applyAdmin?(state: AppState, data: unknown): AppState;
  /** Public data this module loads for everyone (for example the jobs feed). Runs about once a minute. */
  load?(): Promise<unknown>;
  /** Puts what `load` returned into the state. */
  applyLoad?(state: AppState, data: unknown): AppState;
  /**
   * Sends an action to the server. Return undefined when the action is not yours, true when the server
   * took it (the next sync brings the result back), false to also run it on the screen right away.
   */
  send?(action: Action, ctx: SendContext): Promise<boolean> | undefined;
};

/** Add new modules to this list. */
export const clientModules: ClientModule[] = [
  adminModule,
  jobsModule,
  socialModule,
  verificationModule,
  ...extrasModules,
];

export function applyModules(state: AppState, x: Record<string, unknown> | undefined): AppState {
  let next = state;
  for (const m of clientModules) if (m.apply && x && m.name in x) next = m.apply(next, x[m.name]);
  return next;
}
export function applyLoaded(state: AppState, name: string, data: unknown): AppState {
  const m = clientModules.find((c) => c.name === name);
  return m?.applyLoad ? m.applyLoad(state, data) : state;
}
export function applyAdminModules(
  state: AppState,
  data: Record<string, unknown> | undefined,
): AppState {
  let next = state;
  for (const m of clientModules)
    if (m.applyAdmin && data && m.name in data) next = m.applyAdmin(next, data[m.name]);
  return next;
}
