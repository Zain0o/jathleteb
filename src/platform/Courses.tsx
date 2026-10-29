import { useState } from "react";
import type { Course } from "./types";
export function Courses({
  courses,
  onJoin,
  busy,
}: {
  courses: Course[];
  onJoin: (course: Course) => Promise<void>;
  busy: boolean;
}) {
  const [level, setLevel] = useState("all");
  return (
    <>
      <div className="academy-heading">
        <h1>
          FIND YOUR NEXT LEVEL<span>.</span>
        </h1>
        <p>One clear path. Your own pace.</p>
      </div>
      <div className="academy-filters" aria-label="Filter programmes">
        {["all", "beginner", "intermediate", "advanced"].map((l) => (
          <button
            key={l}
            aria-pressed={level === l}
            onClick={() => setLevel(l)}
          >
            {l === "all" ? "All programmes" : l}
          </button>
        ))}
      </div>
      <div className="course-catalogue">
        {courses
          .filter((c) => level === "all" || c.level === level)
          .map((c) => (
            <article key={c.id}>
              <img src={c.image} alt="Josh practising calisthenics outdoors" />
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
                      : "Purchase programme"}{" "}
                  →
                </button>
              </div>
            </article>
          ))}
      </div>
    </>
  );
}
