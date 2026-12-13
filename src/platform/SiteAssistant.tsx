import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { answerQuestion, startingQuestions } from "./assistant-knowledge";
import type { User } from "./types";
import "./site-assistant.css";

type Exchange = {
  question: string;
  requestId: string;
  match: ReturnType<typeof answerQuestion>;
};

function makeExchange(question: string): Exchange {
  return {
    question,
    requestId: crypto.randomUUID(),
    match: answerQuestion(question),
  };
}

export function SiteAssistant({
  user,
  demo,
  resumeQuestion,
  onSignIn,
}: {
  user: User | null;
  demo: boolean;
  resumeQuestion: string | null;
  onSignIn: (question: string) => void;
}) {
  const [input, setInput] = useState("");
  const [exchange, setExchange] = useState<Exchange | null>(() =>
    resumeQuestion ? makeExchange(resumeQuestion) : null,
  );
  const [delivery, setDelivery] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  // Paid guide text comes from the server, which checks entitlement.
  const [guideReply, setGuideReply] = useState<{
    requestId: string;
    reply: string;
  } | null>(null);
  const answerHeading = useRef<HTMLHeadingElement>(null);
  const guideTopic = exchange?.match.guideTopic;
  const requestId = exchange?.requestId;
  useEffect(() => {
    const heading = answerHeading.current;
    if (!heading) return;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  }, [requestId]);
  useEffect(() => {
    if (!guideTopic || !requestId || demo) return;
    let active = true;
    void api<{ entitled: boolean; reply?: string }>(
      `/assistant/guide/${guideTopic}`,
    )
      .then((r) => {
        if (active && r.entitled && r.reply)
          setGuideReply({ requestId, reply: r.reply });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [guideTopic, requestId, demo]);
  const prefix = demo ? "/learn/demo" : "/learn";
  // Never announce the last guide as the answer to a new question.
  const reply =
    guideReply && guideReply.requestId === requestId
      ? guideReply.reply
      : (exchange?.match.answer.reply ?? "");
  function ask(raw: string) {
    const question = raw.trim();
    if (!question || delivery === "sending") return;
    setExchange(makeExchange(question));
    setInput("");
    setDelivery("idle");
    setError("");
  }
  async function send() {
    if (!exchange || delivery !== "idle" || demo || !user?.verified) return;
    setDelivery("sending");
    setError("");
    try {
      await api("/support", "POST", {
        topic: exchange.match.topic,
        message: exchange.question,
        source: "assistant",
        requestId: exchange.requestId,
      });
      setDelivery("sent");
    } catch (err) {
      setError((err as Error).message);
      setDelivery("idle");
    }
  }
  const link = exchange?.match.answer.link;
  return (
    <>
      <div className="academy-heading">
        <h1>
          ASK JATHLETEB<span>.</span>
        </h1>
        <p>
          Team JathleteB · Find a programme, read your routine or ask about an
          exercise.
        </p>
      </div>
      <div className="assistant-panel academy-form">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
        >
          <label htmlFor="assistant-question">
            What would you like to know?
          </label>
          <textarea
            id="assistant-question"
            rows={2}
            minLength={5}
            maxLength={2000}
            disabled={delivery === "sending"}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="For example, what comes with the £50 plan?"
          />
          <button
            className="academy-button"
            disabled={input.trim().length < 5 || delivery === "sending"}
          >
            Find an answer
          </button>
        </form>
        <div className="assistant-starters" aria-label="Common questions">
          {startingQuestions.map(([, q]) => (
            <button
              type="button"
              className="academy-secondary"
              key={q}
              disabled={delivery === "sending"}
              onClick={() => ask(q)}
            >
              {q}
            </button>
          ))}
        </div>
        {exchange && (
          <div className="assistant-answer">
            <h2
              ref={answerHeading}
              tabIndex={-1}
              aria-describedby="assistant-reply"
            >
              {exchange.question}
            </h2>
            <p id="assistant-reply" aria-live="polite">
              {reply}
            </p>
            {exchange.match.guide === "recommendation" && (
              <div
                className="assistant-starters"
                aria-label="Choose the support you want"
              >
                {[
                  "I want a weekly PDF",
                  "What comes with the 12-week programme?",
                  "I want a personalised PDF",
                  "I want weekly check-ins",
                ].map((q) => (
                  <button
                    className="academy-secondary"
                    key={q}
                    disabled={delivery === "sending"}
                    onClick={() => ask(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {link && (
              <a
                href={
                  demo ? link.href.replace(/^\/learn\b/, prefix) : link.href
                }
              >
                {link.label}
              </a>
            )}
            {exchange.match.related && (
              <details key={exchange.requestId}>
                <summary>
                  Related guide · {exchange.match.related.title}
                </summary>
                <p>{exchange.match.related.answer.reply}</p>
              </details>
            )}
            <div className="assistant-handoff">
              {demo ? (
                <p>
                  Sample workspace.{" "}
                  <a href="/learn/assistant">Open Ask JathleteB</a> to message
                  him.
                </p>
              ) : !user ? (
                <button
                  type="button"
                  className="academy-secondary"
                  onClick={() => onSignIn(exchange.question)}
                >
                  Sign in to send this question
                </button>
              ) : !user.verified ? (
                <p>
                  <a href="/learn/account">Verify your email</a> to message
                  Josh.
                </p>
              ) : delivery === "sent" ? (
                <p role="status">
                  Sent. You'll hear back within 48 hours.{" "}
                  <a href="/learn/account#support-question">
                    Read his reply in your account
                  </a>
                  .
                </p>
              ) : (
                <>
                  <p>
                    {exchange.match.handoff
                      ? // Most handoff answers already say this; don't repeat it.
                        /hear back within 48 hours/.test(reply)
                        ? ""
                        : "Send it below and you'll hear back within 48 hours."
                      : "Need advice about your own situation?"}{" "}
                    Only the question shown above will be shared.
                  </p>
                  <button
                    type="button"
                    className="academy-secondary"
                    onClick={() => void send()}
                    disabled={delivery === "sending"}
                  >
                    {delivery === "sending"
                      ? "Sending…"
                      : "Send this question to Josh"}
                  </button>
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
