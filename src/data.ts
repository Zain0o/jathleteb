export type Level = "beginner" | "intermediate" | "advanced";
export const levels: Level[] = ["beginner", "intermediate", "advanced"];
export const coursePrice = 250;
// Paid products are bought on the learning platform. The catalogue is open to
// signed-out visitors; buying asks them to create an account first.
export const checkout = {
  catalogue: (level?: Level) =>
    level ? `/learn/courses?level=${level}#routine-${level}` : "/learn/courses",
  customised: "/learn/courses#customised-plan",
  coaching: "/learn/courses#coaching-plans-title",
};
export const pdfPrice = 25;
export const customisedPlan = {
  price: 50,
  includes: [
    "A 7-day split built around your answers",
    "Sets, reps, rest and assistance adjusted to you",
    "Reviewed by Josh and delivered as a PDF",
  ],
};
export type Reps = {
  pullups: number;
  dips: number;
  pushups: number;
  muscleups: number;
};
// Josh's confirmed level table, the same rule as levelForReps in
// server/training-policy.mjs and the platform quiz: the level most of the four
// answers fall in, the lower level on a tie. Zero pull-ups, dips or push-ups
// starts at Beginner with assisted or negative reps.
export function levelForReps(reps: Reps): Level {
  if (!reps.pullups || !reps.dips || !reps.pushups) return "beginner";
  const counts = [0, 0, 0];
  for (const vote of [
    reps.pullups <= 9 ? 0 : reps.pullups <= 20 ? 1 : 2,
    reps.dips <= 14 ? 0 : reps.dips <= 30 ? 1 : 2,
    reps.pushups <= 19 ? 0 : reps.pushups <= 50 ? 1 : 2,
    reps.muscleups === 0 ? 0 : reps.muscleups <= 5 ? 1 : 2,
  ])
    counts[vote]++;
  return levels[counts.indexOf(Math.max(...counts))];
}
export const onlineCoaching = {
  fourWeekPrice: 200,
  twelveWeekPrice: 500,
  enquiryUrl: "https://www.instagram.com/jathleteb/",
  whatsAppAccess:
    "Josh shares WhatsApp access privately after your online coaching payment is confirmed.",
  focus: "Calisthenics, strength, body transformation and endurance.",
  includes: [
    "Personalised training around your goals, level and lifestyle",
    "Flexible, realistic nutrition guidance",
    "Weekly check-ins to review your progress",
    "Form analysis to improve your technique",
    "Private WhatsApp support for paid coaching clients",
    "Progressive overload tracking for long-term progress",
  ],
};
// Checkout on the learning platform is not connected yet: /api/coaching
// reports checkout "not-connected". While this is false the home page labels
// the PDF plans, the customised plan and online coaching "Coming soon" instead
// of promising secure checkout. Set it to true once test-mode checkout works
// end to end to restore the buying copy.
export const checkoutAvailable: boolean = false;
export function offerCopyFor(available: boolean) {
  const detail = available ? "secure checkout" : "Coming soon";
  return {
    customisedButton: available
      ? "Buy a customised plan"
      : "View the customised plan",
    customisedDetail: `£${customisedPlan.price} · ${detail}`,
    pdfButton: available ? "Buy the PDF" : "View PDF plans",
    pdfDetail: (name: string) => `${name} plans · ${detail}`,
    coachingButton: available
      ? "Choose a coaching plan"
      : "View coaching plans",
    coachingDetail: `£${onlineCoaching.fourWeekPrice} or £${onlineCoaching.twelveWeekPrice} · ${detail}`,
    coachingFaq: available
      ? "Choose your plan and pay through secure checkout on the learning platform."
      : "Coaching checkout is coming soon, so coaching cannot be bought online yet.",
    buyFaq: available
      ? `PDF plans, the £${customisedPlan.price} customised plan and online coaching are bought through secure checkout on the JATHLETEB learning platform.`
      : `PDF plans, the £${customisedPlan.price} customised plan and online coaching are coming soon to the JATHLETEB learning platform and cannot be bought yet.`,
    // The price note links "learning platform", so its copy is split there.
    priceNote: available
      ? {
          before:
            "PDF plans, the customised plan and online coaching are bought on the",
          after: ".",
        }
      : {
          before:
            "PDF plans, the customised plan and online coaching are coming soon to the",
          after: " and cannot be bought yet.",
        },
  };
}
export const offerCopy = offerCopyFor(checkoutAvailable);
export const programmes = {
  beginner: {
    name: "Beginner",
    coaching:
      "https://jathlete-b-site-6dbc.thinkific.com/courses/copy-of-beginner-12-week-calisthenics-programme-1",
    pdf: "https://jathleteb.sellfy.store/p/beginner-calisthenics-plan/",
    entry:
      "0-9 pull-ups, 0-14 dips, 0-19 push-ups and no muscle-ups yet. Can’t do a rep? Start here with assisted or negative reps.",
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
    entry: "10-20 pull-ups, 15-30 dips, 20-50 push-ups and 1-5 muscle-ups.",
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
    entry: "21+ pull-ups, 31+ dips, 51+ push-ups and 6+ muscle-ups.",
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

// `src` (`srcWidth` px wide) feeds the carousel and static cards; `full` is the
// original (`width` x `height`) for the photo dialog and high-density screens.
export const trainingPhotos = [
  {
    src: "/images/training-6-640.webp",
    srcWidth: 640,
    full: "/images/training-6.webp",
    width: 1000,
    height: 1000,
    alt: "Josh training dips on outdoor parallel bars",
    title: "Bodyweight strength",
  },
  {
    src: "/images/hero-medium.avif",
    srcWidth: 800,
    full: "/images/hero.avif",
    width: 1200,
    height: 1800,
    alt: "Josh with arms crossed at the outdoor calisthenics bars",
    title: "Built at the bars",
  },
  {
    src: "/images/athlete-640.webp",
    srcWidth: 640,
    full: "/images/athlete.webp",
    width: 933,
    height: 1400,
    alt: "Josh holding a handstand on the parallel bars",
    title: "Strength meets control",
  },
  {
    src: "/images/training-2-640.webp",
    srcWidth: 640,
    full: "/images/training-2.webp",
    width: 1000,
    height: 1000,
    alt: "Josh at the outdoor blue training court",
    title: "Training, on repeat",
  },
  {
    src: "/images/training-parallettes-640.webp",
    srcWidth: 640,
    full: "/images/training-parallettes.webp",
    width: 1000,
    height: 1000,
    alt: "Josh holding parallettes on the outdoor court",
    title: "Back to the basics",
  },
  {
    src: "/images/training-foundations-640.webp",
    srcWidth: 640,
    full: "/images/training-foundations.webp",
    width: 1000,
    height: 1000,
    alt: "Josh standing beside the outdoor calisthenics rig",
    title: "Built from the ground up",
  },
  {
    src: "/images/training-bars-640.webp",
    srcWidth: 640,
    full: "/images/training-bars.webp",
    width: 1000,
    height: 1000,
    alt: "Josh at the blue and green outdoor training bars",
    title: "Show up. Put in the work.",
  },
  {
    src: "/images/training-outdoors-640.webp",
    srcWidth: 640,
    full: "/images/training-outdoors.webp",
    width: 1000,
    height: 1000,
    alt: "Josh at an outdoor beach training area",
    title: "Take your training outside",
  },
];

export const faqs = [
  {
    question: "Can I start as a complete beginner?",
    answer:
      "Yes. Josh’s personalised online coaching is for beginners through advanced athletes. Your training is built around your goals, current level and lifestyle, whether you want to build strength, learn calisthenics skills or improve endurance.",
  },
  {
    question: "What is included in the coaching programme?",
    answer:
      "A personalised training programme, flexible nutrition guidance, weekly check-ins, form analysis, direct WhatsApp support and progressive overload tracking. The focus can include calisthenics, strength, body transformation and endurance.",
  },
  {
    question: "When do I get WhatsApp access?",
    answer: `${onlineCoaching.whatsAppAccess} It is included with the separate online coaching service, not a standalone course or PDF purchase. Sample workspace access does not include WhatsApp support.`,
  },
  {
    question: "What is the difference between a course, coaching and a PDF?",
    answer: `Beginner, Intermediate and Advanced courses each follow a structured curriculum for that level. Personalised online coaching is a separate service with a plan built around you, ongoing support and feedback from Josh. A PDF is a standalone training plan. The £${customisedPlan.price} customised plan is a 7-day split Josh builds around your answers and delivers as a PDF. The learning platform currently contains labelled sample lessons while the finished course content is prepared.`,
  },
  {
    question: "How much are the courses?",
    answer: `The Beginner, Intermediate and Advanced courses are £${coursePrice} each. Personalised online coaching is a separate service. The current platform preview contains free sample lessons; course checkout is not yet live.`,
  },
  {
    question: "How much is online coaching?",
    answer: `Online coaching is £${onlineCoaching.fourWeekPrice} for 4 weeks or £${onlineCoaching.twelveWeekPrice} for 12 weeks, with a limited number of places. ${offerCopy.coachingFaq} The sample courses in the platform preview are free to explore.`,
  },
  {
    question: "Where do I buy my programme?",
    answer: `${offerCopy.buyFaq} The programme preview buttons open labelled sample courses while the finished course content is prepared.`,
  },
];
