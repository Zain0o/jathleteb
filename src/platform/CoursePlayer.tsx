import type { Course, Lesson } from "./types";
import { useEffect, useRef, useState } from "react";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { ProtectedVideo } from "./ProtectedVideo";
import { ResetProgress } from "./ui/ResetProgress";
export function CoursePlayer({
  course,
  lessons,
  selected,
  onSelect,
  onComplete,
  onReset,
  busy,
  prefix,
}: {
  course: Course;
  lessons: Lesson[];
  selected: string;
  onSelect: (id: string) => void;
  onComplete: (lesson: Lesson, completed?: boolean) => Promise<boolean>;
  onReset: () => Promise<boolean>;
  busy: boolean;
  prefix: string;
}) {
  // Without an explicit selection, resume at the first unfinished lesson. The
  // choice is pinned so completing it does not move the learner elsewhere.
  const resume = useRef((lessons.find((l) => !l.completed) ?? lessons[0])?.id);
  const lesson =
    lessons.find((l) => l.id === selected) ??
    lessons.find((l) => l.id === resume.current) ??
    lessons[0];
  const [autoStart, setAutoStart] = useState<string | null>(null),
    [endNotice, setEndNotice] = useState(""),
    [retryCompletion, setRetryCompletion] = useState(false);
  const lessonHeading = useRef<HTMLHeadingElement>(null);
  const activeLesson = useRef<string | null>(null),
    finishing = useRef<string | null>(null),
    selectionVersion = useRef(0);
  useEffect(() => {
    selectionVersion.current++;
    activeLesson.current = lesson?.id ?? null;
    return () => {
      activeLesson.current = null;
    };
  }, [lesson?.id]);
  function showLesson(id: string) {
    onSelect(id);
    // Wait for the selected lesson's title before announcing it.
    requestAnimationFrame(() => {
      lessonHeading.current?.focus({ preventScroll: true });
      lessonHeading.current?.scrollIntoView({ block: "start" });
    });
  }
  function select(id: string) {
    selectionVersion.current++;
    setAutoStart(null);
    setEndNotice("");
    setRetryCompletion(false);
    showLesson(id);
  }
  async function finishLesson() {
    if (!lesson || finishing.current === lesson.id) return;
    const finished = lesson;
    const selection = selectionVersion.current;
    finishing.current = finished.id;
    setRetryCompletion(false);
    setEndNotice("Saving lesson completion…");
    try {
      const saved = finished.completed || (await onComplete(finished, true));
      if (
        activeLesson.current !== finished.id ||
        selection !== selectionVersion.current
      )
        return;
      if (!saved) {
        setEndNotice("Completion could not be saved. Retry before continuing.");
        setRetryCompletion(true);
        return;
      }
      const following =
        lessons[lessons.findIndex((l) => l.id === finished.id) + 1];
      if (following) {
        setAutoStart(following.id);
        setEndNotice(
          following.video_id
            ? "Lesson complete. Next video opened."
            : "Lesson complete. Your next lesson is ready to read.",
        );
        showLesson(following.id);
      } else {
        setAutoStart(null);
        setEndNotice(
          lessons.every((l) => l.id === finished.id || l.completed)
            ? "Programme complete. Every lesson is done."
            : "Lesson complete. You’ve reached the last lesson.",
        );
      }
    } catch {
      if (
        activeLesson.current === finished.id &&
        selection === selectionVersion.current
      ) {
        setEndNotice("Completion could not be saved. Retry before continuing.");
        setRetryCompletion(true);
      }
    } finally {
      if (finishing.current === finished.id) finishing.current = null;
    }
  }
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
      <a className="academy-back" href={`${prefix}/courses`}>
        ← All programmes
      </a>
      <div className="academy-heading">
        <h1 ref={lessonHeading} tabIndex={-1}>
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
              <ProtectedVideo
                key={lesson.id}
                mediaId={lesson.video_id}
                title={lesson.title}
                autoStart={autoStart === lesson.id}
                onEnded={() => void finishLesson()}
              />
            ) : (
              <div>
                <h2>Follow your lesson notes</h2>
                <p>This lesson has no video. Read the notes below to begin.</p>
              </div>
            )}
          </div>
          {lesson.video_id && (
            <p className="lesson-completion-status">
              {lesson.completed ? (
                <>
                  <CheckCircleIcon size={18} weight="fill" aria-hidden="true" />
                  Lesson completed
                </>
              ) : next ? (
                "Progress saves and the next lesson opens automatically when the video ends."
              ) : (
                "Progress saves automatically when the video ends."
              )}
            </p>
          )}
          {endNotice && (
            <p className="academy-help" role="status">
              {endNotice}
            </p>
          )}
          {retryCompletion && (
            <button
              type="button"
              className="academy-secondary"
              disabled={busy}
              onClick={() => void finishLesson()}
            >
              Retry saving completion
            </button>
          )}
          <div className="lesson-notes">
            <h2>LESSON NOTES</h2>
            {lesson.body.split("\n\n").map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          {(!lesson.video_id || next) && (
            <div className="academy-actions">
              {!lesson.video_id && (!lesson.completed || next) && (
                <button
                  type="button"
                  className="academy-button"
                  disabled={busy}
                  aria-busy={busy}
                  onClick={() => void finishLesson()}
                >
                  {busy
                    ? "Saving progress…"
                    : next
                      ? "Continue"
                      : "Finish lesson"}
                </button>
              )}
              {!lesson.video_id && lesson.completed && !next && (
                <p className="lesson-completion-status">
                  <CheckCircleIcon size={18} weight="fill" aria-hidden="true" />
                  Lesson completed
                </p>
              )}
              {lesson.video_id && next && (
                <button
                  type="button"
                  className="academy-secondary"
                  onClick={() => select(next.id)}
                >
                  Skip to next lesson
                </button>
              )}
            </div>
          )}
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
              onClick={() => select(l.id)}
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
          <ResetProgress busy={busy} onReset={onReset} />
        </aside>
      </div>
    </>
  );
}
