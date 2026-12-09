// Josh's check-in questions. Plan-builder answer 8 (4 Dec 2026): how it felt,
// form videos and sessions missed — "All Optional but this is recommended".
// His 4 Dec text adds sessions completed, improvements, too hard or easy,
// sleep/energy/food and questions. Every question is optional; a check-in
// needs at least one answer. Pain or injury is left out until the privacy
// notice covers health information (TODO(Josh)).
export const checkinQuestions = [
  ["felt", "How it felt", "How did training feel this week?"],
  ["sessions", "Sessions completed", "Which sessions did you complete?"],
  ["missed", "Sessions missed", "Any sessions you missed, and why?"],
  [
    "videos",
    "Form videos",
    "Recommended: share a link to a form video or say which exercise you filmed.",
  ],
  ["improved", "What improved", "More reps, better form, a new skill…"],
  [
    "difficulty",
    "Too hard or too easy",
    "Anything that felt too hard or too easy?",
  ],
  [
    "recovery",
    "Sleep, energy and food",
    "How were your sleep, energy and eating?",
  ],
  ["questions", "Questions for Josh", "Anything you’d like Josh to help with?"],
] as const;

/** One labelled update from the answered questions; "" when none answered. */
export function composeCheckin(get: (name: string) => unknown): string {
  return checkinQuestions
    .map(([name, label]) => [label, String(get(name) ?? "").trim()] as const)
    .filter(([, answer]) => answer)
    .map(([label, answer]) => `${label}\n${answer}`)
    .join("\n\n");
}
