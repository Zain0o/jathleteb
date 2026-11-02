import type { Course } from "./types";
const artwork: Record<string, string> = {
  beginner: "Chalk-dusted low parallettes on dark stone with lime rim lighting",
  intermediate:
    "Wooden gymnastic rings, a weighted belt and iron plate in a dark studio",
  advanced:
    "Tall parallettes on sculptural stone platforms with a lime light streak",
};
export function CourseCover({
  course,
  sizes,
}: {
  course: Course;
  sizes: string;
}) {
  const level =
    /^\/images\/course-(beginner|intermediate|advanced)-1280\.webp$/.exec(
      course.image,
    )?.[1];
  return (
    <img
      src={course.image}
      alt={level ? artwork[level] : `${course.title} programme cover`}
      width={1280}
      height={853}
      decoding="async"
      loading="lazy"
      srcSet={
        level
          ? `/images/course-${level}-640.webp 640w, /images/course-${level}-1280.webp 1280w`
          : undefined
      }
      sizes={level ? sizes : undefined}
    />
  );
}
