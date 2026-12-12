import type { Course } from "./types";

export type CoverKind = "12-week" | "pdf" | "personalised" | "coaching";
type Level = "beginner" | "intermediate" | "advanced";

// Josh's own pictures, sent per product on 10 Dec 2026. Each is a 3:2 crop in
// two sizes: public/images/programme-<name>-{640,1200}.webp.
// `focus` is where Josh sits across the picture (percent from the left), so a
// narrow card keeps him in view when it crops the sides.
const pictures: Record<string, { name: string; alt: string; focus: number }> = {
  "12-week-beginner": {
    name: "12-week-beginner",
    alt: "Josh leaning forward on parallel bars in an outdoor training cage",
    focus: 36,
  },
  "12-week-intermediate": {
    name: "12-week-intermediate",
    alt: "Josh from behind, hanging from a pull-up bar in an outdoor training cage",
    focus: 42,
  },
  "12-week-advanced": {
    name: "12-week-advanced",
    alt: "Josh standing in an outdoor training cage",
    focus: 42,
  },
  "pdf-beginner": {
    name: "pdf-beginner",
    alt: "Josh holding himself up on outdoor parallel bars",
    focus: 50,
  },
  "pdf-intermediate": {
    name: "pdf-intermediate",
    alt: "Josh from behind at the top of a pull-up on an outdoor bar",
    focus: 50,
  },
  "pdf-advanced": {
    name: "pdf-advanced",
    alt: "Josh gripping a bar at an outdoor training park",
    focus: 46,
  },
  personalised: {
    name: "personalised",
    alt: "Josh at an outdoor training court at night",
    focus: 58,
  },
  coaching: {
    name: "online-coaching",
    alt: "Josh in a white vest, looking at the camera",
    focus: 50,
  },
};

export function coverKey(kind: CoverKind, level?: string) {
  if (kind === "personalised" || kind === "coaching") return kind;
  return `${kind}-${level}`;
}

/** One of Josh's product pictures. Pass a level for the 12-week and PDF ones. */
export function ProgrammePicture({
  kind,
  level,
  sizes,
}: {
  kind: CoverKind;
  level?: Level;
  sizes: string;
}) {
  const picture = pictures[coverKey(kind, level)];
  const base = `/images/programme-${picture.name}`;
  return (
    <img
      src={`${base}-1200.webp`}
      srcSet={`${base}-640.webp 640w, ${base}-1200.webp 1200w`}
      sizes={sizes}
      alt={picture.alt}
      style={{ objectPosition: `${picture.focus}% var(--cover-y, 20%)` }}
      width={1200}
      height={800}
      decoding="async"
      loading="lazy"
    />
  );
}

const isLevel = (value: unknown): value is Level =>
  value === "beginner" || value === "intermediate" || value === "advanced";

export function CourseCover({
  course,
  sizes,
}: {
  course: Pick<Course, "title" | "image"> & Partial<Pick<Course, "product">>;
  sizes: string;
}) {
  // The default cover paths stored with every course now show Josh's picture
  // for that product and level. A custom cover path chosen by the coach is
  // shown as it is.
  const level =
    /^\/images\/course-(beginner|intermediate|advanced)-(?:court-)?1280\.webp$/.exec(
      course.image,
    )?.[1];
  if (isLevel(level)) {
    if (course.product === "customised")
      return <ProgrammePicture kind="personalised" sizes={sizes} />;
    return (
      <ProgrammePicture
        kind={course.product === "routine" ? "pdf" : "12-week"}
        level={level}
        sizes={sizes}
      />
    );
  }
  return (
    <img
      src={course.image}
      alt={`${course.title} programme cover`}
      width={1280}
      height={853}
      decoding="async"
      loading="lazy"
    />
  );
}
