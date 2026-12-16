import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkWorkflow } from "./check-public-workflows.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = (name) => path.join(ROOT, "scripts", name);
const GATE = path.join(ROOT, ".agents/gate.json");
const git = (cwd, args) => execFileSync("git", args, { cwd, encoding: "utf8" });

function setupRepo(prefix) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), prefix));
  const repo = path.join(tmp, "repo");
  mkdirSync(path.join(repo, ".agents"), { recursive: true });
  cpSync(GATE, path.join(repo, ".agents/gate.json"));
  write(repo, "README.md", "base\n");
  git(repo, ["init", "-q", "-b", "main"]);
  git(repo, ["config", "user.email", "test@example.com"]);
  git(repo, ["config", "user.name", "test"]);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-qm", "base"]);
  git(repo, ["switch", "-q", "-c", "el/test"]);
  return { tmp, repo };
}

function write(repo, rel, text) {
  const file = path.join(repo, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function commit(repo, message) {
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-qm", message]);
}

test("banned words: catches gate.json copy, ignores code identifiers and fixtures", () => {
  const { tmp, repo } = setupRepo("banned-words-");
  try {
    write(repo, "content/page.txt", "This is guaranteed to work.\n");
    commit(repo, "bad copy");
    const bad = spawnSync(
      process.execPath,
      [
        SCRIPT("check-banned-words.mjs"),
        "--base",
        "main",
        "--gate",
        ".agents/gate.json",
      ],
      { cwd: repo, encoding: "utf8" },
    );
    assert.equal(bad.status, 1, bad.stdout + bad.stderr);
    assert.match(bad.stdout, /content\/page\.txt:1:/);
    write(repo, "content/page.txt", "This is fine.\n");
    write(
      repo,
      "src/app.ts",
      "const verifiedBadge = 'guaranteed_clean';\nconst isVerifiedNow = escrowCount;\n",
    );
    write(
      repo,
      "tests/copy.test.ts",
      "test('verified and guaranteed copy', () => { expect('ownership verified').toBeTruthy(); });\n",
    );
    commit(repo, "code and fixtures");
    const good = spawnSync(
      process.execPath,
      [
        SCRIPT("check-banned-words.mjs"),
        "--base",
        "main",
        "--gate",
        ".agents/gate.json",
      ],
      { cwd: repo, encoding: "utf8" },
    );
    assert.equal(good.status, 0, good.stdout + good.stderr);
    assert.match(good.stdout, /check-banned-words: clean/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("workflow doc guard: docs-only passes; guarded changes require WORKFLOW.md", () => {
  const { tmp, repo } = setupRepo("workflow-doc-");
  try {
    write(repo, "docs/guide.md", "more docs\n");
    commit(repo, "docs only");
    const run = () =>
      spawnSync(
        process.execPath,
        [
          SCRIPT("check-workflow-doc.mjs"),
          "--changes-only",
          "--range",
          "main...HEAD",
          "--gate",
          ".agents/gate.json",
        ],
        { cwd: repo, encoding: "utf8" },
      );
    let result = run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    write(repo, ".github/workflows/ci.yml", "name: ci\n");
    commit(repo, "workflow without doc");
    result = run();
    assert.equal(result.status, 1);
    assert.match(
      result.stderr,
      /workflow, process or role file changed without changing \.agents\/WORKFLOW\.md/,
    );
    write(repo, ".agents/WORKFLOW.md", "updated process\n");
    commit(repo, "workflow doc");
    result = run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("public workflow safety flags each violation class and accepts a clean workflow", () => {
  const cases = [
    [
      "on:\n  pull_request_target:\n    types: [opened]\njobs:\n  x:\n    runs-on: ubuntu-latest\n    steps: []\n",
      "PULL-REQUEST-TARGET",
    ],
    [
      "on: pull_request\njobs:\n  x:\n    uses: Zain0o/lead-kit/.github/workflows/ci.yml@main\n",
      "PRIVATE-REUSABLE",
    ],
    [
      "on: pull_request\njobs:\n  x:\n    runs-on: ${{ vars.CI_RUNNER }}\n    steps: []\n",
      "RUNNER-NOT-LITERAL",
    ],
    [
      "on: pull_request\njobs:\n  x:\n    runs-on: [self-hosted, zain-pc]\n    steps: []\n",
      "RUNNER-NOT-LITERAL",
    ],
    [
      "on:\n  workflow_run:\n    workflows: [ci]\n    types: [completed]\njobs:\n  x:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          ref: ${{ github.event.workflow_run.head_sha }}\n",
      "WORKFLOW-RUN-HEAD-CHECKOUT",
    ],
  ];
  for (const [text, rule] of cases) {
    const result = checkWorkflow("test.yml", text);
    assert.ok(
      result.violations.some((v) => v.rule === rule),
      "expected " + rule + " in " + JSON.stringify(result.violations),
    );
  }
  const clean = checkWorkflow(
    "clean.yml",
    "on: pull_request\npermissions:\n  contents: read\njobs:\n  x:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          persist-credentials: false\n",
  );
  assert.deepEqual(clean.violations, []);
});

test("public workflow safety passes on the repository's own workflows", () => {
  const result = spawnSync(
    process.execPath,
    [SCRIPT("check-public-workflows.mjs"), "--public"],
    { cwd: ROOT, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /check-public-workflows: ok/);
});

test("workflow files use literal hosted runners and the split pattern", () => {
  const dir = path.join(ROOT, ".github/workflows");
  for (const file of [
    "guards.yml",
    "gate.yml",
    "gate-pr.yml",
    "ledger.yml",
    "ledger-pr.yml",
    "tool-router.yml",
    "tool-router-pr.yml",
    "pr-review.yml",
    "quality.yml",
    "unapprove-on-push.yml",
  ]) {
    const text = readFileSync(path.join(dir, file), "utf8");
    assert.doesNotMatch(text, /vars\.CI_RUNNER/, file + " still has CI_RUNNER");
    assert.equal(
      checkWorkflow(file, text).violations.some(
        (v) => v.rule === "PULL-REQUEST-TARGET",
      ),
      false,
      file + " uses pull_request_target",
    );
  }
  const guards = readFileSync(path.join(dir, "guards.yml"), "utf8");
  assert.match(guards, /name: guard\/banned-words/);
  assert.match(guards, /name: guard\/workflow-doc/);
  assert.match(guards, /name: actionlint/);
  assert.match(guards, /name: zizmor/);
  const gate = readFileSync(path.join(dir, "gate.yml"), "utf8");
  assert.match(gate, /name: Gate/);
  assert.match(gate, /GATE_MODE/);
  assert.match(
    gate,
    /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/,
  );
  const gatePr = readFileSync(path.join(dir, "gate-pr.yml"), "utf8");
  assert.match(
    gatePr,
    /permissions:\n      contents: read\n      pull-requests: read/,
  );
  const mergify = readFileSync(path.join(ROOT, ".mergify.yml"), "utf8");
  assert.match(mergify, /status-success=gate\/ready/);
  assert.match(mergify, /check-success = build/);
  assert.match(mergify, /check-success = review-static/);
});
