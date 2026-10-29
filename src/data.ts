export type Level = "beginner" | "intermediate" | "advanced";
export const levels: Level[] = ["beginner", "intermediate", "advanced"];
export const programmes = {
  beginner: {
    name: "Beginner",
    coaching:
      "https://jathlete-b-site-6dbc.thinkific.com/courses/copy-of-beginner-12-week-calisthenics-programme-1",
    pdf: "https://jathleteb.sellfy.store/p/beginner-calisthenics-plan/",
    entry: "No entry requirements. Start where you are.",
    pdfEntry: "For those just starting their calisthenics journey.",
    coachingCopy:
      "Build the foundations with a clear plan for your first 12 weeks.",
    pdfCopy:
      "Your starting point for bodyweight training. Download your plan and get to work.",
    lessons: 33,
  },
  intermediate: {
    name: "Intermediate",
    coaching:
      "https://jathlete-b-site-6dbc.thinkific.com/courses/copy-of-intermediate-12-week-calisthenics-programme-1",
    pdf: "https://jathleteb.sellfy.store/p/intermediate-calisthenics-programme/",
    entry: "8 pull-ups, 15 dips and 30 push-ups.",
    pdfEntry: "Guide: 8-10 clean pull-ups and 20-30 clean dips.",
    coachingCopy:
      "Go beyond the basics with progressive strength and endurance work.",
    pdfCopy:
      "Already past the beginner stage? Give your next training block more structure.",
    lessons: 32,
  },
  advanced: {
    name: "Advanced",
    coaching:
      "https://jathlete-b-site-6dbc.thinkific.com/courses/ai-placeholder-1",
    pdf: "https://jathleteb.sellfy.store/p/advanced-calisthenics-programme/",
    entry: "20 pull-ups, 30 dips and 50 push-ups.",
    pdfEntry: "Guide: 15-20 clean pull-ups, a muscle-up and 30+ dips.",
    coachingCopy:
      "Push your strength and endurance with a structured, demanding training block.",
    pdfCopy:
      "For experienced athletes building more strength, muscle and endurance.",
    lessons: 30,
  },
} satisfies Record<
  Level,
  {
    name: string;
    coaching: string;
    pdf: string;
    entry: string;
    pdfEntry: string;
    coachingCopy: string;
    pdfCopy: string;
    lessons: number;
  }
>;

export const socials = [
  { name: "Instagram", url: "https://www.instagram.com/jathleteb/" },
  { name: "TikTok", url: "https://www.tiktok.com/@jathleteb" },
  { name: "YouTube", url: "https://www.youtube.com/@jathleteb" },
];

export const trainingPhotos = [
  {
    src: "/images/training-6.webp",
    alt: "Josh training dips on outdoor parallel bars",
    title: "Bodyweight strength",
  },
  {
    src: "/images/hero.webp",
    alt: "Josh with arms crossed at the outdoor calisthenics bars",
    title: "Built at the bars",
  },
  {
    src: "/images/athlete.webp",
    alt: "Josh holding a handstand on the parallel bars",
    title: "Strength meets control",
  },
  {
    src: "/images/training-2.webp",
    alt: "Josh at the outdoor blue training court",
    title: "Training, on repeat",
  },
  {
    src: "/images/training-parallettes.webp",
    alt: "Josh holding parallettes on the outdoor court",
    title: "Back to the basics",
  },
  {
    src: "/images/training-foundations.webp",
    alt: "Josh standing beside the outdoor calisthenics rig",
    title: "Built from the ground up",
  },
  {
    src: "/images/training-bars.webp",
    alt: "Josh at the blue and green outdoor training bars",
    title: "Show up. Put in the work.",
  },
  {
    src: "/images/training-outdoors.webp",
    alt: "Josh at an outdoor beach training area",
    title: "Take your training outside",
  },
];

export const faqs = [
  {
    question: "Can I start as a complete beginner?",
    answer:
      "Yes. The beginner 12-week coaching programme has no entry requirements. It introduces bodyweight movements, correct form and progressive training. You can also start with the beginner PDF plan.",
  },
  {
    question: "What is included in the coaching programme?",
    answer:
      "A structured plan with progressions over 12 weeks, video demonstrations for every exercise, a nutrition guide and weekly check-ups to track your progress. Each level has its own course curriculum.",
  },
  {
    question: "What is the difference between coaching and a PDF?",
    answer:
      "Josh’s published coaching offer includes the 12-week structure, video demonstrations, nutrition guide and weekly check-ups. The PDF is a standalone training plan. This platform preview uses sample lessons; final content and purchase options will be confirmed before launch.",
  },
  {
    question: "Where do I buy my programme?",
    answer:
      "The programme buttons open the JATHLETEB learning platform. Explore the labelled sample courses in the preview. Direct Stripe checkout and the finished programme content will be connected before launch; no live payments are taken in this preview.",
  },
];
