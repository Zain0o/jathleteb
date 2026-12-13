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
      "The customised 7-day plan is £50. Josh builds a 7-day split around your answers: your reps, days and goals, and adjusts sets, reps, rest, exercise order and assistance where needed. Josh reviews every plan before it's delivered as a PDF in your account.",
    link: {
      label: "See the customised plan",
      href: "/learn/courses#customised-plan",
    },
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
      "Online coaching is £200 for 4 weeks or £500 for 12 weeks. You get a personalised plan, weekly check-ins, plan updated every 4 weeks, nutrition guidance and Josh's direct contact after payment. Josh coaches a limited number of people at a time; if it's full there's a short wait, and you can join the waiting list, choose the £50 customised routine or start with the £250 programme.",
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
      "Levels go by your max reps. Beginner is 0–9 pull-ups, 0–14 dips and 0–19 push-ups. Intermediate is 10–20 pull-ups, 15–30 dips and 20–50 push-ups. Advanced is 21 or more pull-ups, 31 or more dips and 51 or more push-ups. For muscle-ups, 0 is Beginner, 1–5 is Intermediate and 6 or more is Advanced. Most answers decide your level, and a tie goes to the lower level. If you can't do a single rep of one of them, start in Beginner with assisted or negative reps. Josh can review your placement.",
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
    id: "trial",
    keywords: ["trial", "free", "try", "preview", "demo", "sample"],
    reply:
      "You can try a 12-week programme free: the real layout, with pull-ups, dips and squats in week 1 open.",
    link: { label: "Open the free trial", href: "/learn/trial" },
  },
  {
    id: "turnaround",
    keywords: [
      "plan delivery",
      "turnaround",
      "how long until",
      "how long will my plan",
      "when will i get my plan",
      "when will my plan",
    ],
    reply:
      "Josh reviews every personalised plan himself and sends it within 48 hours of your training details. If it's taking longer than expected, your account will tell you, with a new expected time within 48 hours.",
  },
  {
    id: "age",
    keywords: [
      "age",
      "how old",
      "minimum age",
      "under 18",
      "teenager",
      "too young",
    ],
    reply:
      "JathleteB training is for people aged 13 and over. If you're 13–17, a parent or guardian needs to agree before you start.",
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

// Match the whole price question, not a price keyword inside a personal or
// guide question. Subjects are deliberately limited to our published products.
function priceEntry(text: string): Entry | undefined {
  const question = text
    .replace(/^(?:please |can you tell me |could you tell me )/, "")
    .replace(/ please$/, "");
  const match = question.match(
    /^(?:how much (?:is|are) (.+)|(?:how much|what) (?:does|do) (.+) cost|what(?: is|'s| are) the (?:price|prices|cost|costs)(?: (?:of|for) (.+))?)$/,
  );
  if (!match) return undefined;
  const subject = (match[1] ?? match[2] ?? match[3] ?? "it").replace(
    /^(?:the |your |a |an )/,
    "",
  );
  const subjects: [string, RegExp][] = [
    [
      "packages",
      /^(?:it|they|programmes?|programs?|plans?|packages?|options?)$/,
    ],
    [
      "twelve-week",
      /^(?:(?:250 |12 week |twelve week )(?:programmes?|programs?)|250)$/,
    ],
    [
      "routine-pdf",
      /^(?:(?:25 |weekly |weekly programme )?pdfs?|25 (?:weekly )?(?:programmes?|routines?)|weekly programmes?)$/,
    ],
    [
      "customised",
      /^(?:(?:50 |customised |customized |personalised |personalized |custom |tailored )(?:7 day )?plans?|50)$/,
    ],
    [
      "coaching",
      /^(?:(?:(?:online|1 to 1|one to one|4 week|12 week|200|500) )?coaching)$/,
    ],
  ];
  const id = subjects.find(([, pattern]) => pattern.test(subject))?.[0];
  return entries.find((entry) => entry.id === id);
}

const titles: Record<string, string> = {
  packages: "Compare all four packages",
  "twelve-week": "Inside the 12-week programme",
  "routine-pdf": "The £25 routine PDF",
  customised: "The £50 customised plan",
  coaching: "Online coaching and check-ins",
  recommendation: "Choosing a package",
  levels: "How the level quiz works",
  "days-weighted": "Training days and weighted versions",
  trial: "The free trial",
  turnaround: "When to expect a plan",
  age: "Who JathleteB training is for",
};
export const startingQuestions = [
  ["recommendation", "Which package suits me?"],
  ["trial", "Can I try it free?"],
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
  turnaround: ["when will i get my plan"],
  levels: ["how is my level decided"],
};
// Guide topics. The guide text itself is served by the server
// (server/assistant-guide-content.mjs) and only to paid customers, so it is
// never in this bundle. These are just the words people use to ask.
export const guideTopics: { id: string; title: string; keywords: string[] }[] =
  [
    {
      id: "rest",
      title: "Rest between sets",
      keywords: ["rest", "rest time", "between sets", "break"],
    },
    {
      id: "reading",
      title: "How to read sets and reps",
      keywords: [
        "sets",
        "reps",
        "read",
        "circuit",
        "ladder",
        "emom",
        "total reps",
        "into",
        "75",
        "80",
      ],
    },
    {
      id: "equipment",
      title: "Equipment for the programme",
      keywords: ["equipment", "kit", "bar", "bands", "gym"],
    },
    {
      id: "warmup",
      title: "Warm-ups and cool-downs",
      keywords: ["warm up", "warmup", "warm-up", "cool down", "stretch"],
    },
    {
      id: "technique",
      title: "Exercise technique",
      keywords: ["form", "technique", "how to do", "how do i do"],
    },
    {
      id: "progress",
      title: "Building up your reps",
      keywords: ["progress", "band", "assistance", "stronger", "progression"],
    },
    {
      id: "missed-week",
      title: "Returning after a missed week",
      keywords: [
        "missed",
        "missed a week",
        "ill",
        "repeat a week",
        "repeat week",
      ],
    },
  ];
// Shown to everyone while the server answer loads, and to anyone unpaid.
export const guideLockedReply =
  "That's covered in the programme guides that come with the 12-week programme. You can send this question below if you'd like it answered.";

// Josh (5 Dec): someone who can't do a single rep starts in Beginner with
// assisted or negative reps, and is pointed to the £50 plan or coaching.
export const zeroRepPattern =
  /\b(can'?t|cannot|can not|unable to) (do|get|manage) (a |an |one |any |my first |a single )?(pull ?ups?|muscle ?ups?|dips?|push ?ups?)\b|\b(zero|0|no) (pull ?ups?|muscle ?ups?|dips?|push ?ups?)\b|\bnever done a (pull ?up|muscle ?up)\b/;
export const zeroRepReply =
  "You can start in Beginner, using assisted or negative reps to build up. If you'd like a plan built around where you are right now, the £50 personalised plan or online coaching is designed for that.";

export type Match = {
  guide?: string;
  /** A paid guide topic; the reply comes from the server. */
  guideTopic?: string;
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
  // Exclude just the zero-rep phrases from the generic "can't do" rule.
  // Other concerns in the same question still need a handoff.
  const context = text.replace(new RegExp(zeroRepPattern, "g"), " ");
  const rule = handoffs.find((h) => h.pattern.test(context));
  if (rule) return { answer: rule, topic: rule.topic, handoff: true };
  if (context !== text)
    return {
      answer: { reply: zeroRepReply },
      topic: "question",
      handoff: false,
    };
  const price = priceEntry(text);
  if (price)
    return {
      guide: price.id,
      answer: price,
      topic: "question",
      handoff: false,
    };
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
  const guide = guideTopics.find((topic) =>
    topic.keywords.some((key) => words.includes(" " + normalise(key) + " ")),
  );
  if (guide)
    return {
      guideTopic: guide.id,
      answer: { reply: guideLockedReply },
      topic: "question",
      handoff: false,
    };
  return { answer: fallback, topic: "question", handoff: true, related };
}
