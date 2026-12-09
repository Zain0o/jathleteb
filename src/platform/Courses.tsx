import { useState } from "react";
import { CoachingPlans } from "./CoachingPlans";
import type { User } from "./types";
import type { Course } from "./types";
import { ProgrammeFilters } from "./ui/ProgrammeFilters";
import { CourseCover } from "./CourseCover";
import { purchaseConsent } from "./consent";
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
  onJoin: (course: Course, consent?: boolean) => Promise<void>;
  busy: boolean;
}) {
  const [level, setLevel] = useState("all");
  // Paid programmes whose purchase terms the customer has ticked.
  const [agreed, setAgreed] = useState<string[]>([]);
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
      {!demo && (
        <p className="academy-notice">
          Not sure where to start?{" "}
          <a href="/learn/training">Share your training details with Josh</a>.
        </p>
      )}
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
        {visible.map((c) => {
          const purchase = !c.sample && !c.enrolled && Boolean(user) && !demo;
          const consented = agreed.includes(c.id);
          return (
            <article key={c.id}>
              <CourseCover
                course={c}
                sizes="(max-width: 600px) calc(100vw - 36px), (max-width: 1100px) 45vw, 30vw"
              />
              <div>
                <p className="academy-eyebrow">
                  {c.programme
                    ? `${c.level} · 12 weeks · ${c.programme.days} days a week · ${c.programme.weighted ? "weighted included" : "bodyweight"}`
                    : `${c.level} · ${c.lesson_count ?? c.total ?? 0} lessons`}
                </p>
                <h2>{c.title}</h2>
                <p>{c.description}</p>
                <p className="course-disclosure">
                  {c.sample
                    ? "Sample curriculum · free preview"
                    : "Paid programme · secure Stripe Checkout · no refunds for a change of mind"}
                </p>
                {purchase && (
                  <label
                    className="academy-checkbox purchase-consent"
                    id={`consent-${c.id}`}
                  >
                    <input
                      type="checkbox"
                      checked={consented}
                      onChange={(e) =>
                        setAgreed((ids) =>
                          e.target.checked
                            ? [...ids, c.id]
                            : ids.filter((id) => id !== c.id),
                        )
                      }
                    />
                    <span>
                      {purchaseConsent.course}{" "}
                      <a href="/terms" target="_blank" rel="noopener">
                        Terms of use
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </span>
                  </label>
                )}
                <button
                  disabled={busy || (purchase && !consented)}
                  className="academy-button"
                  aria-describedby={
                    purchase && !consented ? `consent-${c.id}` : undefined
                  }
                  onClick={() => void onJoin(c, consented)}
                >
                  {c.enrolled
                    ? "Open programme"
                    : c.sample
                      ? "Explore sample course"
                      : "Purchase programme"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <CoachingPlans user={user} demo={demo} />
    </>
  );
}
