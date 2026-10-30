import type { Course, Lesson } from "./types";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CircleIcon } from "@phosphor-icons/react/dist/csr/Circle";
export function CoursePlayer({
  course,
  lessons,
  selected,
  onSelect,
  onComplete,
  busy,
  prefix,
}: {
  course: Course;
  lessons: Lesson[];
  selected: string;
  onSelect: (id: string) => void;
  onComplete: (lesson: Lesson) => void;
  busy: boolean;
  prefix: string;
}) {
  const lesson = lessons.find((l) => l.id === selected) ?? lessons[0];
  if (!lesson)
    return (
      <div className="academy-empty">
        <h1>LESSONS ARE ON THE WAY.</h1>
        <p>Josh has not published lessons for this programme yet.</p>
      </div>
    );
  const next = lessons[lessons.findIndex((l) => l.id === lesson.id) + 1];
  return (
    <>
      <a className="academy-back" href={prefix}>
        ← Back to dashboard
      </a>
      <div className="academy-heading">
        <h1>
          {lesson.title}
          <span>.</span>
        </h1>
        <p>
          {course.title}
          {course.sample ? " · Sample programme" : ""}
        </p>
      </div>
      <div className="course-player">
        <section>
          <div className="lesson-media">
            {lesson.video_id ? (
              <video
                key={lesson.video_id}
                controls
                playsInline
                preload="metadata"
                src={`/api/media/${lesson.video_id}`}
                aria-label={lesson.title}
              />
            ) : (
              <div>
                <span aria-hidden="true">↗</span>
                <h2>Your lesson video will appear here</h2>
                <p>Sample curriculum — no video uploaded yet.</p>
              </div>
            )}
          </div>
          <div className="lesson-notes">
            <h2>LESSON NOTES</h2>
            {lesson.body.split("\n\n").map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          <div className="academy-actions">
            <button
              className="academy-button"
              disabled={busy}
              aria-busy={busy}
              data-completed={lesson.completed}
              onClick={() => onComplete(lesson)}
            >
              {lesson.completed ? (
                <CheckCircleIcon size={20} weight="fill" aria-hidden="true" />
              ) : (
                <CircleIcon size={20} aria-hidden="true" />
              )}
              {busy
                ? "Saving progress…"
                : lesson.completed
                  ? "Completed · mark incomplete"
                  : "Mark lesson complete"}
            </button>
            {next && (
              <button
                className="academy-secondary"
                onClick={() => onSelect(next.id)}
              >
                Next lesson →
              </button>
            )}
          </div>
        </section>
        <aside className="course-outline">
          <h2>{course.title}</h2>
          <p>
            {lessons.filter((l) => l.completed).length} of {lessons.length}{" "}
            complete
          </p>
          <progress
            value={lessons.filter((l) => l.completed).length}
            max={lessons.length}
            aria-label="Course completion"
          />
          {lessons.map((l, i) => (
            <button
              key={l.id}
              aria-current={l.id === lesson.id ? "step" : undefined}
              onClick={() => onSelect(l.id)}
            >
              <span>{l.completed ? "✓" : String(i + 1).padStart(2, "0")}</span>
              {l.title}
            </button>
          ))}
          <section>
            <h3>RESOURCES</h3>
            {lesson.resource_id ? (
              <a
                className="academy-secondary"
                href={`/api/media/${lesson.resource_id}`}
                download
              >
                Download lesson PDF ↓
              </a>
            ) : (
              <p>No resources uploaded yet.</p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
