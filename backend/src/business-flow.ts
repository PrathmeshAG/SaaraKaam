import { config } from "./config.js";

/** A verified backend user identity. Never accept this value from request body/query/client state. */
export type BusinessFlowUser = { id: string };

/** Global enable wins; otherwise only explicitly allowlisted internal users.id values can use the flow. */
export function canAccessBusinessFlow(user: BusinessFlowUser | null | undefined): boolean {
  if (config.businessFlowEnabled) return true;
  if (!user || typeof user.id !== "string" || !user.id) return false;
  return config.businessFlowAllowedUserIds.includes(user.id);
}
\n