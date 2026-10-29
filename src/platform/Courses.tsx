import { useState } from "react";
import type { Course } from "./types";
import { onlineCoaching } from "../data";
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
      <section
        className="coaching-service-band"
        aria-labelledby="online-coaching-title"
      >
        <div>
          <h2 id="online-coaching-title">ONLINE COACHING WITH JOSH</h2>
          <p>
            A separate personalised service for beginners through advanced
            athletes. {onlineCoaching.focus}
          </p>
          <ul>
            {onlineCoaching.includes.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="coaching-service-options">
          <p>
            <strong>£{onlineCoaching.monthlyPrice}</strong> per month
          </p>
          <p>
            <strong>£{onlineCoaching.twelveWeekPrice}</strong> for 12 weeks
          </p>
          <a
            className="academy-button"
            href={onlineCoaching.enquiryUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            DM COACHING ↗
            <span className="sr-only"> on Instagram (opens in a new tab)</span>
          </a>
          <p className="academy-help">
            Course purchases do not include this personalised coaching service.
            Sample courses above are free platform previews.
          </p>
        </div>
      </section>
    </>
  );
}
