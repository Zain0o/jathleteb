import { useState } from "react";
import { CoachingPlans } from "./CoachingPlans";
import type { User } from "./types";
import type { Course } from "./types";
import { ProgrammeFilters } from "./ui/ProgrammeFilters";
import { CourseCover } from "./CourseCover";
export function Courses({
  courses,
  onJoin,
  busy,
  user,
  demo,
}: {
  user: User | null;
  demo: boolean;
  courses: Course[];
  onJoin: (course: Course) => Promise<void>;
  busy: boolean;
}) {
  const [level, setLevel] = useState("all");
  const visible = courses.filter(
    (course) => level === "all" || course.level === level,
  );
  const counts = Object.fromEntries(
    ["all", "beginner", "intermediate", "advanced"].map((key) => [
      key,
      key === "all"
        ? courses.length
        : courses.filter((course) => course.level === key).length,
    ]),
  );
  return (
    <>
      <div className="academy-heading">
        <h1>
          FIND YOUR NEXT LEVEL<span>.</span>
        </h1>
        <p>One clear path. Your own pace.</p>
      </div>
      <ProgrammeFilters value={level} onChange={setLevel} counts={counts} />
      <p className="workspace-result-count" role="status">
        {visible.length} {visible.length === 1 ? "programme" : "programmes"}
        {level === "all" ? " to explore" : ` at ${level} level`}
      </p>
      <div className="course-catalogue">
        {!visible.length && (
          <div className="academy-empty">
            <h2>
              {courses.length
                ? "No programmes at this level yet."
                : "PROGRAMMES ARE ON THE WAY."}
            </h2>
            <p>
              {courses.length
                ? "Choose another level to explore Josh’s programmes."
                : "Josh’s published programmes will appear here."}
            </p>
            {courses.length > 0 && (
              <button
                type="button"
                className="academy-secondary"
                onClick={() => setLevel("all")}
              >
                View all programmes
              </button>
            )}
          </div>
        )}
        {visible.map((c) => (
          <article key={c.id}>
            <CourseCover
              course={c}
              sizes="(max-width: 600px) calc(100vw - 36px), (max-width: 1100px) 45vw, 30vw"
            />
            <div>
              <p className="academy-eyebrow">
                {c.level} · {c.lesson_count ?? c.total ?? 0} lessons
              </p>
              <h2>{c.title}</h2>
              <p>{c.description}</p>
              <p className="course-disclosure">
                {c.sample
                  ? "Sample curriculum · free preview"
                  : "Paid programme · secure Stripe Checkout"}
              </p>
              <button
                disabled={busy}
                className="academy-button"
                onClick={() => void onJoin(c)}
              >
                {c.enrolled
                  ? "Open programme"
                  : c.sample
                    ? "Explore sample course"
                    : "Purchase programme"}
              </button>
            </div>
          </article>
        ))}
      </div>
      <CoachingPlans user={user} demo={demo} />
    </>
  );
}
