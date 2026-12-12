import { CourseCover } from "./CourseCover";
import type { Dashboard as Data } from "./types";
import { today, weekStart } from "./types";
import { sampleLessons } from "./sample";
import { onlineCoaching } from "../data";
import { BookOpenIcon } from "@phosphor-icons/react/dist/csr/BookOpen";
export function Dashboard({ data, prefix }: { data: Data; prefix: string }) {
  // Feature the first programme that still has lessons to do.
  const course =
    data.courses.find((c) => (c.completed ?? 0) < (c.total ?? 0)) ??
    data.courses[0];
  const outline =
    course?.outline ?? (course?.sample ? sampleLessons(course.id) : []);
  const nextIndex = outline.findIndex((lesson) => !lesson.completed);
  const next = outline[nextIndex];
  const finished = outline.length > 0 && !next;
  // Workout days are YYYY-MM-DD strings, which sort chronologically.
  const start = weekStart(),
    end = today();
  const count = data.workouts.filter(
    (w) => w.day >= start && w.day <= end,
  ).length;
  return (
    <>
      <div className="academy-heading dashboard-heading">
        <h1>
          MAKE EVERY REP COUNT<span>.</span>
        </h1>
      </div>
      <div className="dashboard-lead">
        {course ? (
          <a
            className="continue-course"
            href={`${prefix}/course/${course.id}${next ? `?lesson=${next.id}` : ""}`}
          >
            <CourseCover
              course={course}
              sizes="(max-width: 800px) calc(100vw - 36px), 40vw"
            />
            <div>
              <p>{course.sample ? "Sample course" : "Your programme"}</p>
              <h2>{course.title}</h2>
              <span>
                {course.completed ?? 0} of {course.total ?? 4} lessons complete
              </span>
              <progress
                className="workspace-course-progress"
                value={course.completed ?? 0}
                max={Math.max(course.total ?? 4, 1)}
                aria-label={`${course.title} completion`}
              />
              {next && (
                <div className="next-lesson">
                  <b>Next lesson</b> {next.title}
                </div>
              )}
              <strong className="academy-button">
                <BookOpenIcon size={20} aria-hidden="true" />
                {finished
                  ? "Review programme"
                  : course.completed
                    ? "Continue learning"
                    : "Start learning"}
              </strong>
            </div>
          </a>
        ) : (
          <div className="academy-empty">
            <h2>YOUR FIRST REP STARTS HERE.</h2>
            <p>Choose a programme to start building your learning dashboard.</p>
            <a className="academy-button" href={`${prefix}/courses`}>
              Explore programmes
            </a>
          </div>
        )}
        <section className="weekly-target">
          <h2>WEEKLY TARGET</h2>
          <p>
            <strong>{count} / 3</strong> workouts
          </p>
          <div className="target-track" aria-hidden="true">
            {[1, 2, 3].map((n) => (
              <span key={n} data-done={count >= n} />
            ))}
          </div>
          <p>
            {count >= 3
              ? "Weekly target reached."
              : count === 2
                ? "One workout to go."
                : count === 1
                  ? "Two workouts to go."
                  : "Log your first workout this week."}
          </p>
          <a className="academy-secondary" href={`${prefix}/workouts`}>
            Log a workout
          </a>
        </section>
      </div>
      <div className="dashboard-lower">
        <section>
          <h2>YOUR NEXT SESSION</h2>
          <div className="lesson-preview">
            {!course ? (
              <p>Your lessons will appear here after you join a programme.</p>
            ) : finished ? (
              <p>
                Programme complete. Every lesson is done.{" "}
                <a href={`${prefix}/courses`}>Find your next programme</a>
              </p>
            ) : next ? (
              outline.slice(nextIndex, nextIndex + 3).map((lesson, i) => (
                <a
                  href={`${prefix}/course/${course.id}?lesson=${lesson.id}`}
                  key={lesson.id}
                >
                  <span className="row-number">
                    {String(nextIndex + i + 1).padStart(2, "0")}
                  </span>
                  <strong>{lesson.title}</strong>
                  <span>
                    {i === 0
                      ? "Up next"
                      : lesson.completed
                        ? "Completed"
                        : "Open lesson"}
                  </span>
                </a>
              ))
            ) : (
              <p>Josh has not published lessons for this programme yet.</p>
            )}
          </div>
        </section>
        <section className="coach-invite">
          <h2>CHECK IN WITH JOSH</h2>
          <p>Reflect on your week. Get feedback on your next step.</p>
          <img
            src="/images/training-2.webp"
            alt="Josh at the training bars"
            width="1000"
            height="1000"
            loading="lazy"
            decoding="async"
          />
          <a href={`${prefix}/checkins`} className="academy-button">
            Write a check-in
          </a>
          <a href="/#coaching" className="coach-service-link">
            Online coaching: £{onlineCoaching.fourWeekPrice}/4 weeks or £
            {onlineCoaching.twelveWeekPrice}/12 weeks
          </a>
        </section>
      </div>
    </>
  );
}
