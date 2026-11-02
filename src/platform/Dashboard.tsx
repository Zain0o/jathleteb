import { CourseCover } from "./CourseCover";
import type { Dashboard as Data } from "./types";
import { sampleLessons } from "./sample";
import { onlineCoaching } from "../data";
import { BookOpenIcon } from "@phosphor-icons/react/dist/csr/BookOpen";
export function Dashboard({ data, prefix }: { data: Data; prefix: string }) {
  const course = data.courses[0];
  const now = new Date();
  const start = new Date(now);
  start.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  start.setHours(0, 0, 0, 0);
  const count = data.workouts.filter((w) => new Date(w.day) >= start).length;
  return (
    <>
      <div className="academy-heading dashboard-heading">
        <h1>
          MAKE EVERY REP COUNT<span>.</span>
        </h1>
        <p>Your training, all in one place.</p>
      </div>
      <div className="dashboard-lead">
        {course ? (
          <a className="continue-course" href={`${prefix}/course/${course.id}`}>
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
              <strong className="academy-button">
                <BookOpenIcon size={20} aria-hidden="true" />
                Continue learning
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
            {count
              ? "Keep showing up. Every session counts."
              : "Start with one session."}
          </p>
          <a href={`${prefix}/workouts`}>Log a workout</a>
        </section>
      </div>
      <div className="dashboard-lower">
        <section>
          <h2>YOUR NEXT SESSION</h2>
          <div className="lesson-preview">
            {course ? (
              (
                course.outline ??
                (course.sample ? sampleLessons(course.id) : [])
              )
                .slice(0, 3)
                .map((lesson, i) => (
                  <a
                    href={`${prefix}/course/${course.id}?lesson=${lesson.id}`}
                    key={lesson.id}
                  >
                    <span className="row-number">0{i + 1}</span>
                    <strong>{lesson.title}</strong>
                    <span>Open lesson</span>
                  </a>
                ))
            ) : (
              <p>Your lessons will appear here after you join a programme.</p>
            )}
          </div>
        </section>
        <section className="coach-invite">
          <h2>CHECK IN WITH JOSH</h2>
          <p>Reflect on your week. Get feedback on your next step.</p>
          <img src="/images/training-2.webp" alt="Josh at the training bars" />
          <a href={`${prefix}/checkins`} className="academy-button">
            Write a check-in
          </a>
          <a href="/#coaching" className="coach-service-link">
            Online coaching: £{onlineCoaching.monthlyPrice}/month or £
            {onlineCoaching.twelveWeekPrice}/12 weeks
          </a>
        </section>
      </div>
    </>
  );
}
