import { useId, useRef, useState } from "react";
import { LazyMotion, m, useReducedMotion } from "motion/react";
const loadFeatures = () =>
  import("./motion-features").then((module) => module.features);
const levels = ["all", "beginner", "intermediate", "advanced"] as const;
export function ProgrammeFilters({
  value,
  onChange,
  counts,
}: {
  value: string;
  onChange: (value: string) => void;
  counts: Record<string, number>;
}) {
  const id = useId(),
    refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [animate, setAnimate] = useState(false);
  const reduce = useReducedMotion();
  return (
    <LazyMotion features={loadFeatures} strict>
      <div
        className="academy-filters workspace-filters"
        role="group"
        aria-label="Filter programmes"
      >
        {levels.map((level, index) => (
          <button
            type="button"
            key={level}
            ref={(node) => {
              refs.current[index] = node;
            }}
            aria-pressed={value === level}
            tabIndex={value === level ? 0 : -1}
            onClick={(event) => {
              setAnimate(event.detail > 0);
              onChange(level);
            }}
            onKeyDown={(event) => {
              let next = index;
              if (event.key === "ArrowRight")
                next = (index + 1) % levels.length;
              else if (event.key === "ArrowLeft")
                next = (index + levels.length - 1) % levels.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = levels.length - 1;
              else return;
              event.preventDefault();
              setAnimate(false);
              onChange(levels[next]);
              refs.current[next]?.focus();
            }}
          >
            {value === level && (
              <m.span
                className="workspace-filter-marker"
                aria-hidden="true"
                layoutId={animate && !reduce ? id : undefined}
                transition={{ type: "spring", stiffness: 500, damping: 40 }}
              />
            )}
            <span>{level === "all" ? "All programmes" : level}</span>
            <small aria-hidden="true">{counts[level] ?? 0}</small>
          </button>
        ))}
      </div>
    </LazyMotion>
  );
}
