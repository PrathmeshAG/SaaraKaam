import { AlertTriangle, CalendarClock, CheckCircle2, CircleDollarSign, ClipboardList, FileCheck2, ShieldCheck } from "lucide-react";
import { SectionHeading } from "@/components/sabkaam-shell";

const groups = [
  {
    icon: CalendarClock,
    title: "1. Booking time & arrival",
    points: [
      "Accept a booking only when you can reach the customer at the selected date and time.",
      "If you may be late, inform the customer in the app before the appointment.",
      "You get a 60-minute grace period after the booked time. If you do not arrive and the visit is not verified in that period, the booking is automatically cancelled and the customer receives a full refund.",
      "A no-show costs you 1 customer credit and adds 1 strike. At 3 strikes, your workman profile is suspended until SaaraKaam Support reviews it. Only an admin can reactivate it.",
    ],
  },
  {
    icon: ShieldCheck,
    title: "2. Four-digit visit code",
    points: [
      "Ask the customer for the 4-digit visit code only after you physically reach the booking address.",
      "Enter the code in the booking screen. A correct code confirms your arrival; it does not mean the job is complete.",
      "Never ask the customer to send the code before you arrive. Never enter a code on the customer's behalf.",
      "The visit charge is recorded and held after code verification. It is released to your wallet only after the work is marked done and accepted, or after a Support decision.",
    ],
  },
  {
    icon: CircleDollarSign,
    title: "3. Visit charge & payment",
    points: [
      "The visit charge is not an instant payout when the code is entered.",
      "For a completed job, the customer checks the finished work. Once accepted (or automatically accepted after the displayed confirmation period), the visit charge is settled to your wallet.",
      "If the visit happened but the customer decides not to hire you before work starts, the booking can be closed as a completed visit and the visit charge is settled to you.",
      "If a complaint or risk check is open, the amount can remain on hold until an admin reviews the booking.",
      "The job price is settled directly between you and the customer; the visit charge is handled through your SaaraKaam wallet.",
    ],
  },
  {
    icon: FileCheck2,
    title: "4. Work completion & proof",
    points: [
      "Start work only after the visit code is verified and, for visit-first bookings, the customer accepts your quote.",
      "When the job is finished, mark it done in the app, add at least one clear after-work photo, and enter the final details accurately.",
      "Do not mark unfinished work as completed. Keep before/after photos and booking chat as proof.",
    ],
  },
  {
    icon: AlertTriangle,
    title: "5. If the job cannot be completed",
    points: [
      "Do not mark the job complete if you could not do the work. Tell the customer what happened and keep the conversation in the app.",
      "Record the exact reason and relevant proof, such as unavailable materials, unsafe site conditions, customer changing the scope, access denied, or a genuine technical limitation.",
      "If the customer is unavailable, use the booking's “Customer not at home?” report only after you have left for the visit and reached the address.",
      "If either side raises a complaint, the visit charge and refund are decided by Support after reviewing both sides. The outcome may be a refund, release to the workman, or a split. A failed job is not automatically treated as a worker no-show.",
    ],
  },
  {
    icon: ClipboardList,
    title: "6. Fair conduct & account action",
    points: [
      "Keep all booking updates and agreements inside SaaraKaam. Do not share or request the visit code early.",
      "A no-show strike is separate from a genuine work issue. Support reviews complaints using booking history, photos, code verification and both sides' explanation.",
      "Three no-show strikes suspend the profile. Contact Support to request a review; only an admin can unsuspend the account.",
    ],
  },
];

export function WorkerRulesTab() {
  return (
    <section className="grid gap-4 notranslate" translate="no">
      <div>
        <SectionHeading title="Workman rules & visit payments" />
        <p className="mt-1 text-sm text-muted-foreground">
          Read these before accepting a booking. These steps protect you and the customer.
        </p>
      </div>
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
        <div className="flex items-center gap-2 font-semibold">
          <CheckCircle2 size={18} /> Remember: code verifies arrival, not job completion
        </div>
        <p className="mt-1">
          Enter the customer's 4-digit code only when you reach. Your visit charge is held at that
          point and moves to your wallet after the work is completed and accepted, or Support makes
          a decision.
        </p>
      </div>
      {groups.map(({ icon: Icon, title, points }) => (
        <article key={title} className="rounded-xl border border-border bg-card p-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <Icon size={18} className="shrink-0 text-primary" />
            {title}
          </h3>
          <ul className="mt-3 grid gap-2">
            {points.map((point) => (
              <li key={point} className="flex gap-2 text-sm leading-6 text-muted-foreground">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}
      <p className="text-xs text-muted-foreground">
        Booking-specific instructions and the decision shown in your booking timeline always apply.
        If you are unsure, contact SaaraKaam Support before taking action.
      </p>
    </section>
  );
}
