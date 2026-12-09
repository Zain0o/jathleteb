import { z } from "zod";
import { fail } from "./security.mjs";
import { programmeContent } from "./programmes.mjs";
import { createSupportRequest } from "./support.mjs";

// Customer-facing assistant (Josh, 4 Dec 2026). It is deliberately rule-based:
// every reply is approved copy below or text from the customer's own programme,
// so it cannot invent prices, policies, results or promises, and no provider
// call is involved. Things Josh must decide are handed to him without saying
// he is "going to see". Josh asked for no "AI" branding in normal replies; the
// assistant never claims to be Josh or a person and answers honestly if asked.
// TODO(Josh): his voice, common questions and approved success stories are
// still blank, so wording is neutral and short.
export const HANDOFF_HOURS = 48; // TODO(Josh): confirm 48h also applies to questions.
export const CONTACT_EMAIL = "jathleteb@gmail.com";
// Josh's recommendation rule, worded as on the site (src/platform/Recommendation.tsx,
// checked in assistant.test.mjs).
export const recommendation =
  "The 12-week programme is a complete plan. If you want to get started or follow a clear plan, it's all you need. For quicker, more personalised progress, online coaching is the best option: Josh builds and updates your plan around you, with weekly check-ins. It goes further; it doesn't replace the programme.";

const handoffLine = `I've passed this on and you'll hear back within ${HANDOFF_HOURS} hours.`;
// TODO(Josh): exercise guide text (his 3 guides) is not loaded yet, so
// how-to questions are handed on rather than answered from memory.
export const exerciseGuides = Object.freeze({});
const exercises = [
  ["pull-up", /\bpull[- ]?ups?\b|\bchin[- ]?ups?\b/],
  ["dip", /\bdips?\b/],
  ["push-up", /\bpush[- ]?ups?\b|\bpress[- ]?ups?\b/],
  ["squat", /\bsquats?\b/],
  ["muscle-up", /\bmuscle[- ]?ups?\b/],
];

const packages = {
  weekly:
    "Weekly programme PDFs are £25. They come without coaching support. A customised 7-day plan prepared by Josh from your answers is £50 and is delivered as a PDF in your account.",
  programme:
    "The 12-week programmes (Beginner, Intermediate and Advanced, in 3- or 5-day and bodyweight or weighted versions) are £250 each. Each is a complete week-by-week plan in your account, with a PDF to download.",
  coaching:
    "Online coaching is £200 for 4 weeks or £500 for 12 weeks. Josh builds your plan around you, with form feedback and weekly check-ins. Places are limited, and if it is full you can join the waiting list.",
};
const overview = `${packages.weekly} ${packages.programme} ${packages.coaching}`;
const levelHelp =
  "The plan builder places you from your answers. For muscle-ups, 0 starts at Beginner, 1 to 5 is Intermediate and 6 or more is Advanced. If it places you at the wrong level, message Josh at " +
  CONTACT_EMAIL +
  " and he will move you free of charge.";
const programmeBasics = [
  "Your programme is a guide.",
  "The reps are targets: build up towards them over the weeks and adjust them to your level.",
  "Too hard? If you cannot hit the number with good form, do as many clean reps as you can and use a resistance band to finish the rest.",
].join(" ");
const encouragement =
  "Every rep you do counts. Keep your form clean, build up week by week, and stay consistent. Progress comes from showing up.";

// Safety first: the order of these rules matters.
const rules = [
  {
    topic: "identity",
    test: /\b(are|r) (you|u) (a |an |the )?(real|human|person|bot|robot|ai|automated|machine|josh|chatgpt|gpt|computer)\b|\bis this (a |an )?(bot|ai|robot|human|real person|automated)\b|\b(am i|are we) (talking|speaking|chatting|messaging) (to|with)\b/,
    reply:
      "I'm JathleteB's automated assistant, not Josh. I can answer questions about the programmes, prices and how to follow your plan. Josh handles plans, refunds and coaching decisions himself.",
  },
  {
    topic: "injury",
    test: /\b(injur\w*|pain\w*|hurt\w*|surgery|pregnan\w*|doctor|medical|dizzy|faint\w*|sprain\w*|strain\w*|torn|tendon\w*|ache\w*|condition|disabilit\w*)\b/,
    handoff: true,
    reply: `I can't advise on pain, injuries or health conditions, so please don't train through pain. ${handoffLine}`,
  },
  {
    topic: "refund",
    test: /\b(refund\w*|cancel\w*|charge ?back|money back|dispute|unsubscribe|compensat\w*)\b/,
    handoff: true,
    reply: handoffLine,
  },
  {
    topic: "wrong-level",
    test: /\bwrong (level|programme|program)\b|\bmove me (up|down)\b|\b(placed|put) (me )?(at|in|on) the wrong\b/,
    handoff: true,
    reply: handoffLine,
  },
  {
    topic: "plan-change",
    test: /\bwrong (level|programme|program|plan)\b|\bmove me (up|down)\b|\btoo (easy|hard)\b|\b(change|swap|switch|move|adjust|edit|update|redo|different|wrong level|too (easy|hard)|not right)\b.*\b(plan|programme|program|level|routine|workout|exercises?)\b|\b(plan|programme|program|level)\b.*\b(change|swap|switch|wrong|too (easy|hard))\b/,
    handoff: true,
    reply: handoffLine,
  },
  {
    topic: "coaching",
    test: /\b(am i ready|ready for|can you coach|will you coach|accept me|renew\w*|extend|sign me up|waiting list|waitlist|a spot|a place|my coach\w*)\b|\b(suitable|right) for (me|beginner)\b|\bnot ready\b/,
    handoff: true,
    reply: handoffLine,
  },
];
const hasWord = (t, re) => re.test(t);

export function classify(message) {
  const t = message.toLowerCase().replace(/[’']/g, "'");
  for (const rule of rules) if (hasWord(t, rule.test)) return rule;
  const exercise = exercises.find(([, re]) => re.test(t));
  const howTo =
    /\b(how (do|to|should|can)|technique|form|guide|video|tips?|steps?)\b/;
  if (exercise && hasWord(t, howTo))
    return { topic: "exercise", exercise: exercise[0] };
  if (
    /\bhow (do|to|should|can) (i|you).*\b(read|follow|use|start|do)\b.*\b(programme|program|plan|week|pdf)\b|\b(read|follow|understand)\b.*\b(programme|program|plan)\b|\bwhat do (the )?(sets|reps)\b|\bsets? (and|x|×) reps\b|\brest days?\b/.test(
      t,
    )
  )
    return { topic: "reading" };
  if (
    /\b(which|what) (level|programme|program|plan)\b|\bbeginner\b|\bintermediate\b|\badvanced\b|\bmuscle[- ]?ups?\b/.test(
      t,
    )
  )
    return { topic: "level" };
  if (/\bcoaching\b|\bcoach\b|\b£?\s?(200|500)\b/.test(t))
    return { topic: "package", key: "coaching" };
  if (/\b(12[- ]week|twelve[- ]week|£?\s?250)\b/.test(t))
    return { topic: "package", key: "programme" };
  if (
    /\b(£?\s?25|£?\s?50|weekly|pdf|custom\w*|personali[sz]ed|7[- ]day)\b/.test(
      t,
    )
  )
    return { topic: "package", key: "weekly" };
  if (
    /\b(price|prices|cost|costs|how much|package|packages|options|what do you (offer|sell)|what('?s| is) included|programmes?)\b/.test(
      t,
    )
  )
    return { topic: "package", key: "all" };
  if (
    /\b(motivat\w*|encourag\w*|struggl\w*|tired|discourag\w*|give up|nervous|scared|stuck|plateau\w*|keep going)\b/.test(
      t,
    )
  )
    return { topic: "encouragement" };
  return { topic: "unclear", handoff: true, reply: handoffLine };
}

async function ownedGuidance(db, userId) {
  if (!userId) return null;
  const { rows } = await db.query(
    `SELECT c.programme_key FROM enrolments e JOIN courses c ON c.id=e.course_id
     WHERE e.user_id=$1 AND e.active AND e.source='stripe' AND c.published AND c.programme_key IS NOT NULL
     ORDER BY e.created_at DESC LIMIT 1`,
    [userId],
  );
  const content = programmeContent(rows[0]?.programme_key);
  const lines = content?.guidance
    ?.flatMap((g) => [g.heading + ":", ...g.items])
    .join(" ");
  return lines ? lines.slice(0, 1800) : null;
}

// Topics Josh's inbox knows (support.mjs); everything else is a plain question.
const supportTopic = {
  refund: "refund",
  "plan-change": "plan-change",
  "wrong-level": "wrong-level",
  coaching: "coaching",
};
const label = {
  injury: "Injury or pain (asked the site assistant)",
  exercise: "Exercise how-to (asked the site assistant)",
  unclear: "Asked the site assistant",
};

export async function assistantRoutes(app, { db }) {
  const ask = z
    .object({ message: z.string().trim().min(2).max(1000) })
    .strict();
  app.post(
    "/api/assistant",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request) => {
      const { message } = ask.parse(request.body);
      const rule = classify(message);
      const user = request.user;
      if (rule.topic === "exercise") {
        const guide = exerciseGuides[rule.exercise];
        if (guide) return { kind: "answer", topic: "exercise", reply: guide };
        rule.handoff = true;
        rule.reply = `The step-by-step guide for that exercise isn't loaded here yet. ${handoffLine}`;
      }
      if (!rule.handoff) {
        let reply;
        if (rule.topic === "package")
          reply = rule.key === "all" ? overview : packages[rule.key];
        else if (rule.topic === "level") reply = levelHelp;
        else if (rule.topic === "reading")
          reply = (await ownedGuidance(db, user?.id)) ?? programmeBasics;
        else if (rule.topic === "encouragement") reply = encouragement;
        else reply = rule.reply;
        if (rule.topic === "package")
          reply += rule.key === "coaching" ? "" : ` ${recommendation}`;
        return { kind: "answer", topic: rule.topic, reply };
      }
      if (!user)
        return {
          kind: "sign-in",
          topic: rule.topic,
          reply: `Please sign in so I can pass this on, or email Josh at ${CONTACT_EMAIL}.`,
        };
      if (!user.verified)
        return {
          kind: "verify",
          topic: rule.topic,
          reply: `Please verify your email so I can pass this on, or email Josh at ${CONTACT_EMAIL}.`,
        };
      // Same inbox as Account > Message Josh (Coach Studio > Messages).
      const open = await db.query(
        "SELECT count(*)::int AS n FROM support_requests WHERE user_id=$1 AND source='assistant' AND reply IS NULL",
        [user.id],
      );
      if (open.rows[0].n >= 10)
        fail(
          429,
          `You already have several open questions. ${handoffLine.replace("I've passed this on and you'll", "You'll")}`,
        );
      const id = await createSupportRequest(
        db,
        user.id,
        {
          topic: supportTopic[rule.topic] ?? "question",
          message: `${label[rule.topic] ?? "Asked the site assistant"}: ${message}`,
        },
        "assistant",
      );
      return {
        kind: "handoff",
        topic: rule.topic,
        reply: rule.reply,
        handoffId: id,
      };
    },
  );
}
