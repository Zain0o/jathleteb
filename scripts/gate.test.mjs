import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { aggregate, isDependabot } from "../tools/gate/aggregate.mjs";
import { classify } from "../tools/gate/classify.mjs";
import { validate } from "./validate-gate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const gate = JSON.parse(
  readFileSync(path.join(ROOT, ".agents/gate.json"), "utf8"),
);
const schema = JSON.parse(
  readFileSync(path.join(ROOT, ".agents/gate.schema.json"), "utf8"),
);
const FIXTURES = path.join(ROOT, "scripts/fixtures/gate");
const sha = "a".repeat(40);
const otherSha = "b".repeat(40);

function checks(gateConfig, names, state = "success", headSha = sha) {
  return names.map((name) => ({ name, state, sha: headSha }));
}

test("gate.json validates against its schema and rejects missing fields", () => {
  assert.deepEqual(validate(schema, gate), []);
  assert.ok(
    validate(schema, { types: {} }).some((problem) =>
      /missing required property contexts/.test(problem),
    ),
  );
  for (const word of [
    "verified",
    "guaranteed",
    "scam-free",
    "ownership verified",
    "escrow",
  ]) {
    assert.ok(gate.bannedWords.includes(word), "missing banned word " + word);
  }
  assert.deepEqual(gate.guards, ["guard/banned-words", "guard/workflow-doc"]);
  assert.deepEqual(gate.checkAliases.CI, ["build"]);
});

test("classifier fixtures cover every PR type and mixed unions", () => {
  const files = readdirSync(FIXTURES)
    .filter((f) => f.endsWith(".json"))
    .sort();
  assert.ok(files.length >= 7);
  for (const file of files) {
    const fixture = JSON.parse(readFileSync(path.join(FIXTURES, file), "utf8"));
    const result = classify(fixture.files, gate);
    assert.deepEqual(result.types, fixture.expectedTypes, file + " types");
    assert.deepEqual(
      result.requiredChecks,
      fixture.expectedRequiredChecks,
      file + " required checks",
    );
  }
  const types = new Set(
    files.flatMap(
      (f) =>
        JSON.parse(readFileSync(path.join(FIXTURES, f), "utf8")).expectedTypes,
    ),
  );
  for (const type of Object.keys(gate.types))
    assert.ok(types.has(type), "no fixture for PR type " + type);
  assert.ok(files.some((f) => f.startsWith("mixed-")));
});

test("aggregate: every PR type produces the expected gate/ready decision", () => {
  const cases = [
    {
      name: "ui",
      files: ["src/App.tsx"],
      required: [
        "CI",
        "review-static",
        "review-ai",
        "guard/banned-words",
        "guard/workflow-doc",
        "review/design",
      ],
    },
    {
      name: "code",
      files: ["server/index.mjs", "scripts/tool.mjs"],
      required: [
        "CI",
        "review-static",
        "review-ai",
        "guard/banned-words",
        "guard/workflow-doc",
      ],
    },
    {
      name: "ci",
      files: [".github/workflows/guards.yml"],
      required: [
        "CI",
        "guard/banned-words",
        "guard/workflow-doc",
        "review/tests",
        "actionlint",
        "zizmor",
      ],
    },
    {
      name: "deps",
      files: ["package-lock.json"],
      required: ["CI", "review-static", "review/deps"],
    },
    {
      name: "docs",
      files: ["README.md", "docs/LOCAL_CHECKS.md"],
      required: ["guard/banned-words", "guard/workflow-doc"],
    },
  ];
  for (const item of cases) {
    const missingDecision = aggregate(
      {
        mode: "shadow",
        action: "opened",
        pr: { number: 1, headSha: sha, labels: [], changedFiles: item.files },
        checks: [],
      },
      gate,
    );
    assert.equal(missingDecision.state, "pending", item.name);
    assert.deepEqual(
      Object.keys(missingDecision.requiredChecks),
      item.required,
      item.name,
    );

    const passing = aggregate(
      {
        mode: "shadow",
        action: "opened",
        pr: { number: 1, headSha: sha, labels: [], changedFiles: item.files },
        checks: checks(
          gate,
          item.required.map((name) => (name === "CI" ? "build" : name)),
        ),
      },
      gate,
    );
    assert.equal(passing.state, "success", item.name);
    assert.match(passing.description, /^PASS:/);
    assert.ok(passing.description.length <= 140);
  }
});

test("aggregate: shadow posts gate/ready but never changes labels; enforce adds/removes", () => {
  const facts = {
    action: "opened",
    pr: { number: 5, headSha: sha, labels: [], changedFiles: ["README.md"] },
    checks: checks(gate, ["guard/banned-words", "guard/workflow-doc"]),
  };
  const shadow = aggregate({ ...facts, mode: "shadow" }, gate);
  assert.equal(shadow.state, "success");
  assert.equal(shadow.labels.touchLabels, false);
  assert.equal(shadow.labels.addElApproved, false);
  assert.equal(shadow.labels.removeElApproved, false);

  const enforce = aggregate({ ...facts, mode: "enforce" }, gate);
  assert.equal(enforce.labels.addElApproved, true);
  assert.equal(enforce.labels.touchLabels, true);

  const moved = aggregate(
    {
      ...facts,
      mode: "enforce",
      action: "synchronize",
      pr: { ...facts.pr, labels: ["el-approved"] },
      checks: [],
    },
    gate,
  );
  assert.equal(moved.labels.removeElApproved, true);
  assert.equal(moved.agreesWithManual, false);

  const agreed = aggregate(
    {
      ...facts,
      mode: "shadow",
      pr: { ...facts.pr, labels: ["el-approved"] },
    },
    gate,
  );
  assert.equal(agreed.agreesWithManual, true);
});

test("aggregate: head moved mid-run is skipped; stale verdicts on old SHAs are ignored", () => {
  const facts = {
    mode: "enforce",
    action: "workflow",
    pr: { number: 9, headSha: sha, labels: [], changedFiles: ["README.md"] },
    checks: checks(gate, ["guard/banned-words", "guard/workflow-doc"]),
  };
  const moved = aggregate({ ...facts, currentHeadSha: otherSha }, gate);
  assert.equal(moved.action, "skip");
  assert.equal(moved.reason, "head moved mid-run");
  assert.equal(moved.labels.touchLabels, false);

  const stale = aggregate(
    {
      ...facts,
      checks: checks(
        gate,
        ["guard/banned-words", "guard/workflow-doc"],
        "success",
        otherSha,
      ),
    },
    gate,
  );
  assert.equal(stale.state, "pending");
  assert.equal(stale.requiredChecks["guard/banned-words"].state, "missing");

  const failing = aggregate(
    {
      ...facts,
      checks: [
        { name: "guard/banned-words", state: "failure", sha },
        { name: "guard/workflow-doc", state: "success", sha },
      ],
    },
    gate,
  );
  assert.equal(failing.state, "failure");
  assert.match(failing.description, /^FAIL: guard\/banned-words/);
});

test("aggregate: waived review-ai is only accepted when the owner applied the label", () => {
  const base = {
    mode: "shadow",
    action: "workflow",
    pr: {
      number: 11,
      headSha: sha,
      labels: ["ai-review-waived"],
      changedFiles: ["server/index.mjs"],
    },
    checks: [
      { name: "build", state: "success", sha },
      { name: "review-static", state: "success", sha },
      { name: "review-ai", state: "failure", sha },
      { name: "guard/banned-words", state: "success", sha },
      { name: "guard/workflow-doc", state: "success", sha },
    ],
  };
  const nonOwner = aggregate(
    {
      ...base,
      labelEvents: [
        {
          label: "ai-review-waived",
          action: "labeled",
          actor: "someone-else",
          at: "2026-12-16T00:00:00Z",
        },
      ],
    },
    gate,
  );
  assert.equal(nonOwner.state, "failure");
  assert.equal(nonOwner.requiredChecks["review-ai"].state, "failure");
  const owner = aggregate(
    {
      ...base,
      labelEvents: [
        {
          label: "ai-review-waived",
          action: "labeled",
          actor: "Zain0o",
          at: "2026-12-16T00:00:00Z",
        },
      ],
    },
    gate,
  );
  assert.equal(owner.state, "success");
  assert.equal(owner.requiredChecks["review-ai"].state, "success");
});

test("aggregate: Dependabot PR treats skipped review-ai as pass and docs-only needs guards only", () => {
  const dependabot = {
    headRefName: "dependabot/npm_and_yarn/compatible-updates-1",
    pr: {
      number: 127,
      headSha: sha,
      labels: [],
      changedFiles: ["package.json", "package-lock.json"],
      author: "app/dependabot",
    },
  };
  assert.equal(isDependabot(dependabot), true);
  const decision = aggregate(
    {
      mode: "shadow",
      action: "workflow",
      ...dependabot,
      checks: [
        { name: "build", state: "success", sha },
        { name: "review-static", state: "success", sha },
        { name: "review/deps", state: "success", sha },
        { name: "review-ai", state: "skipped", sha },
      ],
    },
    gate,
  );
  assert.equal(decision.types.join("+"), "deps");
  assert.equal(decision.state, "success");
  const docs = aggregate(
    {
      mode: "shadow",
      action: "workflow",
      pr: {
        number: 2,
        headSha: sha,
        labels: [],
        changedFiles: ["docs/LOCAL_CHECKS.md"],
      },
      checks: [
        { name: "guard/banned-words", state: "success", sha },
        { name: "guard/workflow-doc", state: "success", sha },
      ],
    },
    gate,
  );
  assert.equal(docs.types.join("+"), "docs");
  assert.equal(docs.state, "success");
});

test("aggregate: pending reviewer checks are posted only when needed", () => {
  const decision = aggregate(
    {
      mode: "shadow",
      action: "workflow",
      pr: {
        number: 12,
        headSha: sha,
        labels: [],
        changedFiles: ["src/components/Header.tsx"],
      },
      checks: [
        { name: "build", state: "success", sha },
        { name: "review-static", state: "success", sha },
        { name: "review-ai", state: "success", sha },
        { name: "guard/banned-words", state: "success", sha },
        { name: "guard/workflow-doc", state: "success", sha },
      ],
    },
    gate,
  );
  assert.equal(decision.state, "pending");
  assert.match(decision.description, /^HOLD: awaiting reviewer review\/design/);
  assert.deepEqual(
    decision.pendingReviewerChecks.map((item) => item.context),
    ["review/design"],
  );
});
