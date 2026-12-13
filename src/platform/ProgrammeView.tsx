import { useEffect, useRef, type ReactNode } from "react";
import { ProtectedVideo } from "./ProtectedVideo";
import type { Course, Lesson, Programme, ProgrammeDay } from "./types";

type Selection = { week: number; day: string; exercise: string | null };
const WEEKS = Array.from({ length: 12 }, (_, i) => i + 1);

// Reads the week/day/exercise from the address, falling back to week 1's first
// training day, so a refreshed or shared link reopens the same place.
export function programmeSelection(
  programme: Programme,
  query: URLSearchParams,
): Selection {
  const requested = Number(query.get("week"));
  const week = WEEKS.includes(requested) ? requested : 1;
  const phase = phaseFor(programme, week);
  const day =
    phase.days.find((d) => d.day === query.get("day"))?.day ??
    phase.days[0].day;
  const exercise = query.get("exercise");
  return {
    week,
    day,
    exercise: exercise && /^\d{1,2}-\d{1,2}$/.test(exercise) ? exercise : null,
  };
}
const phaseFor = (programme: Programme, week: number) =>
  programme.phases.find((p) => week >= p.from && week <= p.to) ??
  programme.phases[0];

export function ProgrammeView({
  course,
  programme,
  lessons,
  selection,
  onSelect,
  prefix,
  extra,
  videos,
}: {
  course: Course;
  programme: Programme;
  lessons: Lesson[];
  selection: Selection;
  onSelect: (next: Selection) => void;
  prefix: string;
  /** Extra panels for the sidebar (trial check-in example, wrong-level help). */
  extra?: ReactNode;
  /** Exercise name -> private media id, for exercises Josh has filmed. */
  videos?: Record<string, string>;
}) {
  const trial = Boolean(programme.trial);
  const phase = phaseFor(programme, selection.week);
  const day: ProgrammeDay =
    phase.days.find((d) => d.day === selection.day) ?? phase.days[0];
  const exercises = day.sections.flatMap((section, s) =>
    section.rows.map((row, r) => ({ id: `${s}-${r}`, row, section })),
  );
  const index = exercises.findIndex((e) => e.id === selection.exercise);
  const current = index >= 0 ? exercises[index] : null;
  const detail = useRef<HTMLDivElement>(null),
    session = useRef<HTMLHeadingElement>(null),
    hadExercise = useRef(false);
  useEffect(() => {
    // Move focus into an opened exercise, and back to the session when it closes.
    if (current) detail.current?.focus();
    else if (hadExercise.current) session.current?.focus();
    hadExercise.current = Boolean(current);
  }, [current?.id]); // Only when a different exercise opens or closes.
  const phaseColumn = programme.phases.indexOf(phase);
  const downloads = lessons.filter((l) => l.resource_id);
  return (
    <>
      <a className="academy-back" href={`${prefix}/courses`}>
        All programmes
      </a>
      {trial && (
        <p className="academy-notice programme-trial-banner">
          Free trial · Most of this programme is locked. Pull-ups, dips and
          squats in week 1 are open so you can see how it works.
        </p>
      )}
      <div className="academy-heading">
        <h1>
          {course.title.split(" · ")[0]}
          <span>.</span>
        </h1>
        <p>
          {programme.days} days a week ·{" "}
          {programme.weighted ? "Weighted included" : "Bodyweight"} ·{" "}
          {programme.subtitle}
        </p>
      </div>
      <div className="programme-controls">
        <div className="programme-week">
          <label htmlFor="programme-week">Week</label>
          <select
            id="programme-week"
            value={selection.week}
            onChange={(e) =>
              onSelect({
                week: Number(e.target.value),
                day: "",
                exercise: null,
              })
            }
          >
            {WEEKS.map((w) => (
              <option key={w} value={w}>
                Week {w}
              </option>
            ))}
          </select>
        </div>
        <div className="programme-phase">
          <strong>{phase.label}</strong>
          {phase.notes.map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
      </div>
      <nav
        className="programme-days"
        aria-label={`Week ${selection.week} sessions`}
      >
        {phase.days.map((d) => (
          <button
            key={d.day}
            type="button"
            aria-current={d.day === day.day ? "page" : undefined}
            onClick={() =>
              onSelect({ week: selection.week, day: d.day, exercise: null })
            }
          >
            <strong>{d.day}</strong>
            <span
              className={
                trial && d.focus === "XXX" ? "programme-locked" : undefined
              }
            >
              {d.focus}
            </span>
          </button>
        ))}
      </nav>
      <div className="course-player">
        <section>
          {current && (
            <div
              className="programme-exercise"
              ref={detail}
              tabIndex={-1}
              aria-labelledby="programme-exercise-title"
            >
              <div className="lesson-media">
                {current.row.locked ? (
                  <div>
                    <h2>Purchase to see</h2>
                    <p>
                      This exercise, its sets, reps and video are part of the
                      12-week programme.
                    </p>
                    <a className="academy-button" href={`${prefix}/courses`}>
                      See the 12-week programmes
                    </a>
                  </div>
                ) : videos?.[current.row.name] ? (
                  <ProtectedVideo
                    key={videos[current.row.name]}
                    mediaId={videos[current.row.name]}
                    title={`${current.row.name} technique`}
                  />
                ) : (
                  /* TODO(Josh): exercises without a video yet (see docs/EXERCISE_VIDEOS.md). */
                  <div>
                    <h2>Technique video coming soon</h2>
                    <p>Josh is recording a video for this exercise.</p>
                  </div>
                )}
              </div>
              <h2
                id="programme-exercise-title"
                className={current.row.locked ? "programme-locked" : undefined}
              >
                {current.row.name}
              </h2>
              <dl>
                <div>
                  <dt>{current.section.columns[0]}</dt>
                  <dd className="preserve-lines">{current.row.prescription}</dd>
                </div>
                {current.row.rest && (
                  <div>
                    <dt>Rest</dt>
                    <dd>{current.row.rest}</dd>
                  </div>
                )}
              </dl>
              {[...day.notes, ...current.section.notes].map((n) => (
                <p key={n} className="academy-help">
                  {n}
                </p>
              ))}
              <div className="academy-actions">
                <button
                  type="button"
                  className="academy-secondary"
                  onClick={() => onSelect({ ...selection, exercise: null })}
                >
                  Back to {day.day}
                </button>
                {exercises[index + 1] && (
                  <button
                    type="button"
                    className="academy-button"
                    onClick={() =>
                      onSelect({
                        ...selection,
                        exercise: exercises[index + 1].id,
                      })
                    }
                  >
                    Next: {exercises[index + 1].row.name}
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="programme-session">
            <h2 ref={session} tabIndex={-1}>
              {day.day} · {day.focus}
            </h2>
            {day.notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
            {day.sections.map((section, s) => (
              <div className="programme-table" key={s}>
                {section.notes.map((n) => (
                  <p key={n} className="programme-round">
                    {n}
                  </p>
                ))}
                <div className="programme-head" aria-hidden="true">
                  <span>Exercise</span>
                  {section.columns.map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </div>
                {s === 0 && section.rows.some((row) => videos?.[row.name]) && (
                  <p className="academy-help">
                    Tap an exercise to watch its video.
                  </p>
                )}
                <ol>
                  {section.rows.map((row, r) => (
                    <li key={r}>
                      <button
                        type="button"
                        className={
                          row.locked ? "programme-locked-row" : undefined
                        }
                        aria-label={
                          row.locked
                            ? `Locked exercise ${exercises.findIndex((e) => e.id === `${s}-${r}`) + 1}, purchase to see`
                            : undefined
                        }
                        aria-current={
                          selection.exercise === `${s}-${r}`
                            ? "true"
                            : undefined
                        }
                        onClick={() =>
                          onSelect({ ...selection, exercise: `${s}-${r}` })
                        }
                      >
                        <strong>{row.name}</strong>
                        {videos?.[row.name] && (
                          <span className="programme-has-video">Video</span>
                        )}
                        <span className="preserve-lines">
                          {row.prescription}
                        </span>
                        {row.rest && <span>{row.rest}</span>}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>
        <aside className="course-outline programme-aside">
          <h2>Your week</h2>
          <table className="programme-overview">
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">{programme.overview.phases[phaseColumn]}</th>
              </tr>
            </thead>
            <tbody>
              {programme.overview.days.map((d) => (
                <tr key={d.day}>
                  <th scope="row">{d.day}</th>
                  <td
                    className={
                      trial && d.cells[phaseColumn] === "XXX"
                        ? "programme-locked"
                        : undefined
                    }
                  >
                    {d.cells[phaseColumn]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {programme.guidance.map((g) => (
            <details key={g.heading}>
              <summary>{g.heading}</summary>
              <ul>
                {g.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </details>
          ))}
          {extra}
          {!trial && (
            <section>
              <h3>GUIDES AND DOWNLOADS</h3>
              {downloads.length ? (
                downloads.map((l) => (
                  <a
                    key={l.id}
                    className="academy-secondary"
                    href={`/api/media/${l.resource_id}`}
                    download
                  >
                    Download {l.title}
                  </a>
                ))
              ) : (
                <p>
                  Josh’s programme guide and nutrition guide will appear here.
                </p>
              )}
              {lessons.some((l) => l.video_id || !l.resource_id) && (
                <a className="academy-secondary" href={`?view=lessons`}>
                  Open lessons
                </a>
              )}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
