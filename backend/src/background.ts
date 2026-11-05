// Work that should finish after the reply has gone out (push, SMS, WhatsApp).
// On a normal server nothing is needed: the process keeps running.
// On Vercel the function can freeze once it replies, so serverless.ts registers a waiter
// (waitUntil) that keeps the function alive until the work is done.
type Waiter = (p: Promise<unknown>) => void;
let waiter: Waiter | undefined;

export function setBackgroundWaiter(w: Waiter | undefined) {
  waiter = w;
}

export function inBackground(p: Promise<unknown>) {
  const safe = p.catch(() => undefined);
  if (waiter) waiter(safe);
}
