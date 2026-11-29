import type { Course } from "./types";
const artwork: Record<string, string> = {
  beginner: "Black parallettes on a blue outdoor training court",
  intermediate: "Wooden gymnastic rings at an outdoor training park",
  advanced: "The grip and steel joint of an outdoor pull-up bar",
};
export function CourseCover({
  course,
  sizes,
}: {
  course: Pick<Course, "title" | "image">;
  sizes: string;
}) {
  const level =
    /^\/images\/course-(beginner|intermediate|advanced)-(?:court-)?1280\.webp$/.exec(
      course.image,
    )?.[1];
  return (
    <img
      src={level ? `/images/course-${level}-court-1280.webp` : course.image}
      alt={level ? artwork[level] : `${course.title} programme cover`}
      width={1280}
      height={853}
      decoding="async"
      loading="lazy"
      srcSet={
        level
          ? `/images/course-${level}-court-640.webp 640w, /images/course-${level}-court-1280.webp 1280w`
          : undefined
      }
      sizes={level ? sizes : undefined}
    />
  );
}
