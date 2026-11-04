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

export function SupportPage() {
  const { state, dispatch } = useDemoState();
  const [open, setOpen] = useState(QUESTIONS[0]?.q ?? "");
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
    toast.success("Request saved", { description: "This is a demo, so no real ticket is sent." });
  };

  return (
    <PageFrame
      eyebrow="Here to help"
      title="Support, made simple."
      description="A few useful answers about the SaaraKaam prototype."
    >
      <DemoNotice live={"Send a request and the SaaraKaam team replies here."}>
        Prototype support: requests are saved in this browser and shown in the demo admin overview.
      </DemoNotice>
      <section className="support-panel">
        {QUESTIONS.map(({ q, a }) => (
          <div key={q} className="faq-item">
            <button
              type="button"
              aria-expanded={open === q}
              onClick={() => setOpen(open === q ? "" : q)}
            >
              <span>{q}</span>
              <ChevronDown size={17} />
            </button>
            {open === q && <p>{a}</p>}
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
          <Button type="submit">
            Send request <ArrowRight size={15} />
          </Button>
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
          <small>Messages here are automatic samples.</small>
        </span>
        <Button asChild variant="outline">
          <Link to="/messages">
            Open demo messages <ArrowRight size={14} />
          </Link>
        </Button>
      </section>
    </PageFrame>
  );
}
