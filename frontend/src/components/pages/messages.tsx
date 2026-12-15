import { chatTemplatesFor } from "@/lib/contact";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Lock, MessageCircle, Phone, Plus, Search, SendHorizontal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { DemoNotice, PageFrame } from "@/components/sabkaam-shell";
import { Button } from "@/components/ui/button";
import { useDemoState } from "@/lib/demo-state";
import { EmptyState, ReportButton, Time } from "./shared";

const QUICK = [
  "What time can you come?",
  "What is the visit charge?",
  "Is the work possible today?",
  "Please share the price for the job.",
];

const dayOf = (iso: string) => {
  const d = new Date(iso);
  const diff = Math.floor(
    (new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000,
  );
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

export function MessagesPage({ initialConversation = "" }: { initialConversation?: string }) {
  const { state, dispatch, sendMessage, businessFlowAccess } = useDemoState();
  const [activeId, setActiveId] = useState(initialConversation);
  const [text, setText] = useState("");
  const [find, setFind] = useState("");
  const [typing, setTyping] = useState(false);
  const history = useRef<HTMLDivElement>(null);
  const current =
    state.conversations.find((c) => c.id === activeId) ??
    (activeId ? undefined : state.conversations[0]);
  const list = useMemo(
    () =>
      state.conversations.filter((c) => c.name.toLowerCase().includes(find.trim().toLowerCase())),
    [state.conversations, find],
  );

  useEffect(() => {
    if (current && current.unread > 0) dispatch({ type: "readConversation", id: current.id });
  }, [current?.id, current?.unread, dispatch]);
  useEffect(() => {
    history.current?.scrollTo({ top: history.current.scrollHeight });
  }, [current?.messages.length, typing]);

  const send = (value: string) => {
    if (!value.trim() || !current) return;
    if (!sendMessage(current.id, value.trim())) return;
    setText("");
    if (!current.withUserId) {
      setTyping(true);
      window.setTimeout(() => setTyping(false), 1500);
    }
  };
  const showThread = Boolean(activeId);
  const locked = Boolean(current?.withUserId) && current?.open !== true;

  return (
    <div className="notranslate" translate="no">
      <style>{`
        @media (max-width: 760px) {
          .page-container:has(.ms-shell.show-thread) {
            padding-top: max(30px, env(safe-area-inset-top, 0px));
            padding-bottom: 24px;
          }
          .page-container:has(.ms-shell.show-thread) > .page-heading {
            margin-top: 0;
            padding-top: 6px;
          }
          .ms-shell.show-thread {
            display: block;
            width: 100%;
            height: auto;
            min-height: 0;
            overflow: visible;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            background: transparent;
          }
          .ms-shell.show-thread .ms-thread {
            display: flex;
            width: 100%;
            height: min(760px, max(420px, calc(100dvh - 230px)));
            min-height: 420px;
            overflow: hidden;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            background: #f8fbfa;
          }
          .ms-shell.show-thread .ms-head {
            flex: 0 0 auto;
            flex-wrap: nowrap;
            gap: 0.55rem;
            min-height: 3.9rem;
            padding: 0.6rem 0.8rem;
          }
          .ms-shell.show-thread .ms-head .ms-avatar.big {
            width: 2.35rem;
            height: 2.35rem;
          }
          .ms-shell.show-thread .ms-who {
            flex: 1 1 auto;
            min-width: 0;
            overflow: hidden;
          }
          .ms-shell.show-thread .ms-who strong,
          .ms-shell.show-thread .ms-who small {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .ms-shell.show-thread .ms-head > :last-child {
            flex: 0 0 auto;
          }
          .ms-shell.show-thread .ms-safe {
            flex: 0 0 auto;
            padding: 0.65rem 0.85rem;
          }
          .ms-shell.show-thread .ms-history {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            overscroll-behavior: contain;
            padding: 0.9rem 0.8rem;
          }
          .ms-shell.show-thread .ms-bubble {
            max-width: 86%;
          }
          .ms-shell.show-thread .ms-composer {
            flex: 0 0 auto;
            padding: 0.65rem 0.75rem max(84px, calc(72px + env(safe-area-inset-bottom, 0px)));
          }
          .ms-shell.show-thread .ms-quick {
            flex: 0 0 auto;
          }
        }
      `}</style>
      <PageFrame
        eyebrow="Chat"
        title="Messages"
        description="Ask about the day, the time and the work. Keep it here, it is safe here."
      >
        {!state.serverLive && (
          <DemoNotice live={null}>
            Messages are shown locally in this browser. Replies are automatic samples, not real
            people.
          </DemoNotice>
        )}
        <div className={`ms-shell ${showThread ? "show-thread" : ""}`}>
          <aside className="ms-list" aria-label="Conversations">
            <div className="ms-search">
              <Search size={15} />
              <input
                aria-label="Search conversations"
                placeholder="Search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
              />
            </div>
            <div className="ms-items">
              {list.map((c) => {
                const last = c.messages[c.messages.length - 1];
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`ms-item ${current?.id === c.id ? "active" : ""}`}
                    onClick={() => setActiveId(c.id)}
                  >
                    <span className="ms-avatar">{c.name.charAt(0)}</span>
                    <span className="ms-meta">
                      <strong>{c.name}</strong>
                      <small>{last ? last.text.slice(0, 40) : `${c.role} · ${c.topic}`}</small>
                    </span>
                    <span className="ms-side">
                      {last && (
                        <small>
                          <Time iso={last.at} />
                        </small>
                      )}
                      {c.unread > 0 && <b aria-label={`${c.unread} unread`}>{c.unread}</b>}
                    </span>
                  </button>
                );
              })}
              {list.length === 0 && <p className="ms-none">No conversation found.</p>}
            </div>
            <Link to="/workers" search={{}} className="ms-new">
              <Plus size={15} /> New conversation
            </Link>
          </aside>
          {current ? (
            <section className="ms-thread" aria-label={`Conversation with ${current.name}`}>
              <header className="ms-head">
                <Button
                  variant="ghost"
                  size="icon"
                  className="ms-back"
                  aria-label="Back to conversations"
                  onClick={() => setActiveId("")}
                >
                  <ArrowLeft size={18} />
                </Button>
                <span className="ms-avatar big">{current.name.charAt(0)}</span>
                <span className="ms-who">
                  <strong>{current.name}</strong>
                  <small>
                    {current.role} · about {current.topic}
                  </small>
                </span>
                <ReportButton
                  targetType="Message"
                  targetId={current.id}
                  targetName={`Conversation with ${current.name}`}
                />
              </header>
              <p className="ms-safe">
                <Lock size={13} />
                <span>
                  {current.kind === "job" ? (
                    "Talk about the job, the interview and the pay. Never pay anyone money to get a job."
                  ) : (
                    <>
                      Phone numbers, WhatsApp, Instagram and links are blocked here. Book on SaaraKaam
                      to keep your payment safe, then use <Phone size={12} /> Call after confirmation.
                    </>
                  )}
                </span>
              </p>
              <div className="ms-history" ref={history} role="log" aria-live="polite">
                {current.messages.length === 0 && (
                  <div className="ms-hello">
                    <MessageCircle size={28} />
                    <p>
                      Say hello to {current.name.split(" ")[0]}.{" "}
                      {current.kind === "job"
                        ? "Ask about the job or the interview."
                        : "Mention the day and time you have in mind."}
                    </p>
                  </div>
                )}
                {current.messages.map((m, i) => {
                  const prev = current.messages[i - 1];
                  const newDay = !prev || dayOf(prev.at) !== dayOf(m.at);
                  const joined = prev && prev.own === m.own && !newDay;
                  return (
                    <div key={m.id}>
                      {newDay && <span className="ms-day">{dayOf(m.at)}</span>}
                      <div className={`ms-row ${m.own ? "own" : ""} ${joined ? "joined" : ""}`}>
                        <div className="ms-bubble">
                          {m.text}
                          <small>
                            <Time iso={m.at} />
                          </small>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {typing && (
                  <div className="ms-row">
                    <div className="ms-bubble typing" aria-label={`${current.name} is typing`}>
                      <i />
                      <i />
                      <i />
                    </div>
                  </div>
                )}
              </div>
              {locked && (
                <p className="px-3 text-xs text-muted-foreground">
                  Chat opens fully after your booking is paid and the worker accepts. Until then, pick
                  one of these messages.
                </p>
              )}
              {current.kind !== "job" && (
                <div className="ms-quick" aria-label="Quick questions">
                  {(locked ? chatTemplatesFor(current.topic || current.role) : QUICK).map((q) => (
                    <button key={q} type="button" onClick={() => send(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              )}
              {!locked && (
                <form
                  className="ms-composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(text);
                  }}
                >
                  <input
                    aria-label="Write a message"
                    placeholder="Write a message…"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    maxLength={500}
                  />
                  <button aria-label="Send message" type="submit" disabled={!text.trim()}>
                    <SendHorizontal size={18} />
                  </button>
                </form>
              )}
            </section>
          ) : (
            <section className="ms-thread ms-empty">
              <EmptyState
                title="No conversation selected."
                text={businessFlowAccess ? "Message a worker from their page or an employer from a job." : "Message a worker from their page."}
                action={
                  <Button asChild>
                    <Link to="/workers" search={{}}>
                      Browse workers
                    </Link>
                  </Button>
                }
              />
            </section>
          )}
        </div>
      </PageFrame>
    </div>
  );
}
