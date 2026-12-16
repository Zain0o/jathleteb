// Top-level learning pages rendered by Platform.tsx, Auth.tsx and
// ui/navigation.ts. The server keeps the same list in server/app.mjs; the
// platform test imports this list and guards the two against drift.
export const learningPages = [
  "",
  "account",
  "admin",
  "assistant",
  "checkins",
  "course",
  "courses",
  "forgot",
  "login",
  "progress",
  "register",
  "reset",
  "security",
  "training",
  "trial",
  "verify",
  "workouts",
] as const;

const learningPageSet = new Set<string>(learningPages);

export function isLearningPage(mode: string): boolean {
  return learningPageSet.has(mode);
}

export type LearningShellView =
  "not-found" | "skeleton" | "signed-out" | "content";

// Unknown routes win over the signed-out welcome so a visitor still sees the
// not-found view instead of the sign-in prompt (jathleteb #144).
export function learningShellView(
  mode: string,
  {
    demo,
    ready,
    loggedIn,
  }: { demo: boolean; ready: boolean; loggedIn: boolean },
): LearningShellView {
  if (!isLearningPage(mode)) return "not-found";
  if (!ready && !demo) return "skeleton";
  if (!loggedIn) return "signed-out";
  return "content";
}
