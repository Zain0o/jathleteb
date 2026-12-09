import { useEffect, useRef, useState } from "react";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { api } from "./api";
import type { Checkin, Exercise, Skill, Workout } from "./types";
import { lateBy } from "./late";
import { today, displayDate, weekStart } from "./types";
import { onlineCoaching } from "../data";
/** Asks once more before a record is removed; Escape or Cancel keeps it. */
function DeleteButton({
  label,
  busy,
  onDelete,
}: {
  label: string;
  busy: boolean;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null),
    returnFocus = useRef(false);
  useEffect(() => {
    if (confirming || !returnFocus.current) return;
    returnFocus.current = false;
    trigger.current?.focus({ preventScroll: true });
  }, [confirming]);
  const cancel = () => {
    returnFocus.current = true;
    setConfirming(false);
  };
  if (!confirming)
    return (
      <button
        ref={trigger}
        type="button"
        className="academy-quiet"
        disabled={busy}
        onClick={() => setConfirming(true)}
        aria-label={`Delete ${label}`}
      >
        Delete
      </button>
    );
  return (
    <span
      className="academy-confirm"
      role="group"
      aria-label={`Confirm deleting ${label}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
    >
      <button
        type="button"
        className="academy-quiet academy-danger"
        disabled={busy}
        autoFocus
        onClick={() => {
          setConfirming(false);
          onDelete();
        }}
      >
        Confirm delete
      </button>
      <button type="button" className="academy-quiet" onClick={cancel}>
        Cancel
      </button>
    </span>
  );
}
const amount = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }),
  change = new Intl.NumberFormat("en-GB", {
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  });
/**
 * Groups records of the same skill and unit. Records arrive newest first, so
 * the first entry is the latest result and the last is the earliest shown.
 */
function skillTrends(skills: Skill[]) {
  const groups = new Map<string, Skill[]>();
  for (const skill of skills) {
    const key = `${skill.name.trim().toLowerCase()}\u0000${skill.unit}`;
    groups.set(key, [...(groups.get(key) ?? []), skill]);
  }
  return [...groups].map(([key, records]) => ({
    key,
    records,
    latest: records[0],
    first: records[records.length - 1],
    best: Math.max(...records.map((r) => r.value)),
  }));
}
// Edits after submission belong to the next draft, even if the save is still pending.
// Long histories stay readable on a phone: show the latest sessions first and
// reveal older ones in batches. Display only; the server limit is unchanged.
const HISTORY_INITIAL = 10,
  HISTORY_BATCH = 20;
function useDraftRevision() {
  const draftRevision = useRef(0);
  const markEdited = () => {
    draftRevision.current += 1;
  };
  return { draftRevision, markEdited };
}

export function Workouts({
  workouts,
  onSave,
  onDelete,
  busy,
}: {
  workouts: Workout[];
  onSave: (b: unknown) => Promise<boolean>;
  onDelete: (id: string) => void;
  busy: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { draftRevision, markEdited } = useDraftRevision();
  const [exercises, setExercises] = useState<Exercise[]>([
    { name: "", sets: 3, reps: 8 },
  ]);
  const [visible, setVisible] = useState(HISTORY_INITIAL);
  // The first session revealed by "Show older sessions" takes focus, so
  // keyboard and screen reader users continue reading from the new content
  // (the button moves below it and disappears once everything is shown).
  const history = useRef<HTMLElement>(null),
    revealFrom = useRef<number | null>(null);
  useEffect(() => {
    const index = revealFrom.current;
    if (index === null) return;
    revealFrom.current = null;
    history.current
      ?.querySelectorAll<HTMLElement>("article > .academy-row > h3")
      [index]?.focus();
  }, [visible]);
  const shown = workouts.slice(0, visible),
    older = workouts.length - shown.length;
  const repeatWorkout = (workout: Workout) => {
    const form = formRef.current;
    if (!form) return;
    if (
      draftRevision.current > 0 &&
      !window.confirm("Replace your unsaved workout with this session?")
    )
      return;
    markEdited();
    for (const [name, value] of Object.entries({
      title: workout.title,
      day: today(),
      notes: workout.notes,
    })) {
      const input = form.elements.namedItem(name);
      if (
        input instanceof HTMLInputElement ||
        input instanceof HTMLTextAreaElement
      )
        input.value = value;
    }
    setExercises(workout.exercises.map((exercise) => ({ ...exercise })));
    form.scrollIntoView({ block: "start" });
    (form.elements.namedItem("title") as HTMLInputElement)?.focus({
      preventScroll: true,
    });
  };
  return (
    <>
      <div className="academy-heading">
        <h1>
          DO THE WORK<span>.</span>
        </h1>
        <p>Record your sessions. Build your consistency.</p>
      </div>
      <div className="academy-two-columns">
        <form
          ref={formRef}
          onChange={markEdited}
          className="academy-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            const submittedRevision = draftRevision.current;
            if (
              (await onSave({
                title: f.get("title"),
                day: f.get("day"),
                notes: f.get("notes"),
                exercises,
              })) &&
              draftRevision.current === submittedRevision
            ) {
              draftRevision.current = 0;
              form.reset();
              setExercises([{ name: "", sets: 3, reps: 8 }]);
            }
          }}
        >
          <h2>LOG A WORKOUT</h2>
          <label>
            Session name
            <input
              name="title"
              required
              maxLength={120}
              placeholder="e.g. Upper body session"
            />
          </label>
          <label>
            Date
            <input type="date" name="day" defaultValue={today()} required />
          </label>
          <fieldset>
            <legend>Exercises</legend>
            {exercises.map((exercise, i) => (
              <div className="exercise-inputs" key={i}>
                <label>
                  Exercise {i + 1}
                  <input
                    required
                    maxLength={100}
                    value={exercise.name}
                    onChange={(e) =>
                      setExercises(
                        exercises.map((x, j) =>
                          i === j ? { ...x, name: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Sets
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={exercise.sets}
                    onChange={(e) =>
                      setExercises(
                        exercises.map((x, j) =>
                          i === j ? { ...x, sets: Number(e.target.value) } : x,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Reps
                  <input
                    type="number"
                    min="0"
                    max="1000"
                    required
                    value={exercise.reps}
                    onChange={(e) =>
                      setExercises(
                        exercises.map((x, j) =>
                          i === j ? { ...x, reps: Number(e.target.value) } : x,
                        ),
                      )
                    }
                  />
                </label>
                {exercises.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove exercise ${i + 1}`}
                    onClick={() => {
                      markEdited();
                      setExercises(exercises.filter((_, j) => i !== j));
                    }}
                  >
                    <XIcon size={18} aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </fieldset>
          <button
            type="button"
            className="academy-quiet"
            disabled={exercises.length >= 30}
            onClick={() => {
              markEdited();
              setExercises([...exercises, { name: "", sets: 3, reps: 8 }]);
            }}
          >
            + Add exercise
          </button>
          <label>
            Session notes
            <textarea
              name="notes"
              maxLength={2000}
              placeholder="How did the session feel?"
            />
          </label>
          <button disabled={busy} className="academy-button">
            Save workout
          </button>
        </form>
        <section className="academy-history" ref={history}>
          <h2>YOUR SESSIONS</h2>
          {workouts.length === 200 && (
            <p className="academy-help">Showing your latest 200 workouts.</p>
          )}
          {workouts.length ? (
            shown.map((w) => (
              <article key={w.id}>
                <div className="academy-row">
                  <h3 tabIndex={-1}>{w.title}</h3>
                  <div className="academy-row-actions">
                    <button
                      type="button"
                      className="academy-quiet"
                      disabled={busy}
                      aria-label={`Repeat ${w.title}`}
                      onClick={() => repeatWorkout(w)}
                    >
                      Repeat workout
                    </button>
                    <DeleteButton
                      label={w.title}
                      busy={busy}
                      onDelete={() => onDelete(w.id)}
                    />
                  </div>
                </div>
                <time>{displayDate(w.day)}</time>
                <ul>
                  {w.exercises.map((x, i) => (
                    <li key={i}>
                      <span>{x.name}</span>
                      <strong>
                        {x.sets} × {x.reps}
                      </strong>
                    </li>
                  ))}
                </ul>
                {w.notes && <p className="preserve-lines">{w.notes}</p>}
              </article>
            ))
          ) : (
            <div className="academy-empty">
              <p>No sessions yet. Your first workout is the starting point.</p>
            </div>
          )}
          {older > 0 && (
            <button
              type="button"
              className="academy-secondary academy-history-more"
              onClick={() => {
                revealFrom.current = shown.length;
                setVisible(shown.length + HISTORY_BATCH);
              }}
            >
              Show older sessions ({older} more)
            </button>
          )}
        </section>
      </div>
    </>
  );
}
export function Progress({
  skills,
  workouts,
  completed,
  total,
  onSave,
  onDelete,
  busy,
}: {
  skills: Skill[];
  workouts: Workout[];
  completed: number;
  total: number;
  onSave: (b: unknown) => Promise<boolean>;
  onDelete: (id: string) => void;
  busy: boolean;
}) {
  const { draftRevision, markEdited } = useDraftRevision();
  const trends = skillTrends(skills);
  return (
    <>
      <div className="academy-heading">
        <h1>
          PROGRESS IS PERSONAL<span>.</span>
        </h1>
        <p>Track what you do. See how far you have come.</p>
      </div>
      <div className="progress-summary">
        <div>
          <strong>{workouts.length}</strong>
          <span>workouts in recent history</span>
        </div>
        <div>
          <strong>
            {completed} / {total}
          </strong>
          <span>lessons completed</span>
        </div>
        <div>
          <strong>{skills.length}</strong>
          <span>skill records in recent history</span>
        </div>
      </div>
      <div className="academy-two-columns">
        <form
          onChange={markEdited}
          className="academy-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form);
            const submittedRevision = draftRevision.current;
            if (
              (await onSave({
                name: f.get("name"),
                value: Number(f.get("value")),
                unit: f.get("unit"),
                day: f.get("day"),
              })) &&
              draftRevision.current === submittedRevision
            )
              form.reset();
          }}
        >
          <h2>RECORD A SKILL</h2>
          <label>
            Skill
            <input
              name="name"
              maxLength={80}
              placeholder="e.g. Pull-ups or handstand hold"
              required
            />
          </label>
          <div className="academy-form-row">
            <label>
              Result
              <input
                name="value"
                type="number"
                min="0"
                max="100000"
                step="0.1"
                required
              />
            </label>
            <label>
              Unit
              <select name="unit">
                <option value="reps">Repetitions</option>
                <option value="seconds">Seconds</option>
                <option value="kg">Kilograms</option>
              </select>
            </label>
          </div>
          <label>
            Date
            <input name="day" type="date" defaultValue={today()} required />
          </label>
          <button className="academy-button" disabled={busy}>
            Save skill record
          </button>
          <p className="academy-help">
            Records are self-reported. Compare the same skill, unit and
            technique over time.
          </p>
        </form>
        <section className="academy-history">
          <h2>YOUR SKILL HISTORY</h2>
          {skills.length === 200 && (
            <p className="academy-help">
              Showing your latest 200 skill records. Comparisons cover the
              records shown.
            </p>
          )}
          {trends.length ? (
            trends.map(({ key, records, latest, first, best }) => (
              <article key={key}>
                <div className="academy-row">
                  <h3>{latest.name}</h3>
                  <strong className="skill-value">
                    {amount.format(latest.value)} {latest.unit}
                  </strong>
                </div>
                <time dateTime={latest.day}>
                  Latest: {displayDate(latest.day)}
                </time>
                {records.length > 1 && (
                  <dl className="skill-trend">
                    <div>
                      <dt>Best in these records</dt>
                      <dd>
                        {amount.format(best)} {latest.unit}
                      </dd>
                    </div>
                    <div>
                      <dt>Since {displayDate(first.day)}</dt>
                      <dd>
                        {change.format(latest.value - first.value)}{" "}
                        {latest.unit}
                      </dd>
                    </div>
                  </dl>
                )}
                <details className="skill-records">
                  <summary>
                    {records.length === 1
                      ? "1 record"
                      : `${records.length} records`}
                  </summary>
                  <ul>
                    {records.map((r) => (
                      <li key={r.id}>
                        <time>{displayDate(r.day)}</time>
                        <span>
                          {amount.format(r.value)} {r.unit}
                        </span>
                        <DeleteButton
                          label={`${r.name} record from ${displayDate(r.day)}`}
                          busy={busy}
                          onDelete={() => onDelete(r.id)}
                        />
                      </li>
                    ))}
                  </ul>
                </details>
              </article>
            ))
          ) : (
            <div className="academy-empty">
              <p>Add your starting point. Your records will appear here.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
// Josh's weekly check-in questions (4 December 2026).
const checkinQuestions = [
  [
    "sessions",
    "Sessions completed",
    "Which sessions did you complete this week?",
  ],
  ["improved", "What improved", "More reps, better form, a new skill…"],
  [
    "difficulty",
    "Too hard or too easy",
    "Anything that felt too hard or too easy?",
  ],
  [
    "recovery",
    "Sleep, energy and food",
    "How were your sleep, energy and eating?",
  ],
  ["questions", "Questions for Josh", "Anything you’d like Josh to help with?"],
] as const;
export function Checkins({
  checkins,
  onSend,
  busy,
  demo,
}: {
  checkins: Checkin[];
  onSend: (b: unknown) => Promise<boolean>;
  busy: boolean;
  demo: boolean;
}) {
  const { draftRevision, markEdited } = useDraftRevision();
  // A display hint only: the server rechecks the coaching payment on every
  // submission. An unavailable status check leaves the form usable.
  const [access, setAccess] = useState<"checking" | "open" | "locked">(
    demo ? "open" : "checking",
  );
  useEffect(() => {
    if (demo) return;
    let alive = true;
    void api<{ orders: { status: string }[] }>("/coaching")
      .then((state) => {
        if (alive)
          setAccess(
            state.orders.some((order) => order.status === "paid")
              ? "open"
              : "locked",
          );
      })
      .catch(() => {
        if (alive) setAccess("open");
      });
    return () => {
      alive = false;
    };
  }, [demo]);
  const coachingSummary = (
    <p className="academy-help">
      Josh’s coaching service includes personalised training, nutrition
      guidance, form analysis, weekly check-ins, direct WhatsApp support and
      progressive overload tracking. £{onlineCoaching.fourWeekPrice} for 4 weeks
      or £{onlineCoaching.twelveWeekPrice} for 12 weeks.{" "}
      {onlineCoaching.whatsAppAccess}
    </p>
  );
  return (
    <>
      <div className="academy-heading">
        <h1>
          KEEP THE CONVERSATION GOING<span>.</span>
        </h1>
        <p>Your week. Your wins. Your next step.</p>
      </div>
      <div className="academy-two-columns">
        {access !== "open" ? (
          <section className="academy-form" aria-labelledby="checkin-title">
            <h2 id="checkin-title">WEEKLY CHECK-IN</h2>
            {access === "checking" ? (
              <p role="status">Checking your coaching access…</p>
            ) : (
              <>
                <p>
                  Weekly check-ins are part of Josh’s online coaching. Course
                  purchases and sample programmes do not include personal
                  coaching.
                </p>
                {coachingSummary}
                <a
                  className="academy-button"
                  href="/learn/courses#coaching-plans-title"
                >
                  View coaching plans
                </a>
              </>
            )}
          </section>
        ) : (
          <form
            onChange={markEdited}
            className="academy-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form);
              const submittedRevision = draftRevision.current;
              if (
                (await onSend({
                  week: f.get("week"),
                  // Josh's weekly questions, saved as one labelled update.
                  message: checkinQuestions
                    .map(([name, label]) => [
                      label,
                      String(f.get(name) ?? "").trim(),
                    ])
                    .filter(([, answer]) => answer)
                    .map(([label, answer]) => `${label}\n${answer}`)
                    .join("\n\n"),
                })) &&
                draftRevision.current === submittedRevision
              )
                form.reset();
            }}
          >
            <h2>WEEKLY CHECK-IN</h2>
            <p>
              {demo
                ? "Sample only: these messages are not sent to Josh."
                : "Available with a confirmed, current online coaching payment. Course purchases and sample programmes do not include personal coaching."}
            </p>
            {coachingSummary}
            <label>
              Week starting
              <input
                type="date"
                name="week"
                defaultValue={weekStart()}
                required
              />
            </label>
            {checkinQuestions.map(([name, label, hint], i) => (
              <label key={name}>
                {label}
                <textarea
                  name={name}
                  required={i === 0}
                  minLength={i === 0 ? 10 : undefined}
                  maxLength={900}
                  rows={i === 0 ? 3 : 2}
                  placeholder={hint}
                />
              </label>
            ))}
            <p className="academy-help">
              Share training feedback only. Avoid sending medical details or
              other sensitive personal information. If an exercise hurts, stop
              it and message Josh before training through it.
            </p>
            <button className="academy-button" disabled={busy}>
              {demo ? "Save sample check-in" : "Send check-in"}
            </button>
          </form>
        )}
        <section className="academy-history">
          <h2>YOUR CONVERSATIONS</h2>
          {checkins.length ? (
            checkins.map((c) => (
              <article key={c.id}>
                <time>Week of {displayDate(c.week)}</time>
                <h3>Your update</h3>
                <p className="preserve-lines">{c.message}</p>
                <div className="coach-response">
                  <h3>
                    {c.feedback
                      ? "Josh’s feedback"
                      : demo
                        ? "Sample only"
                        : "Awaiting feedback"}
                  </h3>
                  <p className="preserve-lines">
                    {c.feedback ||
                      (demo
                        ? "Sample check-ins are not sent to Josh, so no feedback will arrive."
                        : c.late_notice_at
                          ? `Josh’s reply is taking longer than expected. Expect it by ${lateBy(c.late_notice_at)}.`
                          : "Your update is ready for the coach to review.")}
                  </p>
                </div>
              </article>
            ))
          ) : (
            <div className="academy-empty">
              <p>Your check-ins and coach feedback will appear here.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
