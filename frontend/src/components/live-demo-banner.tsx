import { useEffect, useState } from "react";
import { Radio, Sparkles } from "lucide-react";
import { apiEnabled } from "@/lib/api";

// Public launch target: four days from the original preview announcement.
const LAUNCH_AT = new Date("2026-11-28T19:48:00+05:30").getTime();

function getRemaining() {
  return Math.max(0, LAUNCH_AT - Date.now());
}

function two(value: number) {
  return String(value).padStart(2, "0");
}

export function LiveDemoBanner() {
  // Start from a deterministic server/client value; read the live clock only after hydration.\n  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setRemaining(getRemaining());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const totalSeconds = Math.floor((remaining ?? 0) / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const demoMode = !apiEnabled;

  return (
    <section className="live-demo-banner" aria-label="SaaraKaam launch announcement">
      <div className="live-demo-inner">
        <div className="live-demo-message">
          <span className="live-demo-spark"><Sparkles size={15} /></span>
          <span className="live-demo-copy">
            <strong>"4 DAYS LEFT UNTIL SERVICES GO LIVE"</strong>
            <span className="live-demo-separator" aria-hidden="true">•</span>
            <span>"THE DEMO WEBSITE IS LIVE NOW"</span>
          </span>
        </div>
        <div className="live-demo-countdown">
          <span className="live-demo-countdown-label">
            <Radio size={13} />
            {remaining === null ? "SERVICES GO LIVE IN" : remaining > 0 ? "SERVICES GO LIVE IN" : "LAUNCH UPDATE"}
          </span>
          {remaining === null ? (\n            <div className="live-demo-time" aria-hidden="true">\n              <span><strong>--</strong><small>DAY</small></span><i>:</i>\n              <span><strong>--</strong><small>HR</small></span><i>:</i>\n              <span><strong>--</strong><small>MIN</small></span><i>:</i>\n              <span><strong>--</strong><small>SEC</small></span>\n            </div>\n          ) : remaining > 0 ? (
            <div className="live-demo-time" role="timer" aria-label={`${days} days, ${hours} hours, ${minutes} minutes and ${seconds} seconds remaining`}>
              <span><strong>{two(days)}</strong><small>DAY</small></span>
              <i>:</i>
              <span><strong>{two(hours)}</strong><small>HR</small></span>
              <i>:</i>
              <span><strong>{two(minutes)}</strong><small>MIN</small></span>
              <i>:</i>
              <span><strong>{two(seconds)}</strong><small>SEC</small></span>
            </div>
          ) : (
            <span className="live-demo-ended">The demo website is live now</span>
          )}
        </div>
      </div>
      <span className="live-demo-progress" aria-hidden="true" />
    </section>
  );
}
