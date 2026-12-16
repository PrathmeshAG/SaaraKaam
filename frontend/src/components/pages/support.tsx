import { apiEnabled } from "@/lib/api";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  MessageCircle,
  Search,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { nowIso, useDemoState } from "@/lib/demo-state";
import { uid } from "@/lib/store";
import { StatusChip, Time } from "./shared";
import "./support.css";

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

const CATEGORIES = ["All", "Bookings", "Payments", "Workers", "Refunds"] as const;
type Category = (typeof CATEGORIES)[number];

function categoryForQuestion(question: string): Exclude<Category, "All"> {
  const value = question.toLowerCase();
  if (/refund|cancel/.test(value)) return "Refunds";
  if (/pay|charge|checkout/.test(value)) return "Payments";
  if (/worker|provider|profile|verified/.test(value)) return "Workers";
  return "Bookings";
}

export function SupportPage() {
  const { state, dispatch, anyBusy, businessFlowAccess } = useDemoState();
  const questions = (apiEnabled ? LIVE_QUESTIONS : QUESTIONS).filter(
    (question) => businessFlowAccess || question.q !== "Why is my job post waiting?",
  );
  const [open, setOpen] = useState(questions[0]?.q ?? "");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category>("All");
  const [helpful, setHelpful] = useState<Record<string, "yes" | "no">>({});
  const [expandedTicket, setExpandedTicket] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ subject?: string; message?: string }>({});

  const visibleQuestions = useMemo(() => {
    const term = search.trim().toLowerCase();
    return questions.filter((question) => {
      const matchesCategory = category === "All" || categoryForQuestion(question.q) === category;
      const matchesSearch = !term || `${question.q} ${question.a}`.toLowerCase().includes(term);
      return matchesCategory && matchesSearch;
    });
  }, [questions, category, search]);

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
    toast.info(apiEnabled ? "Sending support request…" : "Demo request saved", {
      description: apiEnabled
        ? "We will confirm it after the server accepts your request."
        : "This request stays in this browser and is not sent to the SaaraKaam team.",
    });
  };

  const openWhatsApp = () => {
    window.open(
      `https://wa.me/?text=${encodeURIComponent("Hi SaaraKaam team, I need help with my account.")}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  return (
    <PageFrame
      eyebrow="Here to help"
      title="Support, made simple."
      description={
        apiEnabled
          ? businessFlowAccess
            ? "Worker, customer and business support. Send a request, browse FAQs, or follow up on your tickets."
            : "Worker and customer support. Send a request, browse FAQs, or follow up on your tickets."
          : "Worker and customer support. Send a request, browse FAQs, or follow up on your tickets."
      }
      wide
    >
      <div className="support-page">
        {!apiEnabled && (
          <DemoNotice live={null}>
            Demo support: requests stay in this browser and are not sent to the SaaraKaam team.
          </DemoNotice>
        )}

        <div className="support-mobile-search">
          <Search size={17} aria-hidden="true" />
          <Input
            aria-label="Search help topics and FAQs"
            placeholder="Search help topics, FAQs..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <div className="support-layout">
          <section className="support-faq-column" aria-labelledby="support-faq-heading">
            <div className="support-section-heading">
              <div>
                <span className="support-kicker">Find your answer</span>
                <h2 id="support-faq-heading">Frequently Asked Questions</h2>
              </div>
              <span className="support-count">{visibleQuestions.length} topics</span>
            </div>

            <div className="support-search">
              <Search size={17} aria-hidden="true" />
              <Input
                aria-label="Search help topics and FAQs"
                placeholder="Search help topics, FAQs..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <kbd>⌘ K</kbd>
            </div>

            <div className="support-categories" aria-label="Filter FAQs by category">
              {CATEGORIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={category === item ? "is-active" : ""}
                  aria-pressed={category === item}
                  onClick={() => setCategory(item)}
                >
                  {item}
                </button>
              ))}
            </div>

            <div className="support-faq-list">
              {visibleQuestions.map(({ q, a }, index) => {
                const isOpen = open === q;
                return (
                  <article className={`support-faq-card ${isOpen ? "is-open" : ""}`} key={q}>
                    <button
                      type="button"
                      className="support-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpen(isOpen ? "" : q)}
                    >
                      <span className="support-faq-number">{String(index + 1).padStart(2, "0")}</span>
                      <span className="support-faq-question">{q}</span>
                      <ChevronDown size={18} aria-hidden="true" />
                    </button>
                    {isOpen && (
                      <div className="support-faq-answer">
                        <p>
                          {q === "Why is my job post waiting?" && !businessFlowAccess
                            ? "The team reviews new work posts before they appear on your worker profile. Check your Activity page for updates."
                            : a}
                        </p>
                        <div className="support-helpful">
                          <span>{helpful[q] ? "Thanks for your feedback" : "Was this helpful?"}</span>
                          <button
                            type="button"
                            aria-label={`Yes, ${q} was helpful`}
                            aria-pressed={helpful[q] === "yes"}
                            className={helpful[q] === "yes" ? "is-selected" : ""}
                            onClick={() => setHelpful((current) => ({ ...current, [q]: "yes" }))}
                          >
                            <ThumbsUp size={14} /> Yes
                          </button>
                          <button
                            type="button"
                            aria-label={`No, ${q} was not helpful`}
                            aria-pressed={helpful[q] === "no"}
                            className={helpful[q] === "no" ? "is-selected" : ""}
                            onClick={() => setHelpful((current) => ({ ...current, [q]: "no" }))}
                          >
                            <ThumbsDown size={14} /> No
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
              {visibleQuestions.length === 0 && (
                <div className="support-empty-search">
                  <Search size={20} />
                  <strong>No matching help topics</strong>
                  <span>Try another keyword or choose a different category.</span>
                  <button type="button" onClick={() => { setSearch(""); setCategory("All"); }}>
                    Clear filters
                  </button>
                </div>
              )}
            </div>

            <div className="support-quick-help">
              <div className="support-quick-help-title">
                <span>Still need help?</span>
                <small>Choose the next best step</small>
              </div>
              <button type="button" onClick={() => toast.info("Phone support is not available here. Send a request and our team will follow up.")}>
                <span className="support-quick-icon"><MessageCircle size={17} /></span>
                <span><strong>Call Support</strong><small>Request a callback</small></span>
                <ArrowUpRight size={15} />
              </button>
              <button type="button" onClick={openWhatsApp}>
                <span className="support-quick-icon"><MessageCircle size={17} /></span>
                <span><strong>Chat on WhatsApp</strong><small>Continue in WhatsApp</small></span>
                <ArrowUpRight size={15} />
              </button>
              <Link to="/legal/$slug" params={{ slug: "terms" }}>
                <span className="support-quick-icon"><FileText size={17} /></span>
                <span><strong>Platform Policies</strong><small>Read terms and policies</small></span>
                <ArrowUpRight size={15} />
              </Link>
            </div>
          </section>

          <aside className="support-side-column">
            <section className="support-form-card" aria-labelledby="support-form-heading">
              <div className="support-card-heading">
                <span className="support-card-icon"><MessageCircle size={19} /></span>
                <div>
                  <span className="support-kicker">We’re listening</span>
                  <h2 id="support-form-heading">Still need a hand?</h2>
                  <p>Tell us what’s going on and we’ll help you get it sorted.</p>
                </div>
              </div>
              <form onSubmit={submit} noValidate>
                <label className="field-label" htmlFor="ticket-subject">Subject</label>
                <Input
                  id="ticket-subject"
                  value={subject}
                  placeholder="e.g. Booking or payment issue"
                  onChange={(event) => setSubject(event.target.value)}
                  aria-invalid={Boolean(errors.subject)}
                />
                {errors.subject && <p className="form-error" role="alert">{errors.subject}</p>}
                <label className="field-label" htmlFor="ticket-message">What happened?</label>
                <Textarea
                  id="ticket-message"
                  rows={5}
                  placeholder="Share a few details so we can help..."
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  aria-invalid={Boolean(errors.message)}
                />
                {errors.message && <p className="form-error" role="alert">{errors.message}</p>}
                <Button type="submit" disabled={anyBusy}>
                  {anyBusy ? "Sending…" : "Send Request"} <ArrowRight size={16} />
                </Button>
                <small className="support-form-note"><CheckCircle2 size={13} /> Your request stays linked to your account.</small>
                <small className="support-form-note">Prefer a conversation? <Link to="/messages">Open messages</Link></small>
              </form>
            </section>

            <section className="support-requests-card" aria-labelledby="support-requests-heading">
              <div className="support-requests-heading">
                <div>
                  <span className="support-kicker">Your support history</span>
                  <h2 id="support-requests-heading">Your Requests <span>({state.tickets.length})</span></h2>
                </div>
                <Clock3 size={19} />
              </div>
              {state.tickets.length > 0 ? (
                <div className="support-ticket-list">
                  {state.tickets.map((ticket) => {
                    const expanded = expandedTicket === ticket.id;
                    return (
                      <article className={`support-ticket ${expanded ? "is-expanded" : ""}`} key={ticket.id}>
                        <div className="support-ticket-top">
                          <strong>{ticket.subject}</strong>
                          <StatusChip status={ticket.status} />
                        </div>
                        <p className="support-ticket-preview">{ticket.message}</p>
                        <div className="support-ticket-meta">
                          <span><Clock3 size={13} /> <Time iso={ticket.at} mode="date" /></span>
                          {ticket.supportLabel && <span className="verified-mark">{ticket.supportLabel}</span>}
                        </div>
                        {expanded && (
                          <div className="support-ticket-discussion">
                            <div><strong>Your request</strong><p>{ticket.message}</p></div>
                            {ticket.answer ? <div className="support-ticket-reply"><strong>SaaraKaam Support</strong><p>{ticket.answer}</p></div> : <p className="support-ticket-waiting">Our team hasn’t replied yet. We’ll show the discussion here.</p>}
                          </div>
                        )}
                        <button
                          type="button"
                          className="support-ticket-action"
                          aria-expanded={expanded}
                          onClick={() => setExpandedTicket(expanded ? null : ticket.id)}
                        >
                          {expanded ? "Hide discussion" : "View discussion"} <ArrowRight size={14} />
                        </button>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="support-no-requests">
                  <span><FileText size={21} /></span>
                  <strong>No requests yet</strong>
                  <p>Your support requests and replies will appear here.</p>
                </div>
              )}
            </section>
          </aside>
        </div>
      </div>
    </PageFrame>
  );
}
