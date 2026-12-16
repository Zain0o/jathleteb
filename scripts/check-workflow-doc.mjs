#!/usr/bin/env node
// Guards .agents/WORKFLOW.md against drift. Exits 1 with a list of problems.
// Checks: Mermaid block present; "Last updated" matches the newest Changelog entry and is under MAX_AGE_DAYS old;
// every backticked repo path in the "Where it lives" table exists; every *_RULES.md overlay is mentioned; and
// when a diff range is set (WORKFLOW_DIFF_RANGE or --range, e.g. "origin/main...HEAD") a change to a guarded
// workflow, process or role path comes with a change to the doc. --changes-only runs just the diff rule, so
// docs-only PRs pass. Guarded paths default below and can be overridden by .agents/gate.json workflowDoc.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { globToRegExp } from "../tools/gate/classify.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const changesOnly = flag("--changes-only");
const gateFile = opt("--gate", process.env.GATE_FILE || ".agents/gate.json");
const DEFAULT_GUARDED = [
  ".github/workflows/**",
  ".github/actions/**",
  ".agents/roles/**",
  ".agents/MERGE_GATE.md",
  ".agents/RUN_CONTRACT.md",
  ".agents/CHALLENGE_BRIEFS.md",
  ".agents/UI_CRAFT.md",
  ".agents/gate.json",
  ".agents/gate.schema.json",
  ".agents/tools-routing.json",
  ".agents/harness.config.json",
  ".mergify.yml",
];
let gate = {};
if (existsSync(gateFile)) {
  try {
    gate = JSON.parse(readFileSync(gateFile, "utf8"));
  } catch (e) {
    console.error("check-workflow-doc: invalid " + gateFile + ": " + e.message);
    process.exit(2);
  }
}
const FILE =
  process.env.WORKFLOW_FILE ||
  opt("--file", gate.workflowDoc?.doc || ".agents/WORKFLOW.md");
const MAX_AGE_DAYS = Number(process.env.WORKFLOW_MAX_AGE_DAYS || 35);
const guardedGlobs = gate.workflowDoc?.guardedPaths || DEFAULT_GUARDED;
const problems = [];

let doc = "";
if (!changesOnly) {
  if (!existsSync(FILE)) {
    console.error("check-workflow-doc: " + FILE + " is missing");
    process.exit(1);
  }
  doc = readFileSync(FILE, "utf8");

  if (!/```mermaid\n[\s\S]*?\n```/.test(doc))
    problems.push("No mermaid code block found");

  const updated = /^Last updated:\s*(\d{4}-\d{2}-\d{2})\s*$/m.exec(doc);
  if (!updated) problems.push('Missing "Last updated: YYYY-MM-DD" line');
  const changelog = doc.split(/^## Changelog\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  const dates = [...changelog.matchAll(/^- (\d{4}-\d{2}-\d{2}):/gm)]
    .map((m) => m[1])
    .sort();
  if (dates.length === 0)
    problems.push("Changelog has no '- YYYY-MM-DD:' entries");
  if (updated && dates.length && dates[dates.length - 1] !== updated[1]) {
    problems.push(
      "Last updated " +
        updated[1] +
        " does not match newest Changelog entry " +
        dates[dates.length - 1],
    );
  }
  if (updated) {
    const age = (Date.now() - Date.parse(updated[1] + "T00:00:00Z")) / 86400000;
    if (age > MAX_AGE_DAYS)
      problems.push(
        "Last updated is " +
          Math.floor(age) +
          " days old (limit " +
          MAX_AGE_DAYS +
          ")",
      );
  }

  const table =
    doc.split(/^## Where it lives\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  if (!table.trim()) problems.push('No "## Where it lives" table');
  for (const m of table.matchAll(/`([^`\n]+)`/g)) {
    const t = m[1].trim();
    const looksLikePath =
      /[\/]/.test(t) || /\.(md|mjs|js|ts|json|ya?ml|sh|toml)$/.test(t);
    if (
      !looksLikePath ||
      /^[~\/]/.test(t) ||
      /[<>*{}|$ ]/.test(t) ||
      t.startsWith("http")
    )
      continue;
    if (!existsSync(t)) problems.push("Table path does not exist: " + t);
  }

  if (existsSync(".agents/roles")) {
    for (const f of readdirSync(".agents/roles").filter((f) =>
      /_RULES\.md$/.test(f),
    )) {
      if (!doc.includes(f))
        problems.push("Overlay " + f + " is not mentioned in " + FILE);
    }
  }
}

const range = opt("--range", process.env.WORKFLOW_DIFF_RANGE || "").trim();
if (changesOnly && !range) {
  console.error(
    "check-workflow-doc: --changes-only needs WORKFLOW_DIFF_RANGE or --range",
  );
  process.exit(2);
}
if (range) {
  try {
    const changed = execFileSync(
      "git",
      ["diff", "--name-only", ...range.split(/\s+/)],
      { encoding: "utf8" },
    )
      .split(/\r?\n/)
      .filter(Boolean);
    const guarded = guardedGlobs.map(globToRegExp);
    if (
      changed.some((f) => guarded.some((re) => re.test(f))) &&
      !changed.includes(FILE)
    ) {
      problems.push(
        "A workflow, process or role file changed without changing " + FILE,
      );
    }
  } catch (e) {
    console.warn(
      "check-workflow-doc: could not diff " +
        range +
        " (" +
        e.message.split("\n")[0] +
        ")",
    );
  }
}

if (problems.length) {
  console.error("Workflow doc check failed:");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}
console.log("check-workflow-doc: ok");
