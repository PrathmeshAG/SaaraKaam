import { config } from "./config.js";

/** A verified backend user identity. Never accept this value from request body/query/client state. */
export type BusinessFlowUser = { id: string };

/** Global enable wins; otherwise only explicitly allowlisted internal users.id values can use the flow. */
export function canAccessBusinessFlow(user: BusinessFlowUser | null | undefined): boolean {
  if (config.businessFlowEnabled) return true;
  if (!user || typeof user.id !== "string" || !user.id) return false;
  return config.businessFlowAllowedUserIds.includes(user.id);
}

/** Existing employer responses are retained only for their own pre-deployment Job listings. */
export function isLegacyBusinessJob(createdAt: string): boolean {
  const cutoff = config.businessFlowLegacyCutoff;
  if (!cutoff || !createdAt) return false;
  const created = Date.parse(createdAt);
  const boundary = Date.parse(cutoff);
  return Number.isFinite(created) && Number.isFinite(boundary) && created < boundary;
}
