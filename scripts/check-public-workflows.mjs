#!/usr/bin/env node
// Public-repo workflow safety guard (global kit Q-PUBLIC-WORKFLOWS, lead-kit #113).
// Runs only on public repos: reads github.event.repository.private from GITHUB_EVENT_PATH
// (or --event); --public/--private override for local fixtures. Fails on:
//   - pull_request_target
//   - a reusable workflow from a private Zain0o repo (anything outside the public Plated/jathleteb)
//   - any runs-on that is not a literal GitHub-hosted label (no expressions, lists or self-hosted)
//   - workflow_run jobs that check out head_sha or head_branch
// Usage: node scripts/check-public-workflows.mjs [--dir <dir>] [--event <event.json>] [--public|--private] [files...]
// Exit: 0 clean or skipped (private repo), 1 violations, 2 bad usage.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PUBLIC_ZAINO_REPOS = new Set(["plated", "jathleteb"]);
const GITHUB_HOSTED = /^(ubuntu|windows|macos)-[A-Za-z0-9._-]+$/;
const PR_HEAD_REF =
  /github\s*\.\s*event\s*\.\s*workflow_run\s*\.\s*(?:head_sha|head_branch)\b/;

export function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quote) {
      if (c === quote) {
        if (quote === "'" && line[i + 1] === "'") i += 1;
        else quote = null;
      } else if (c === "\\" && quote === '"') i += 1;
    } else if (c === "'" || c === '"') quote = c;
    else if (c === "#" && (i === 0 || /\s/.test(line[i - 1])))
      return line.slice(0, i);
  }
  return line;
}

const unquote = (s) => {
  const t = s.trim();
  return t.length >= 2 &&
    ((t.startsWith('"') && t.endsWith('"')) ||
      (t.startsWith("'") && t.endsWith("'")))
    ? t.slice(1, -1).trim()
    : t;
};
const indentOf = (line) => /^\s*/.exec(line)[0].length;

export function triggersOf(clean) {
  const triggers = new Set();
  for (let i = 0; i < clean.length; i += 1) {
    const m = /^["']?on["']?\s*:\s*(.*)$/.exec(clean[i]);
    if (!m) continue;
    const rest = m[1].trim();
    if (rest) {
      if (rest.startsWith("[")) {
        for (const part of rest.replace(/^\[|\]\s*$/g, "").split(",")) {
          const key = /^["']?([A-Za-z0-9_.-]+)/.exec(part.trim());
          if (key) triggers.add(key[1]);
        }
      } else if (rest.startsWith("{")) {
        for (const k of rest.matchAll(/([A-Za-z0-9_.-]+)\s*:/g))
          triggers.add(k[1]);
      } else {
        const key = /^["']?([A-Za-z0-9_.-]+)/.exec(rest);
        if (key) triggers.add(key[1]);
      }
      continue;
    }
    let j = i + 1;
    for (; j < clean.length; j += 1) {
      if (!clean[j].trim()) continue;
      if (indentOf(clean[j]) === 0) break;
      const t = clean[j].trim();
      const key = t.startsWith("- ")
        ? /^["']?([A-Za-z0-9_.-]+)/.exec(t.slice(2).trim())
        : /^["']?([A-Za-z0-9_.-]+)["']?\s*:/.exec(t);
      if (key) triggers.add(key[1]);
    }
    i = j - 1;
  }
  return triggers;
}

export function isLiteralGithubHosted(value) {
  return GITHUB_HOSTED.test(unquote(value));
}

export function checkWorkflow(file, text) {
  const original = text.split(/\r?\n/);
  const clean = original.map(stripComment);
  const triggers = triggersOf(clean);
  const violations = [];
  const add = (line, rule, message) =>
    violations.push({ file, line, rule, message });

  if (triggers.has("pull_request_target")) {
    const line = clean.findIndex((l) => /\bpull_request_target\b/.test(l)) + 1;
    add(
      line,
      "PULL-REQUEST-TARGET",
      "pull_request_target gives PR code the base repo's secrets and write token; use pull_request",
    );
  }

  for (let i = 0; i < clean.length; i += 1) {
    const m = /^\s*(?:-\s+)?uses\s*:\s*(.+)$/.exec(clean[i]);
    if (!m) continue;
    const value = unquote(m[1]);
    const repo = /^zain0o\/([^/@\s]+)\//i.exec(value);
    if (repo && !PUBLIC_ZAINO_REPOS.has(repo[1].toLowerCase())) {
      add(
        i + 1,
        "PRIVATE-REUSABLE",
        "reusable workflow " +
          value +
          " lives in a private Zain0o repo (only Plated and jathleteb are public)",
      );
    }
  }

  for (let i = 0; i < clean.length; i += 1) {
    const m = /^(\s*)(?:-\s+)?runs-on\s*:\s*(.*)$/.exec(clean[i]);
    if (!m) continue;
    const indent = m[1].length;
    const value = m[2].trim();
    if (value) {
      if (!isLiteralGithubHosted(value)) {
        add(
          i + 1,
          "RUNNER-NOT-LITERAL",
          "runs-on must be a literal GitHub-hosted label such as ubuntu-latest, got " +
            JSON.stringify(value),
        );
      }
      continue;
    }
    let found = false;
    let bad = null;
    let j = i + 1;
    for (; j < clean.length; j += 1) {
      if (!clean[j].trim()) continue;
      if (indentOf(clean[j]) <= indent) break;
      let t = clean[j].trim();
      if (t.startsWith("- ")) t = t.slice(2).trim();
      t = unquote(t);
      found = true;
      if (!isLiteralGithubHosted(t)) {
        bad = t;
        break;
      }
    }
    if (!found)
      add(
        i + 1,
        "RUNNER-NOT-LITERAL",
        "runs-on has no literal GitHub-hosted label",
      );
    else if (bad !== null)
      add(
        i + 1,
        "RUNNER-NOT-LITERAL",
        "runs-on must be a literal GitHub-hosted label such as ubuntu-latest, got " +
          JSON.stringify(bad),
      );
  }

  if (triggers.has("workflow_run")) {
    for (let i = 0; i < clean.length; i += 1) {
      const step = /^(\s*)-\s+/.exec(clean[i]);
      if (!step) continue;
      const indent = step[1].length;
      let end = i + 1;
      while (end < clean.length) {
        if (!clean[end].trim()) {
          end += 1;
          continue;
        }
        if (indentOf(clean[end]) <= indent) break;
        end += 1;
      }
      const block = clean.slice(i, end);
      const checkout = block.find((l) =>
        /^\s*(?:-\s+)?uses\s*:\s*.*\bactions\/checkout\b/.test(l),
      );
      const headRef = block.find((l) => PR_HEAD_REF.test(l));
      if (checkout && headRef) {
        add(
          i + 1 + block.indexOf(headRef),
          "WORKFLOW-RUN-HEAD-CHECKOUT",
          "workflow_run job checks out head_sha or head_branch; read the uploaded artifact and never check out PR code",
        );
      }
      i = end - 1;
    }
    for (let i = 0; i < clean.length; i += 1) {
      if (/\bgit\s+checkout\b/.test(clean[i]) && PR_HEAD_REF.test(clean[i])) {
        add(
          i + 1,
          "WORKFLOW-RUN-HEAD-CHECKOUT",
          "workflow_run job checks out head_sha or head_branch; read the uploaded artifact and never check out PR code",
        );
      }
    }
  }
  return { file, triggers: [...triggers], violations };
}

function collectFiles(target, out) {
  const st = statSync(target);
  if (st.isFile()) {
    out.push(target);
    return;
  }
  if (!st.isDirectory()) return;
  const wf = path.join(target, ".github", "workflows");
  if (existsSync(wf) && statSync(wf).isDirectory()) {
    collectFiles(wf, out);
    return;
  }
  for (const entry of readdirSync(target, { withFileTypes: true }).sort(
    (a, b) => a.name.localeCompare(b.name),
  )) {
    const p = path.join(target, entry.name);
    if (entry.isDirectory()) collectFiles(p, out);
    else if (entry.isFile() && /\.ya?ml$/i.test(entry.name)) out.push(p);
  }
}

export function parseArgs(argv) {
  const out = { files: [], dir: null, event: null, visibility: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--public") out.visibility = "public";
    else if (a === "--private") out.visibility = "private";
    else if (a === "--dir" || a === "--event") {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error(a + " needs a value");
      out[a.slice(2)] = v;
    } else if (a.startsWith("--dir=")) out.dir = a.slice(6);
    else if (a.startsWith("--event=")) out.event = a.slice(8);
    else if (a.startsWith("--")) throw new Error("unknown option " + a);
    else out.files.push(a);
  }
  return out;
}

export function visibilityFor({ visibility, event } = {}) {
  if (visibility === "public") return { public: true, detail: "--public" };
  if (visibility === "private") return { public: false, detail: "--private" };
  const eventPath = event || process.env.GITHUB_EVENT_PATH;
  if (!eventPath) return { public: true, detail: "no event file (local run)" };
  try {
    const ev = JSON.parse(readFileSync(eventPath, "utf8"));
    const priv = ev && ev.repository && ev.repository.private;
    return {
      public: priv === false,
      detail: "github.event.repository.private=" + String(priv),
    };
  } catch {
    return { public: false, detail: "unreadable event file " + eventPath };
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error("check-public-workflows: " + e.message);
    process.exit(2);
  }
  const vis = visibilityFor(opts);
  if (!vis.public) {
    console.log(
      "check-public-workflows: skipped (not a public repo: " + vis.detail + ")",
    );
    process.exit(0);
  }
  const files = [];
  try {
    if (opts.dir) collectFiles(opts.dir, files);
    for (const f of opts.files) collectFiles(f, files);
    if (!opts.dir && !opts.files.length) {
      if (existsSync(".github/workflows"))
        collectFiles(".github/workflows", files);
      else
        throw new Error(
          "no workflow files: pass a path, --dir, or run in a repo with .github/workflows",
        );
    }
  } catch (e) {
    console.error("check-public-workflows: " + e.message);
    process.exit(2);
  }
  if (!files.length) {
    console.error("check-public-workflows: no workflow files found");
    process.exit(2);
  }
  const results = files.map((f) => checkWorkflow(f, readFileSync(f, "utf8")));
  const violations = results.flatMap((r) => r.violations);
  for (const v of violations)
    console.log(v.file + ":" + v.line + "  " + v.rule + "  " + v.message);
  if (violations.length) {
    console.log(
      "check-public-workflows: " +
        violations.length +
        " violation(s) in " +
        files.length +
        " workflow file(s) (Q-PUBLIC-WORKFLOWS)",
    );
    process.exit(1);
  }
  console.log(
    "check-public-workflows: ok (" + files.length + " workflow file(s))",
  );
}
