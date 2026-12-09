import { useRef, useState } from "react";
import { api } from "./api";
import "./assistant.css";
type Reply = {
  kind: "answer" | "handoff" | "sign-in" | "verify";
  reply: string;
};
type Line = { from: "you" | "assistant"; text: string };
// Josh's rules: normal replies carry no AI branding, plan changes, refunds and
// coaching decisions go to him, and the assistant never pretends to be him.
const opening: Line = {
  from: "assistant",
  text: "Hi, I'm the JathleteB assistant. Ask me about the programmes and prices, how to follow your plan, or how to pick a level.",
};
export function Assistant() {
  const [open, setOpen] = useState(false),
    [lines, setLines] = useState<Line[]>([opening]),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (message.length < 2 || busy) return;
    setText("");
    setBusy(true);
    setLines((l) => [...l, { from: "you", text: message }]);
    try {
      const r = await api<Reply>("/assistant", "POST", { message });
      setLines((l) => [...l, { from: "assistant", text: r.reply }]);
    } catch (e) {
      setLines((l) => [
        ...l,
        { from: "assistant", text: (e as Error).message },
      ]);
    } finally {
      setBusy(false);
      setTimeout(() => end.current?.scrollIntoView?.({ block: "end" }), 0);
    }
  }
  return (
    <div className="site-assistant">
      {open ? (
        <section className="site-assistant-panel" aria-label="Ask JathleteB">
          <header>
            <strong>Ask JathleteB</strong>
            <button
              type="button"
              className="academy-quiet"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
            >
              Close
            </button>
          </header>
          <div className="site-assistant-log" role="log" aria-live="polite">
            {lines.map((line, i) => (
              <p key={i} className={`site-assistant-${line.from}`}>
                {line.text}
              </p>
            ))}
            <div ref={end} />
          </div>
          <form onSubmit={send}>
            <label className="sr-only" htmlFor="assistant-message">
              Your question
            </label>
            <input
              id="assistant-message"
              value={text}
              maxLength={1000}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ask a question"
              autoComplete="off"
            />
            <button type="submit" disabled={busy || text.trim().length < 2}>
              Send
            </button>
          </form>
        </section>
      ) : (
        <button
          type="button"
          className="site-assistant-open"
          onClick={() => setOpen(true)}
        >
          Ask JathleteB
        </button>
      )}
    </div>
  );
}
