import type { Course, Lesson } from "./types";
export const sampleCourses: Course[] = [
  {
    id: "beginner",
    title: "Beginner foundations",
    level: "beginner",
    description:
      "Build familiarity with the basics. This is an illustrative curriculum awaiting Josh’s programme content.",
    image: "/images/course-beginner-court-1280.webp",
    sample: true,
    coaching: true,
    lesson_count: 4,
  },
  {
    id: "intermediate",
    title: "Build your strength",
    level: "intermediate",
    description:
      "Explore the structure of a progressive strength programme. Sample curriculum only.",
    image: "/images/course-intermediate-court-1280.webp",
    sample: true,
    coaching: true,
    lesson_count: 4,
  },
  {
    id: "advanced",
    title: "Own your bodyweight",
    level: "advanced",
    description:
      "A preview of how advanced skill lessons will be organised. Sample curriculum only.",
    image: "/images/course-advanced-court-1280.webp",
    sample: true,
    coaching: true,
    lesson_count: 4,
  },
];
export const sampleLessons = (courseId: string): Lesson[] => {
  const topics =
    courseId === "beginner"
      ? [
          "Warm-up & preparation",
          "The push-up",
          "Bodyweight row",
          "Your first training week",
        ]
      : courseId === "intermediate"
        ? [
            "Review your foundations",
            "Pulling strength",
            "Dips & control",
            "Plan your training week",
          ]
        : [
            "Assess your starting point",
            "Strength & skill practice",
            "Controlled holds",
            "Review your progression",
          ];
  return topics.map((title, i) => ({
    id: `${courseId}-${i + 1}`,
    course_id: courseId,
    title,
    position: i,
    body: "This is a sample lesson for the platform preview, not Josh’s finished training programme.\n\nUse this space to explore lesson notes, resources and completion tracking. Josh will add the actual coaching instructions, demonstration videos and workout guidance before the programme is sold.",
    video_id: null,
    resource_id: null,
    completed: false,
  }));
};
