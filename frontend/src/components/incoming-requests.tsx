import { Link } from "@tanstack/react-router";
import { BellOff, BellRing, Check, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { isRinging, ringMuted, setRingMuted, startRing, stopBookingAlert, unlockSound } from "@/lib/ring";
import { leadsLeft } from "@/lib/store";
import { formatCountdown, useNow } from "@/lib/use-now";
import { formatINR } from "@/lib/sabkaam";

/**
 * A worker with a booking request waiting sees it on every screen, with its basic details, a countdown, a ring and
 * Accept / Reject buttons. It rings until the request is answered or lapses.
 */
export function IncomingRequests() {
  const { state, me, dispatch } = useDemoState();
  const now = useNow(1000);
  const [muted, setMuted] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const previousIds = useRef<string[]>([]);
  const waiting = me
    ? state.workRequests.filter((r) => r.workerId === me.id && r.status === "New" && now > 0 && Date.parse(r.expiresAt) > now)
    : [];
  const first = waiting[0];
  const key = waiting.map((r) => r.id).join(",");
  const keyRef = useRef(key);
  keyRef.current = key;

  useEffect(() => setMuted(ringMuted()), []);
  // Ring while something waits. A browser that wants a tap first gets one from the bar below.
  useEffect(() => {
    const currentIds = waiting.map((request) => request.id);
    for (const id of previousIds.current) {
      if (!currentIds.includes(id)) stopBookingAlert(id);
    }
    previousIds.current = currentIds;
    if (!key) {
      stopBookingAlert();
      setNeedsTap(false);
      return;
    }
    if (ringMuted()) return;
    setNeedsTap(!startRing());
  }, [key]);
  // The phone alert tells an open app to ring too.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      const message = e.data as { type?: string; bookingId?: string } | null;
      if (message?.type === "stop") stopBookingAlert(message.bookingId);
      if (message?.type === "ring" && document.visibilityState === "visible" && !ringMuted()) setNeedsTap(!startRing());
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") stopBookingAlert();
      else if (keyRef.current && !ringMuted()) setNeedsTap(!startRing());
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stopBookingAlert();
    };
  }, []);

  if (!me || !first) return null;
  const credits = leadsLeft(state, me);
  const left = Date.parse(first.expiresAt) - now;
  const answer = (response: "accept" | "decline") => {
    unlockSound();
    stopBookingAlert(first.id);
    dispatch({ type: "respondRequest", id: first.id, response, at: nowIso() });
    toast(response === "accept" ? `Accepted. The customer has ${state.adminSettings.payWindowMins} minutes to pay.` : "Rejected.");
  };
  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    setRingMuted(next);
    if (!next && key) setNeedsTap(!startRing());
  };
  return (
    <section
      className="fixed inset-x-2 bottom-2 z-50 mx-auto grid max-w-lg gap-2 rounded-xl border border-primary bg-card p-3 shadow-xl sm:bottom-4 notranslate"
      translate="no"
      role="alertdialog"
      aria-live="assertive"
      aria-label="New booking request"
    >
      <header className="flex items-center justify-between gap-2">
        <strong className="flex items-center gap-1.5 text-sm">
          <BellRing size={16} className={isRinging() ? "animate-pulse" : ""} />
          {waiting.length > 1 ? `${waiting.length} booking requests waiting` : "New booking request"}
        </strong>
        <span className="tabular-nums text-sm font-semibold" aria-label="Time left to answer">
          {formatCountdown(left)}
        </span>
      </header>
      <p className="text-sm">
        {[first.area || first.city, first.approxKm ? `approx ${first.approxKm} km away` : "", first.time === "ASAP" ? "as soon as possible" : `${first.date} ${first.time}`, first.budget > 0 ? `about ${formatINR(first.budget)}` : ""]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {first.note && <p className="line-clamp-2 text-xs text-muted-foreground">{first.note}</p>}
      {credits < 1 && (
        <p className="text-xs text-red-700">
          You have no customer credits left. <Link to="/worker" className="underline">Get credits</Link> to accept.
        </p>
      )}
      {needsTap && !muted && (
        <button type="button" className="text-left text-xs underline" onClick={() => {
            unlockSound();
            setNeedsTap(!startRing());
          }}>
          Tap here to turn the ring sound on
        </button>
      )}
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => answer("accept")} disabled={credits < 1}>
          <Check size={14} /> Accept
        </Button>
        <Button size="sm" variant="outline" onClick={() => answer("decline")}>
          <X size={14} /> Reject
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={toggleSound} aria-label={muted ? "Turn ring on" : "Turn ring off"}>
          {muted ? <BellOff size={14} /> : <BellRing size={14} />}
        </Button>
        <Button asChild size="sm" variant="ghost">
          <Link to="/worker" search={{ tab: "home" }}>
            Details
          </Link>
        </Button>
      </div>
    </section>
  );
}
