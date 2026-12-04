import { apiEnabled } from "@/lib/api";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { uid } from "@/lib/store";
import { StatusChip, Time } from "./shared";

const QUESTIONS = [
  {
    q: "How does demo mode work?",
    a: "The names, applications, listings and messages are sample data. Actions stay in this browser and are not sent to another person.",
  },
  {
    q: "Will I be charged for a booking?",
    a: "No. The checkout is a visual demo only. No payment information is requested and no money is processed.",
  },
  {
    q: "Are profiles or providers verified?",
    a: "No. Any profile, rating or verification badge in this prototype is illustrative and does not represent a real check.",
  },
  {
    q: "Why is my work post waiting for review?",
    a: "The demo admin reviews new posts first. Open the Admin prototype to approve it and watch it appear in Find work.",
  },
  {
    q: "How do I start over?",
    a: "Go to Settings and choose Reset demo data. Everything returns to the original sample records.",
  },
];

const LIVE_QUESTIONS = [
  {
    q: "How does a booking work?",
    a: "Pick a worker and send a request. When the worker accepts, you pay the visit charge and a small platform charge. When the worker arrives, share the 4-digit visit code. The work price is agreed with the worker and paid to them directly, in cash or UPI. When the work is done, rate it to finish the booking.",
  },
  {
    q: "What is an urgent booking?",
    a: "Your request goes to up to three suitable workers at once, then to more workers if nobody accepts in time. The first worker who accepts gets the job and you see only that worker. Nothing is charged until a worker accepts.",
  },
  {
    q: "What do I pay on SaaraKaam?",
    a: "The visit charge and a small platform charge. The visit charge is held safely and reaches the worker when you confirm the finished job, or automatically 3 hours after the worker marks the work done if you report no problem. Rating is separate. SaaraKaam takes no commission on the work price.",
  },
  {
    q: "How do refunds work?",
    a: "If you cancel before paying, nothing is charged. If you cancel after paying and early enough before the visit, the visit charge goes back to your original payment method, usually within 2 to 24 hours (some banks take up to 5 working days). The platform charge is not refunded. A very late cancel keeps the visit charge for the worker.",
  },
  {
    q: "Are workers verified?",
    a: "A green tick means our staff checked the worker's original ID. Workers without a tick have not been checked yet, so ask questions in chat before you book.",
  },
  {
    q: "Why is my job post waiting?",
    a: "A job from a business whose ID proof is not yet approved waits for staff. Send your proof from the Business page. Once it is approved, your jobs go live.",
  },
  {
    q: "How do I reach the SaaraKaam team?",
    a: "Send a request with the form below. Our reply shows up on this page.",
  },
];

export function SupportPage() {
  const { state, dispatch, anyBusy, businessFlowAccess } = useDemoState();
  const questions = (apiEnabled ? LIVE_QUESTIONS : QUESTIONS).filter(
    (question) => businessFlowAccess || question.q !== "Why is my job post waiting?",
  );
  const [open, setOpen] = useState(questions[0]?.q ?? "");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<{ subject?: string; message?: string }>({});

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    if (subject.trim().length < 3) found.subject = "Add a short subject.";
    if (message.trim().length < 10)
      found.message = "Tell us a little more (at least 10 characters).";
    setErrors(found);
    if (Object.keys(found).length) return;
    dispatch({
      type: "submitTicket",
      id: uid("ticket"),
      subject: subject.trim(),
      message: message.trim(),
      at: nowIso(),
    });
    setSubject("");
    setMessage("");
    toast.info(apiEnabled ? "Sending support request…" : "Demo request saved", { description: apiEnabled ? "We will confirm it after the server accepts your request." : "This request stays in this browser and is not sent to the SaaraKaam team." });
  };

  return (
    <PageFrame
      eyebrow="Here to help"
      title="Support, made simple."
      description={
        apiEnabled
          ? businessFlowAccess ? "Worker, customer and business support. Send a request and follow the team’s reply here." : "Worker and customer support. Send a request and follow the team’s reply here."
          : "A few useful answers about the SaaraKaam prototype."
      }
    >
      {!apiEnabled && <DemoNotice live={null}>Demo support: requests stay in this browser and are not sent to the SaaraKaam team.</DemoNotice>}
      <section className="support-panel">
        {questions.map(({ q, a }) => (
          <div key={q} className="faq-item">
            <button
              type="button"
              aria-expanded={open === q}
              onClick={() => setOpen(open === q ? "" : q)}
            >
              <span>{q}</span>
              <ChevronDown size={17} />
            </button>
            {open === q && (
              <p>
                {q === "Why is my work post waiting for review?" && !businessFlowAccess
                  ? "The team reviews new work posts before they appear on your worker profile. Check your Activity page for updates."
                  : a}
              </p>
            )}
          </div>
        ))}
      </section>
      <section className="support-form-card">
        <h2>Still need a hand?</h2>
        <form onSubmit={submit} noValidate>
          <label className="field-label" htmlFor="ticket-subject">
            Subject
          </label>
          <Input
            id="ticket-subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            aria-invalid={Boolean(errors.subject)}
          />
          {errors.subject && (
            <p className="form-error" role="alert">
              {errors.subject}
            </p>
          )}
          <label className="field-label" htmlFor="ticket-message">
            What happened?
          </label>
          <Textarea
            id="ticket-message"
            rows={4}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            aria-invalid={Boolean(errors.message)}
          />
          {errors.message && (
            <p className="form-error" role="alert">
              {errors.message}
            </p>
          )}
          <Button type="submit" disabled={anyBusy}>{anyBusy ? "Sending…" : "Send request"} <ArrowRight size={15} /></Button>
        </form>
        {state.tickets.length > 0 && (
          <div className="ticket-list">
            <h3>Your requests</h3>
            {state.tickets.map((t) => (
              <div key={t.id} className="ticket-row">
                <span>
                  <strong>{t.subject}</strong>
                  <small>
                    <Time iso={t.at} mode="date" />
                  </small>
                </span>
                <StatusChip status={t.status} />
                {t.supportPlan === "ustaad" && (
                  <span className="verified-mark">Special support</span>
                )}
                {t.supportPlan === "karigar" && (
                  <span className="verified-mark">Priority support</span>
                )}
                {t.supportPlan === "free" && t.priority === "Urgent" && (
                  <span className="verified-mark">Priority help</span>
                )}
                {t.answer && <p className="ticket-answer">Reply: {t.answer}</p>}
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="support-contact">
        <span className="support-contact-icon">
          <MessageCircle size={20} />
        </span>
        <span>
          <strong>Prefer to chat?</strong>
          <small>
            {apiEnabled
              ? businessFlowAccess ? "Chat with workers and employers." : "Chat with workers."
              : "Messages here are automatic samples."}
          </small>
        </span>
        <Button asChild variant="outline">
          <Link to="/messages">
            {apiEnabled ? "Open messages" : "Open demo messages"} <ArrowRight size={14} />
          </Link>
        </Button>
      </section>
    </PageFrame>
  );
}
