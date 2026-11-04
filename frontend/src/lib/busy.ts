// A tiny counter of how many requests are going to the server right now. Buttons read it so that any
// button that starts a request can show a spinner by itself, without each page wiring it up.
let count = 0;
const listeners = new Set<() => void>();
export const busyCount = () => count;
export function busyBegin() {
  count += 1;
  listeners.forEach((l) => l());
}
export function busyEnd() {
  count = Math.max(0, count - 1);
  listeners.forEach((l) => l());
}
export function onBusyChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
