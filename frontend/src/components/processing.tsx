// "Booking is processing" screen. Shown while a booking request is still travelling to the server,
// so the customer sees progress instead of an empty page.
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check } from "lucide-react";

const STEPS = ["Sending your request", "Telling the worker", "Getting your booking ready"];

export function BookingProcessing({ worker }: { worker?: string }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = [
      window.setTimeout(() => setStep(1), 1200),
      window.setTimeout(() => setStep(2), 3200),
    ];
    return () => t.forEach(window.clearTimeout);
  }, []);
  return (
    <div className="processing-screen" role="status" aria-live="polite">
      <motion.div
        className="processing-card"
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
      >
        <div className="processing-orbit" aria-hidden="true">
          <span className="processing-ring" />
          <span className="processing-ring is-second" />
          <span className="processing-core">
            <Check size={26} strokeWidth={3} />
          </span>
        </div>
        <h2>Booking is processing</h2>
        <p>
          {worker ? `We are sending your request to ${worker}.` : "We are sending your request."}{" "}
          Please keep this page open, it takes a few seconds.
        </p>
        <ol className="processing-steps">
          {STEPS.map((label, i) => (
            <li key={label} className={i < step ? "is-done" : i === step ? "is-now" : ""}>
              <span className="processing-dot">
                {i < step ? <Check size={12} strokeWidth={3} /> : null}
              </span>
              {label}
            </li>
          ))}
        </ol>
      </motion.div>
    </div>
  );
}
