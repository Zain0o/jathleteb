import { useEffect, useState } from "react";
import { api } from "./api";
import { displayDate } from "./types";

type Level = "beginner" | "intermediate" | "advanced";
type Retest = {
  key: string;
  source: "programme" | "coaching";
  title: string;
  level: Level | null;
  eligible: boolean;
  eligibleAt: string;
  result: {
    level: Level;
    outcome: "move-up" | "stay" | "review";
    pullups: number;
    dips: number;
    pushups: number;
    muscleups: number;
    handled: boolean;
  } | null;
};
export const levelNames: Record<Level, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};
const fields = [
  ["pullups", "Pull-ups"],
  ["dips", "Dips"],
  ["pushups", "Push-ups"],
  ["muscleups", "Muscle-ups"],
] as const;

// Josh (4 Dec): "after week 12, they rest a few days and retest. If their
// pull-ups, dips, push-ups and muscle-ups now put most of them in the next
// level, they move up." Josh decides what happens next, so this only records
// the result and tells him.
export function LevelRetest() {
  const [retests, setRetests] = useState<Retest[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let alive = true;
    void api<{ retests: Retest[] }>("/retests")
      .then((r) => alive && setRetests(r.retests))
      .catch(() => alive && setRetests([]));
    return () => {
      alive = false;
    };
  }, [refresh]);
  if (!retests.length) return null;
  async function submit(key: string, form: HTMLFormElement) {
    const f = new FormData(form);
    setBusy(key);
    setError("");
    try {
      await api("/retests", "POST", {
        key,
        pullups: Number(f.get("pullups")),
        dips: Number(f.get("dips")),
        pushups: Number(f.get("pushups")),
        muscleups: Number(f.get("muscleups")),
      });
      setRefresh((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section
      className="academy-form level-retest"
      aria-labelledby="retest-title"
    >
      <h2 id="retest-title">RETEST AFTER WEEK 12</h2>
      <p>
        When you have finished week 12, rest for a few days, then retest. If
        your pull-ups, dips, push-ups and muscle-ups now put most of them in the
        next level, you move up and Josh will be in touch about it.
      </p>
      {error && (
        <p role="alert" className="academy-error">
          {error}
        </p>
      )}
      {retests.map((r) => (
        <article key={r.key} className="level-retest-item">
          <h3>{r.title}</h3>
          {r.result?.handled ? (
            <p role="status">
              Josh has your result:{" "}
              <strong>{levelNames[r.result.level]}</strong>. He will be in touch
              about your next step.
            </p>
          ) : (
            <>
              {!r.eligible ? (
                <p className="academy-help">
                  Your retest opens once you have finished week 12 (from{" "}
                  {displayDate(r.eligibleAt)}). Rest for a few days after that
                  before you retest.
                </p>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submit(r.key, e.currentTarget);
                  }}
                >
                  <p>
                    Enter your current best clean set. Use 0 if you cannot do a
                    movement yet.
                  </p>
                  <fieldset disabled={busy !== null}>
                    <legend className="sr-only">Your retest reps</legend>
                    <div className="training-reps">
                      {fields.map(([name, label]) => (
                        <label key={name}>
                          {label}
                          <input
                            name={name}
                            type="number"
                            min="0"
                            max="1000"
                            step="1"
                            required
                            inputMode="numeric"
                            defaultValue={r.result?.[name]}
                          />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <button className="academy-button" disabled={busy !== null}>
                    {busy === r.key
                      ? "Sending…"
                      : r.result
                        ? "Update my retest"
                        : "Send my retest to Josh"}
                  </button>
                </form>
              )}
              {r.result && (
                <p role="status">
                  {r.result.outcome === "move-up" ? (
                    <>
                      Your answers put you in{" "}
                      <strong>{levelNames[r.result.level]}</strong>
                      {r.level ? ` (you are on ${levelNames[r.level]})` : ""}.
                      Josh has been told and will be in touch about your next
                      step.
                    </>
                  ) : r.result.outcome === "stay" ? (
                    <>
                      Your answers still put you in{" "}
                      <strong>{levelNames[r.result.level]}</strong>, so you stay
                      on {r.level ? levelNames[r.level] : "your level"} for now.
                      Josh has been told.
                    </>
                  ) : (
                    <>
                      Your answers put you in{" "}
                      <strong>{levelNames[r.result.level]}</strong>. Josh has
                      been told and will confirm your next step.
                    </>
                  )}
                </p>
              )}
            </>
          )}
        </article>
      ))}
    </section>
  );
}
