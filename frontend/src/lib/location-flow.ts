// One in-memory flag per page load. It is deliberately NOT stored in sessionStorage:
// a mobile tab or installed app can stay alive for days, and the permission flow must
// run again every time the app is opened while no location is set.
export const LOCATION_FLOW_EVENT = "saarakaam:location-flow-complete";
let done = false;
export const isLocationFlowDone = (): boolean => done;
export function markLocationFlowDone(): void {
  done = true;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(LOCATION_FLOW_EVENT));
}
export function resetLocationFlowForTests(): void { done = false; }
