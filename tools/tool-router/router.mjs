// Pure Tool Router (lead-kit #116): title, body, labels and changed files in; task types, tools,
// skills, roles and reviewer out. No network calls and no model. Reads .agents/tools-routing.json.
import { globToRegExp, normalizePath } from "../gate/classify.mjs";

export const TOOLS_START = "<!-- tools:start -->";
export const TOOLS_END = "<!-- tools:end -->";

const hasWord = (text, pattern) => pattern.test(text);

const KEYWORD_TYPES = [
  [
    "ci-github-actions",
    /\b(ci|workflow|workflows|actionlint|zizmor|github actions?|runner|pipeline)\b/i,
  ],
  [
    "deps",
    /\b(dependabot|dependency|dependencies|bump|upgrade|package-lock|npm audit)\b/i,
  ],
  [
    "payments-stripe-test",
    /\b(stripe|payment|payments|checkout|billing|price|prices)\b/i,
  ],
  [
    "database-supabase",
    /\b(supabase|database|postgres|postgresql|migration|migrations|schema|rls|sql)\b/i,
  ],
  [
    "security",
    /\b(security|auth|authentication|authorisation|authorization|mfa|totp|token|secret|secrets|privacy|access|xss|csrf|rate limit)\b/i,
  ],
  [
    "testing-qa",
    /\b(test|tests|testing|qa|playwright|e2e|browser|fixture|fixtures)\b/i,
  ],
  [
    "ui-design",
    /\b(ui|ux|design|layout|css|responsive|mobile|desktop|theme|dark mode|light mode|accessibility|a11y)\b/i,
  ],
  [
    "frontend-react-next",
    /\b(frontend|react|next\.?js|vite|component|components|page)\b/i,
  ],
  [
    "backend-node-render",
    /\b(backend|server|api|endpoint|render|fastify|node\.js)\b/i,
  ],
  [
    "docs-research",
    /\b(docs|documentation|readme|guide|research|reference)\b/i,
  ],
  ["review", /\b(review|audit|check the diff|code review)\b/i],
  ["planning", /\b(plan|planning|scope|brief|triage|proposal|issue)\b/i],
];

const FILE_RULES = [
  ["docs-research", ["**/*.md", "**/*.mdx", "docs/**"]],
  [
    "ci-github-actions",
    [
      ".github/workflows/**",
      ".github/actions/**",
      "scripts/ci/**",
      "**/Dockerfile*",
    ],
  ],
  [
    "deps",
    [
      "package.json",
      "package-lock.json",
      "**/package.json",
      "**/package-lock.json",
      "**/yarn.lock",
      "**/pnpm-lock.yaml",
    ],
  ],
  [
    "testing-qa",
    ["**/*.test.*", "**/*.spec.*", "tests/**", "test/**", "e2e/**"],
  ],
  [
    "ui-design",
    [
      "**/*.tsx",
      "**/*.jsx",
      "**/*.css",
      "**/*.scss",
      "index.html",
      "styles/**",
    ],
  ],
  ["frontend-react-next", ["src/**", "components/**", "pages/**"]],
  ["backend-node-render", ["server/**", "lib/**"]],
  ["database-supabase", ["**/migrations/**", "**/*.sql", "server/supabase*"]],
  ["payments-stripe-test", ["server/stripe*", "server/payments*"]],
];

export function stripToolsBlock(body) {
  const text = String(body || "");
  const start = text.indexOf(TOOLS_START);
  const end = text.indexOf(TOOLS_END, start);
  if (start === -1 || end === -1) return text.trim();
  return (text.slice(0, start) + text.slice(end + TOOLS_END.length)).trim();
}

function routeTaskTypes(input, snapshot) {
  const routingTypes = Object.keys(
    (snapshot && snapshot.routing && snapshot.routing.task_types) || {},
  );
  const allowed = new Set(routingTypes);
  const text = [input.title || "", stripToolsBlock(input.body || "")]
    .join("\n")
    .toLowerCase();
  const labels = (input.labels || []).map((label) =>
    String(label).toLowerCase(),
  );
  const files = (input.files || input.changedFiles || [])
    .map(normalizePath)
    .filter(Boolean);
  const picked = new Set();
  for (const [type, re] of KEYWORD_TYPES) {
    if (allowed.has(type) && hasWord(text, re)) picked.add(type);
  }
  if (
    labels.some(
      (label) =>
        label.includes("dependabot") ||
        label === "dependencies" ||
        label === "deps",
    )
  )
    if (allowed.has("deps")) picked.add("deps");
  if (
    labels.some((label) => label.includes("ui") || label.includes("design"))
  ) {
    if (allowed.has("ui-design")) picked.add("ui-design");
    if (allowed.has("frontend-react-next")) picked.add("frontend-react-next");
  }
  if (
    labels.some(
      (label) =>
        label === "ci" || label === "area:ci" || label.startsWith("ci-"),
    )
  )
    if (allowed.has("ci-github-actions")) picked.add("ci-github-actions");
  for (const [type, patterns] of FILE_RULES) {
    if (!allowed.has(type)) continue;
    const regexes = patterns.map(globToRegExp);
    if (files.some((file) => regexes.some((re) => re.test(file))))
      picked.add(type);
  }
  if (files.some((file) => /^src\/.*\.(tsx|jsx|css|scss|html)$/.test(file))) {
    if (allowed.has("ui-design")) picked.add("ui-design");
  }
  if (picked.has("ui-design") && allowed.has("frontend-react-next"))
    picked.add("frontend-react-next");
  if (!picked.size) {
    const fallback = input.kind === "issue" ? "planning" : "review";
    if (allowed.has(fallback)) picked.add(fallback);
  }
  return routingTypes.filter((type) => picked.has(type));
}

export function route(input, snapshot) {
  const routing =
    (snapshot && snapshot.routing && snapshot.routing.task_types) || {};
  const registry =
    (snapshot && snapshot.registry && snapshot.registry.tools) || [];
  const byId = new Map(registry.map((tool) => [tool.id, tool]));
  const taskTypes = routeTaskTypes(input, snapshot);
  const picks = [];
  const seen = new Set();
  const roles = new Set();
  const reviewers = new Set();
  for (const type of taskTypes) {
    const entry = routing[type] || {};
    for (const role of entry.roles || []) roles.add(role);
    for (const reviewer of entry.reviewers || []) reviewers.add(reviewer);
    const ranked = [...(entry.tools || [])].sort(
      (a, b) => Number(a.rank || 999) - Number(b.rank || 999),
    );
    let added = 0;
    for (const tool of ranked) {
      if (added >= 4) break;
      if (seen.has(tool.id)) continue;
      const info = byId.get(tool.id);
      if (info && info.health && info.health !== "healthy") continue;
      seen.add(tool.id);
      added += 1;
      picks.push({
        taskType: type,
        id: tool.id,
        rank: tool.rank,
        kind: String(tool.id).split(":")[0],
        whenToUse: tool.when_to_use || "",
        whenNot: tool.when_not || "",
        evidence: tool.evidence || "none",
      });
    }
  }
  const skills = picks
    .filter((pick) => pick.kind === "skill")
    .map((pick) => pick.id);
  const reviewerList = [...reviewers];
  return {
    taskTypes,
    picks,
    toolIds: picks.map((pick) => pick.id),
    skills,
    roles: [...roles],
    reviewers: reviewerList,
    reviewer: reviewerList[0] || null,
  };
}

export function renderToolsBlock(result) {
  const lines = [TOOLS_START, "## Tools"];
  lines.push(
    "Task types: " +
      (result.taskTypes.length ? result.taskTypes.join(", ") : "review") +
      ".",
  );
  for (const pick of result.picks) {
    lines.push("- " + pick.id + (pick.whenToUse ? ": " + pick.whenToUse : ""));
  }
  if (result.roles.length)
    lines.push("Roles: " + result.roles.join(", ") + ".");
  if (result.reviewer)
    lines.push("Reviewer: " + result.reviewers.join(", ") + ".");
  lines.push(TOOLS_END);
  return lines.join("\n");
}

export function upsertToolsBlock(body, result) {
  const block = typeof result === "string" ? result : renderToolsBlock(result);
  const text = String(body || "");
  const start = text.indexOf(TOOLS_START);
  const end = start === -1 ? -1 : text.indexOf(TOOLS_END, start);
  if (start !== -1 && end !== -1) {
    return (
      text.slice(0, start) +
      block +
      text.slice(end + TOOLS_END.length)
    ).trimEnd();
  }
  const trimmed = text.trimEnd();
  return (trimmed ? trimmed + "\n\n" : "") + block;
}

export function parseToolsBlock(body) {
  const text = String(body || "");
  const start = text.indexOf(TOOLS_START);
  const end = text.indexOf(TOOLS_END, start);
  if (start === -1 || end === -1)
    return { present: false, ids: [], taskTypes: [] };
  const block = text.slice(start, end);
  const ids = [...block.matchAll(/^- ([A-Za-z0-9_.:/-]+):/gm)].map((m) => m[1]);
  const typesLine = /^Task types:\s*(.+)$/m.exec(block);
  const taskTypes = typesLine
    ? typesLine[1]
        .replace(/\.$/, "")
        .split(",")
        .map((type) => type.trim())
        .filter(Boolean)
    : [];
  return { present: true, ids, taskTypes };
}

export function auditToolUse(pr, snapshot) {
  const expected = route({ ...pr, kind: "pr" }, snapshot);
  const actual = parseToolsBlock(pr.body || "");
  const missing = expected.toolIds.filter((id) => !actual.ids.includes(id));
  return {
    expected: expected.toolIds,
    present: actual.ids,
    missing,
    missClass: missing.length ? expected.taskTypes.join("+") || "review" : null,
  };
}
