import { apiEnabled, getToken } from "@/lib/api";

/**
 * True when this browser can really book: signed in, and (with a server) still holding a server token.
 * A phone that lost its token but still shows "signed in" must be sent to sign in before it books,
 * not when it reaches the payment step.
 */
export const canBook = (signedIn: boolean): boolean => signedIn && (!apiEnabled || getToken() !== "");
