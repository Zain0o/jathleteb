// Approved answers for the site assistant. Every fact comes from Josh's
// 4 December 2026 answers, his final programme guides or the published product
// pages. The assistant never composes facts of its own: it picks one of these
// entries or hands the question to Josh.
// TODO(Josh): replace the neutral wording with Josh's voice, common questions
// and approved success stories once he supplies them. No testimonials are used.

export type Topic =
  "refund" | "plan-change" | "wrong-level" | "coaching" | "question";
export type Answer = { reply: string; link?: { label: string; href: string } };
type Handoff = Answer & { topic: Topic; pattern: RegExp };
type Entry = Answer & { id: string; keywords: string[] };
// Asked sincerely whether this is automated: answer honestly. No "AI" branding
// in normal replies, and never a denial.
export const identityPattern =
  /\b(are|r) (you|u) (a |an |the )?(real|human|person|bot|robot|ai|automated|machine|josh|chatgpt|gpt|computer)\b|\bis this (a |an )?(bot|ai|robot|human|real person|automated)\b|\b(am i|are we) (talking|speaking|chatting|messaging) (to|with)\b/;
export const identityReply =
  "I'm JathleteB's automated assistant, not Josh. I can help with the programmes, prices and how to follow your plan. Plans, refunds and coaching decisions are handled by Josh.";

const handoffs: Handoff[] = [
  {
    topic: "plan-change",
    pattern:
      /\b(pain\w*|hurt\w*|ach(?:e|es|ing)|injur\w*|sore|dizz\w*|swoll\w*)\b/,
    reply:
      "Stop the movement that hurts. If you have an injury or health concern, seek medical advice, and please don't train through pain. Send this question below and you'll hear back within 48 hours.",
  },
  {
    topic: "refund",
    pattern: /\b(refund\w*|money back|cancel\w*|charge ?back|reimburs\w*)\b/,
    reply:
      "Send this question below and you'll hear back within 48 hours. Your purchase confirmation lists the terms for your order.",
  },
  {
    topic: "wrong-level",
    pattern:
      /\b(wrong (level|programme|program|package)|placed wrong|move (me )?(up|down)|too easy for me|change (my )?level)\b/,
    reply:
      "Send this question below and you'll hear back within 48 hours. Include which package you bought and why it feels like the wrong fit. If you were placed at the wrong level in the £250 12-week programme, Josh offers a free level swap.",
  },
  {
    topic: "plan-change",
    pattern: /\b(change|switch|adjust|swap|replace|skip|modify|substitut\w*)\b/,
    reply:
      "Send this question below and you'll hear back within 48 hours. Include which session or exercise you’d like reviewed.",
  },
  {
    topic: "coaching",
    pattern:
      /\b(pregnan\w*|medical|surgery|underage|years old|safe for me|ready|can'?t do|cannot do|can not do|unable to do|zero (pull|dip|push)|0 (pull|dip|push)|can i join|book me|reserve|coach me|should i add weight)\b/,
    reply:
      "Send this question below and you'll hear back within 48 hours. Include your starting point so the right option can be found for you.",
    link: { label: "Share your training details", href: "/learn/training" },
  },
];
const entries: Entry[] = [
  {
    id: "packages",
    keywords: [
      "price",
      "prices",
      "cost",
      "how much",
      "packages",
      "options",
      "what do you sell",
      "buy",
      "difference",
    ],
    reply:
      "There are four options. The 12-week programme (£250) is a complete plan matched to your level, with 3- or 5-day and bodyweight or weighted versions. Weekly programme PDFs (£25) are a fixed 7-day routine with no support. A customised 7-day plan (£50) is built by Josh around your answers and delivered as a PDF. Online coaching is £200 for 4 weeks or £500 for 12 weeks, with a personalised plan, weekly check-ins and direct support.",
    link: { label: "See the programmes", href: "/learn/courses" },
  },
  {
    id: "twelve-week",
    keywords: ["12 week", "12-week", "twelve week", "250", "full programme"],
    reply:
      "The 12-week programme is £250. The quiz matches your level. You choose 3 or 5 days a week. Weighted versions are available at Intermediate and Advanced. In your account you choose a week, then a day, then each exercise for its sets, reps and rest. It includes the level programme guide and the nutrition guide, and you can ask questions through your account. It's fixed, so it isn't personalised.",
    link: { label: "Try it free first", href: "/learn/trial" },
  },
  {
    id: "routine-pdf",
    keywords: ["25", "pdf", "weekly programme", "routine", "cheap", "cheapest"],
    reply:
      "The weekly programme PDFs are £25: Josh's 7-day routine for your level to download and follow at your own pace. They don't include coaching support.",
    link: { label: "See the PDFs", href: "/learn/courses" },
  },
  {
    id: "customised",
    keywords: [
      "50",
      "customised",
      "customized",
      "custom plan",
      "personal plan",
      "tailored",
    ],
    reply:
      "The customised 7-day plan is £50. Josh builds a 7-day split around your answers: your reps, days, equipment and goals, and adjusts sets, reps, rest, exercise order and assistance where needed. Josh reviews every plan before it's delivered as a PDF in your account.",
    link: { label: "See the customised plan", href: "/learn/courses" },
  },
  {
    id: "coaching",
    keywords: [
      "online coaching",
      "coaching",
      "coach",
      "one to one",
      "1 to 1",
      "check in",
      "check-ins",
      "whatsapp",
      "200",
      "500",
    ],
    reply:
      "Online coaching is £200 for 4 weeks or £500 for 12 weeks. You get a personalised plan, weekly check-ins, plan updates whenever needed, nutrition guidance and Josh's direct contact after payment. Josh coaches a limited number of people at a time; if it's full there's a short wait, and you can join the waiting list, choose the £50 customised routine or start with the £250 programme.",
    link: {
      label: "See coaching",
      href: "/learn/courses#coaching-plans-title",
    },
  },
  {
    id: "recommendation",
    keywords: [
      "which should i",
      "what should i",
      "recommend",
      "best option",
      "worth it",
      "is coaching worth",
      "should i get",
      "which one",
    ],
    reply:
      "For a clear training schedule, the £250 programme gives you the full 12 weeks, guides and space to ask questions. If you prefer to train independently with a weekly PDF, the £25 routine is a complete option. Choose £50 for a bespoke seven-day split. Online coaching adds weekly check-ins and personal adjustments as you progress.",
    link: { label: "Find your level", href: "/learn/training" },
  },
  {
    id: "levels",
    keywords: [
      "level",
      "levels",
      "beginner",
      "intermediate",
      "advanced",
      "which level",
      "level quiz",
    ],
    reply:
      "Levels go by your max reps. The beginner quiz ranges are 1–9 pull-ups, 1–14 dips and 1–19 push-ups. Intermediate is 10–20 pull-ups, 15–30 dips and 20–50 push-ups. Josh checks unclear results, including zero muscle-ups if that changes your placement. Advanced is 21+ pull-ups, 31+ dips, 51+ push-ups and 6+ muscle-ups. Most answers decide your level, and a tie goes to the lower level. Josh can review your placement.",
    link: { label: "Check your level", href: "/learn/training" },
  },
  {
    id: "days-weighted",
    keywords: [
      "3 day",
      "5 day",
      "three day",
      "five day",
      "days a week",
      "weighted",
      "weights",
      "dip belt",
    ],
    reply:
      "Each 12-week programme comes in a 3-day or 5-day version. Intermediate and Advanced also have weighted versions; Beginner is bodyweight only. The only weighted exercises are dips, pull-ups and squats.",
  },
  {
    id: "equipment",
    keywords: ["equipment", "kit", "bar", "bands", "gym", "home"],
    reply:
      "You need a pull-up bar, dip bars, a low bar for Australian pulls and resistance bands. For weighted sessions you also need a dip belt and plates, or another secure way to add weight.",
  },
  {
    id: "reading",
    keywords: [
      "sets",
      "reps",
      "read",
      "mean",
      "circuit",
      "ladder",
      "emom",
      "total reps",
      "75",
      "80",
      "max",
      "into",
    ],
    reply:
      '"3 sets × 10 reps" means do 10 reps, rest, and repeat until you\'ve done 3 sets. In circuits, do each exercise in order; that\'s one round. In "into" sets, go straight from the first exercise to the second. Ladders go left to right. EMOM means do the reps at the start of each minute and rest for the rest of it. Total reps: split them however you like and time yourself. 75–80% of max means multiply your latest max test by 0.75–0.8 and do that many without stopping.',
  },
  {
    id: "rest",
    keywords: ["rest", "rest time", "between sets", "break"],
    reply:
      "For most straight sets, Josh’s beginner guide suggests 60–120 seconds. The intermediate and advanced guides suggest 60–90 seconds. 75–80% max sets and weighted sets of 5: 3–5 minutes. Legs and abs: 45–60 seconds. Ladders: 30–60 seconds between steps. Circuits: 1–2 minutes after each round. Between exercises: 2–3 minutes. These are guidelines; take more or less as long as your form stays good.",
  },
  {
    id: "warmup",
    keywords: ["warm up", "warmup", "warm-up", "cool down", "stretch"],
    reply:
      "Warm up for at least 10 minutes before every session: light cardio, joint circles, scapula pulls and band pull-aparts, then easy practice sets of the day's main moves. Cool down for about 5 minutes and gently stretch.",
  },
  {
    id: "technique",
    keywords: [
      "pull up form",
      "dip form",
      "squat form",
      "push up form",
      "exercise technique",
      "how to do a pull up",
      "how do i do a pull up",
      "how do i do a dip",
      "how do i do a squat",
    ],
    reply:
      "From Josh’s beginner guide: for a pull-up, use an overhand grip, start with straight arms, bring your chin over the bar and lower with control. For dips, start with straight arms, lower to a comfortable depth and press back up. In a push-up, keep a straight line from head to heels. For a squat, keep your whole foot down and your knees in line with your toes.",
  },
  {
    id: "progress",
    keywords: [
      "progress",
      "too hard",
      "band",
      "assistance",
      "stronger",
      "progression",
      "overload",
    ],
    reply:
      "The numbers are targets to build towards. If you can't hit them with good form, do as many clean reps as you can, then use a resistance band to finish the rest, and move to a lighter band as you get stronger. Aim to be stronger in week 5 than week 1, and in week 11 than week 7.",
  },
  {
    id: "trial",
    keywords: ["trial", "free", "try", "preview", "demo", "sample"],
    reply:
      "You can try a 12-week programme free: the real layout, with pull-ups, dips and squats in week 1 open.",
    link: { label: "Open the free trial", href: "/learn/trial" },
  },
  {
    id: "turnaround",
    keywords: ["plan delivery", "turnaround"],
    reply:
      "Josh reviews every personalised plan himself before sending it. If it's taking longer than expected, you'll see a message in your account telling you to expect it within 48 hours.",
  },
  {
    id: "encouragement",
    keywords: [
      "motivation",
      "give up",
      "struggling",
      "hard week",
      "missed",
      "encouragement",
    ],
    reply:
      "Missing a week happens. Repeat your last week with fewer reps and build back up. Build slowly, change one or two things at a time, and keep your form clean. Consistency beats a perfect week.",
  },
];

const fallback = {
  reply: "Send this question below and you'll hear back within 48 hours.",
};

const normalise = (value: string) =>
  value
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[-–—]/g, " ")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const titles: Record<string, string> = {
  packages: "Compare all four packages",
  "twelve-week": "Inside the 12-week programme",
  "routine-pdf": "The £25 routine PDF",
  customised: "The £50 customised plan",
  coaching: "Online coaching and check-ins",
  recommendation: "Choosing a package",
  levels: "How the level quiz works",
  "days-weighted": "Training days and weighted versions",
  equipment: "Equipment for the programme",
  reading: "How to read sets and reps",
  rest: "Rest between sets",
  warmup: "Warm-ups and cool-downs",
  technique: "Exercise technique",
  progress: "Building up your reps",
  trial: "The free trial",
  turnaround: "When to expect a plan",
  encouragement: "Returning after a missed week",
};
export const startingQuestions = [
  ["recommendation", "Which package suits me?"],
  ["trial", "Can I try it free?"],
  ["reading", "How do I read sets and reps?"],
  ["coaching", "What’s included in online coaching?"],
] as const;
const examples: Record<string, string[]> = {
  packages: [
    "what are the prices",
    "how much are the programmes",
    "what are the packages",
  ],
  recommendation: [
    "which programme should i buy",
    "which package should i choose",
    "what do you recommend",
    "i want to get started",
  ],
  "routine-pdf": [
    "i want a weekly pdf",
    "i want to train on my own",
    "my budget is £25",
  ],
  customised: [
    "i want a personalised pdf",
    "what comes with the £50 plan",
    "what is the customised plan",
  ],
  "twelve-week": [
    "what comes with the 12 week programme",
    "what is in the £250 programme",
  ],
  coaching: [
    "i want weekly check ins",
    "how much is coaching",
    "how much is online coaching",
    "is coaching full",
  ],
  rest: ["how long should i rest between sets"],
  equipment: ["what equipment do i need"],
  turnaround: ["when will i get my plan"],
  levels: ["how is my level decided"],
};
export type Match = {
  guide?: string;
  answer: Answer;
  topic: Topic;
  handoff: boolean;
  related?: { title: string; answer: Answer };
};
export function answerQuestion(question: string): Match {
  const text = normalise(question);
  if (identityPattern.test(text))
    return {
      answer: { reply: identityReply },
      topic: "question",
      handoff: false,
    };
  const rule = handoffs.find((h) => h.pattern.test(text));
  if (rule) return { answer: rule, topic: rule.topic, handoff: true };
  // Only answer recognised questions directly. A keyword in a longer personal
  // question may suggest a guide, but never decides what that person should do.
  const subject = text.replace(
    /^(?:please )?(?:tell me about|what is|what are|how much is|how much are|what comes with|what.s included in|do you offer) (?:the |your )?/,
    "",
  );
  for (const entry of entries) {
    const phrases = [
      titles[entry.id],
      ...entry.keywords,
      ...(examples[entry.id] ?? []),
      ...startingQuestions
        .filter(([id]) => id === entry.id)
        .map(([, label]) => label),
    ];
    if (phrases.some((phrase) => [text, subject].includes(normalise(phrase))))
      return {
        guide: entry.id,
        answer: entry,
        topic: "question",
        handoff: false,
      };
  }
  const words = " " + text + " ";
  const matches = entries.filter((entry) =>
    entry.keywords.some((key) => words.includes(" " + normalise(key) + " ")),
  );
  const related =
    matches.length === 1
      ? { title: titles[matches[0].id], answer: matches[0] }
      : undefined;
  return { answer: fallback, topic: "question", handoff: true, related };
}
