/**
 * Validate a same-origin post-login destination and keep non-allowlisted users
 * on the customer or worker surfaces. Business/job access is never inferred
 * from a client-side role or allowlist.
 */
export function safePostLoginPath(value: unknown, businessFlowAccess: boolean): string | undefined {
  if (
    typeof value !== "string" ||
    !/^\/(?!\/)[\w\-./$?=&%]*$/.test(value) ||
    value.length >= 200
  ) {
    return undefined;
  }

  if (businessFlowAccess) return value;

  const pathname = value.split(/[?#]/, 1)[0] ?? "";
  return pathname === "/" ||
    pathname === "/worker" ||
    pathname.startsWith("/worker/") ||
    pathname === "/workers" ||
    pathname.startsWith("/workers/")
    ? value
    : undefined;
}
