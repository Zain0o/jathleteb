import { useEffect, useState } from "react";
import { api } from "./api";
import { displayDate } from "./types";

export type SupportTopic =
  "wrong-level" | "plan-change" | "refund" | "coaching" | "question";
const topics: [SupportTopic, string][] = [
  ["wrong-level", "I think I was placed at the wrong level"],
  ["plan-change", "I’d like a change to my plan"],
  ["refund", "Refund or cancellation"],
  ["coaching", "Online coaching"],
  ["question", "Something else"],
];
type Request = {
  id: string;
  topic: SupportTopic;
  message: string;
  reply: string | null;
  created_at: string;
  replied_at: string | null;
};

// Customers message Josh directly. Plan changes, refunds and coaching
// decisions are always Josh's, never the site's.
export function SupportForm({
  topic: initial = "question",
  compact = false,
  demo = false,
}: {
  topic?: SupportTopic;
  compact?: boolean;
  demo?: boolean;
}) {
  const [topic, setTopic] = useState<SupportTopic>(initial),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [requests, setRequests] = useState<Request[]>([]),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (demo || compact) return;
    let alive = true;
    void api<{ requests: Request[] }>("/support")
      .then((r) => alive && setRequests(r.requests))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [demo, compact, refresh]);
  return (
    <section
      className="academy-form support-form"
      aria-labelledby={`support-${initial}`}
    >
      <h3 id={`support-${initial}`}>
        {initial === "wrong-level" ? "WRONG LEVEL?" : "MESSAGE JOSH"}
      </h3>
      <p className="academy-help">
        {initial === "wrong-level"
          ? "If your programme feels like the wrong level, tell Josh. He’ll review it and move you to the right level free of charge."
          : "Plan changes, refunds and coaching questions go straight to Josh. He replies here."}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (demo) {
            setStatus("Sample only: nothing is sent to Josh.");
            return;
          }
          setBusy(true);
          setError("");
          setStatus("");
          try {
            await api("/support", "POST", { topic, message });
            setMessage("");
            setStatus("Sent. Josh will reply here.");
            setRefresh((n) => n + 1);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {!compact && (
          <label>
            What is it about?
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value as SupportTopic)}
            >
              {topics.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Your message
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
            minLength={5}
            maxLength={2000}
            rows={compact ? 3 : 4}
            placeholder={
              initial === "wrong-level"
                ? "For example: week 1 felt far too easy, I did all the pull-up sets with reps to spare."
                : "How can Josh help?"
            }
          />
        </label>
        <button
          className="academy-button"
          disabled={busy || message.trim().length < 5}
        >
          {busy ? "Sending…" : "Send to Josh"}
        </button>
        {status && <p role="status">{status}</p>}
        {error && (
          <p role="alert" className="academy-error">
            {error}
          </p>
        )}
      </form>
      {requests.length > 0 && (
        <div className="academy-history">
          <h4>YOUR MESSAGES</h4>
          {requests.map((r) => (
            <article key={r.id}>
              <time>{displayDate(r.created_at)}</time>
              <p className="preserve-lines">{r.message}</p>
              <div className="coach-response">
                <h4>{r.reply ? "Josh’s reply" : "Waiting for Josh"}</h4>
                {r.reply && <p className="preserve-lines">{r.reply}</p>}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
