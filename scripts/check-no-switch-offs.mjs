#!/usr/bin/env node
// check-no-switch-offs: fail when a branch ADDS a way of switching a check off (Q-NO-SWITCH-OFF, global kit PLAYBOOK §10).
// Idea credit: sgaabdu4/hard-eng HE-NO-SWITCH-OFF (ideas only; this code is our own). Lists every hit in one pass.
// Usage: node scripts/check-no-switch-offs.mjs [--base origin/main] [--json]
// Allow-list: .agents/switch-offs-allowed.txt, one "path-glob  reason" per line (the gate reviews every change to it).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const val = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const base = val(
  "--base",
  process.env.BASE_REF ? "origin/" + process.env.BASE_REF : "origin/main",
);
const asJson = args.includes("--json");

const SKIP = [
  /(^|\/)node_modules\//,
  /(^|\/)(dist|build|out|coverage|\.next|\.turbo|\.vercel)\//,
  /\.lock$/,
  /package-lock\.json$/,
  /pnpm-lock\.yaml$/,
  /\.md$/,
  /\.mdx$/,
  /(^|\/)\.agents\//,
  /check-no-switch-offs(\.test)?\.mjs$/,
  /(^|\/)__fixtures__\//,
];
const isTest = (f) =>
  /(\.|_)(test|spec)\.[cm]?[jt]sx?$|(^|\/)(tests?|__tests__|e2e)\/.+\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.py$/.test(
    f,
  );
const isRunnerConfig = (f) =>
  /(^|\/)(playwright|vitest|jest|cypress)\.config\.[cm]?[jt]s$|(^|\/)vite\.config\.[cm]?[jt]s$/.test(
    f,
  );
const isWorkflow = (f) => /^\.github\/workflows\/.+\.ya?ml$/.test(f);

const RULES = [
  {
    id: "FOCUSED-OR-SKIPPED-TEST",
    re: /\b(?:it|test|describe|context|suite|bench)(?:\.\w+)*\.(?:only|skip|fixme|todo)\s*\(|\b(?:xit|xdescribe|xtest|fit|fdescribe)\s*\(/,
    where: () => true,
  },
  {
    id: "LINT-OR-TYPE-SUPPRESSION",
    re: /eslint-disable|@ts-ignore|@ts-nocheck|@ts-expect-error|biome-ignore|stylelint-disable|prettier-ignore|oxlint-disable|deno-lint-ignore/,
    where: () => true,
  },
  {
    id: "COVERAGE-IGNORE",
    re: /istanbul ignore|c8 ignore|v8 ignore|coverage:ignore|pragma: no cover/,
    where: () => true,
  },
  {
    id: "PYTHON-SUPPRESSION",
    re: /#\s*noqa|#\s*type:\s*ignore|pylint:\s*disable|@pytest\.mark\.(?:skip|skipif|xfail|flaky)|@flaky\b/,
    where: (f) => /\.py$/.test(f),
  },
  {
    id: "SCANNER-IGNORE",
    re: /gitleaks:allow|nosemgrep|#\s*nosec|zizmor:\s*ignore|shellcheck disable|jscpd:ignore/,
    where: () => true,
  },
  {
    id: "TEST-RETRY",
    re: /\bretries\s*[:=]\s*(?:[1-9]|process\.env)|jest\.retryTimes\s*\(|\.retries\s*\(\s*[1-9]|--retries[= ][1-9]/,
    where: (f) =>
      isRunnerConfig(f) ||
      isTest(f) ||
      /(^|\/)package\.json$/.test(f) ||
      isWorkflow(f),
  },
  {
    id: "WEAKENED-TS-CONFIG",
    re: /"(?:strict|noImplicitAny|strictNullChecks|noUncheckedIndexedAccess)"\s*:\s*false|"noCheck"\s*:\s*true/,
    where: (f) => /(^|\/)(tsconfig[^/]*|jsconfig[^/]*)\.json$/.test(f),
  },
  {
    id: "CI-FAILURE-IGNORED",
    re: /continue-on-error:\s*true|\b(?:test|tests|lint|check|typecheck|tsc|playwright|vitest|jest|eslint|biome)\b[^\n|]*\|\|\s*(?:true|exit 0|:)\s*$/,
    where: (f) =>
      isWorkflow(f) || /(^|\/)package\.json$/.test(f) || /\.sh$/.test(f),
  },
];
const ASSERT = /\bexpect\s*\(|\bassert[\w.]*\s*\(|\bshould\.|\.toHave|\.toBe/;

function git(a) {
  return execFileSync("git", a, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}
let range;
try {
  git(["rev-parse", "--verify", base]);
  range = base + "...HEAD";
} catch {
  console.error(
    "check-no-switch-offs: base " +
      base +
      " not found (fetch it, e.g. git fetch origin main).",
  );
  process.exit(2);
}

const allowed = existsSync(".agents/switch-offs-allowed.txt")
  ? readFileSync(".agents/switch-offs-allowed.txt", "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"))
      .map((l) => l.split(/\s+/)[0])
  : [];
const globToRe = (g) =>
  new RegExp(
    "^" +
      g
        .replace(/[.+^$\x7b}()|[\]\\]/g, "\\$&")
        .replace(/\*\*/g, "\u0000")
        .replace(/\*/g, "[^/]*")
        .replace(/\u0000/g, ".*") +
      "$",
  );
const allowRes = allowed.map(globToRe);

const diff = git([
  "diff",
  "--unified=0",
  "--no-color",
  "--no-ext-diff",
  "-M",
  range,
]);
const hits = [];
let file = null,
  line = 0;
const assertDelta = new Map();
for (const raw of diff.split("\n")) {
  if (raw.startsWith("+++ ")) {
    file = raw.slice(4).replace(/^b\//, "");
    if (file === "/dev/null") file = null;
    continue;
  }
  if (raw.startsWith("--- ")) continue;
  const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
  if (h) {
    line = Number(h[1]);
    continue;
  }
  if (
    !file ||
    SKIP.some((r) => r.test(file)) ||
    allowRes.some((r) => r.test(file))
  ) {
    if (raw.startsWith("+")) line++;
    continue;
  }
  if (raw.startsWith("+")) {
    const text = raw.slice(1);
    for (const r of RULES)
      if (r.where(file) && r.re.test(text))
        hits.push({ file, line, rule: r.id, text: text.trim().slice(0, 160) });
    if (isTest(file) && ASSERT.test(text))
      assertDelta.set(file, (assertDelta.get(file) || 0) + 1);
    line++;
  } else if (raw.startsWith("-") && isTest(file) && ASSERT.test(raw.slice(1))) {
    assertDelta.set(file, (assertDelta.get(file) || 0) - 1);
  }
}
const assertLoss = [...assertDelta]
  .filter(([, d]) => d < 0)
  .map(([f, d]) => ({ file: f, net: d }));

if (asJson) {
  console.log(JSON.stringify({ base, hits, assertLoss }, null, 2));
} else {
  for (const x of hits)
    console.log(x.file + ":" + x.line + "  " + x.rule + "  " + x.text);
  for (const a of assertLoss)
    console.log(
      "warning: " +
        a.file +
        " has a net loss of " +
        -a.net +
        " assertion line(s); say in the PR what now proves that behaviour.",
    );
  console.log(
    hits.length
      ? "check-no-switch-offs: " +
          hits.length +
          " switch-off(s) added. Fix the cause instead (Q-NO-SWITCH-OFF). A real exception goes in .agents/switch-offs-allowed.txt with a reason, reviewed at the gate."
      : "check-no-switch-offs: clean (" + range + ")",
  );
}
process.exit(hits.length ? 1 : 0);
