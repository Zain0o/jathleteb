import { useEffect, useState } from "react";
import { api } from "./api";
import type { Course, Programme } from "./types";
import { ProgrammeView, programmeSelection } from "./ProgrammeView";
import { Recommendation } from "./Recommendation";
import { BrandLoader } from "../components/BrandLoader";

const levels = ["beginner", "intermediate", "advanced"] as const;
const keyPattern =
  /^(beginner|intermediate|advanced)-[35]-day-(bodyweight|weighted)$/;

// Josh's free trial: the real 12-week layout, locked on the server except for
// pull-ups, dips and squats in week 1, and a check-in area that sends nothing.
export function Trial({
  prefix,
  query,
  onNavigate,
}: {
  prefix: string;
  query: string;
  onNavigate: (search: string) => void;
}) {
  const params = new URLSearchParams(query);
  const requested = params.get("programme") ?? "";
  const key = keyPattern.test(requested)
    ? requested
    : "beginner-3-day-bodyweight";
  const [level, days, , weight] = key.split("-");
  const [programme, setProgramme] = useState<Programme | null>(null),
    [error, setError] = useState(""),
    [draft, setDraft] = useState("");
  useEffect(() => {
    let alive = true;
    setProgramme(null);
    setError("");
    void api<{ programme: Programme }>(`/programmes/${key}/trial`)
      .then((r) => alive && setProgramme(r.programme))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [key]);
  const choose = (next: { level?: string; days?: string; weight?: string }) => {
    const l = next.level ?? level,
      d = next.days ?? days,
      w = l === "beginner" ? "bodyweight" : (next.weight ?? weight);
    onNavigate(`?programme=${l}-${d}-day-${w}`);
  };
  const course: Course = {
    id: key,
    title: `Free trial: ${level[0].toUpperCase()}${level.slice(1)} 12-week programme`,
    level,
    image: "",
    sample: false,
  };
  return (
    <>
      <div className="trial-picker academy-form">
        <label>
          Level
          <select
            value={level}
            onChange={(e) => choose({ level: e.target.value })}
          >
            {levels.map((l) => (
              <option key={l} value={l}>
                {l[0].toUpperCase() + l.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Days a week
          <select
            value={days}
            onChange={(e) => choose({ days: e.target.value })}
          >
            <option value="3">3 days</option>
            <option value="5">5 days</option>
          </select>
        </label>
        <label>
          Version
          <select
            value={weight}
            disabled={level === "beginner"}
            onChange={(e) => choose({ weight: e.target.value })}
          >
            <option value="bodyweight">Bodyweight</option>
            <option value="weighted">Weighted included</option>
          </select>
        </label>
      </div>
      {error ? (
        <p role="alert" className="academy-error">
          {error}
        </p>
      ) : !programme ? (
        <BrandLoader label="Loading the free trial…" />
      ) : (
        <ProgrammeView
          course={course}
          programme={programme}
          lessons={[]}
          prefix={prefix}
          selection={programmeSelection(programme, params)}
          onSelect={({ week, day, exercise }) => {
            const next = new URLSearchParams({
              programme: key,
              week: String(week),
            });
            if (day) next.set("day", day);
            if (exercise) next.set("exercise", exercise);
            onNavigate(`?${next}`);
          }}
          extra={
            <section
              className="programme-example"
              aria-labelledby="trial-checkin"
            >
              <h3 id="trial-checkin">CHECK-INS AND QUESTIONS</h3>
              <p className="academy-help">
                An example of the account area. In the trial nothing is sent.
              </p>
              <blockquote>
                Week 1 done. Pull-ups felt good, but the last dip sets were
                hard.
              </blockquote>
              <blockquote className="from-josh">
                Good start. Use a band to finish the last dip sets this week and
                keep your form clean.
              </blockquote>
              <label>
                Try it
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={500}
                  placeholder="Write a question for Josh…"
                />
              </label>
              <button type="button" className="academy-secondary" disabled>
                Sending is available with the programme
              </button>
            </section>
          }
        />
      )}
      <Recommendation />
      <div className="academy-actions">
        <a className="academy-button" href={`${prefix}/courses`}>
          See the 12-week programmes
        </a>
      </div>
    </>
  );
}
