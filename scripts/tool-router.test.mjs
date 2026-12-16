import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  auditToolUse,
  parseToolsBlock,
  renderToolsBlock,
  route,
  stripToolsBlock,
  upsertToolsBlock,
} from "../tools/tool-router/router.mjs";
import {
  issueUpdate,
  checkPayload,
  validatePrArtifact,
} from "../tools/tool-router/run.mjs";
import { goldenCases } from "../tools/tool-router/test-fixtures.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SNAPSHOT = JSON.parse(
  readFileSync(path.join(ROOT, ".agents/tools-routing.json"), "utf8"),
);

test("tools-routing snapshot is vendored with registry and routing", () => {
  assert.equal(SNAPSHOT.version, 1);
  assert.ok(SNAPSHOT.registry.tools.length >= 100);
  assert.ok(
    Object.keys(SNAPSHOT.routing.task_types).includes("ci-github-actions"),
  );
  assert.ok(SNAPSHOT.registry.tools.some((tool) => tool.id === "mcp:github"));
});

test("router golden cases return task types, tools, skills, roles and reviewer", () => {
  for (const fixture of goldenCases) {
    const result = route(fixture.input, SNAPSHOT);
    assert.deepEqual(result.taskTypes, fixture.expectedTypes, fixture.name);
    assert.ok(result.picks.length > 0, fixture.name + " picks");
    assert.ok(result.toolIds.length > 0, fixture.name + " tools");
    assert.ok(Array.isArray(result.roles), fixture.name + " roles");
    assert.ok("reviewer" in result, fixture.name + " reviewer");
    for (const pick of result.picks) {
      assert.ok(pick.id, "pick id");
      assert.ok(pick.taskType, "pick task type");
      assert.ok(Number.isFinite(Number(pick.rank)), "pick rank");
    }
  }
});

test("router ignores any existing Tools block when classifying", () => {
  const input = goldenCases[3].input;
  assert.equal(stripToolsBlock(input.body).includes("Task types"), false);
  const result = route(input, SNAPSHOT);
  assert.deepEqual(result.taskTypes, ["database-supabase"]);
});

test("Tools block upsert is idempotent and keeps text outside the markers", () => {
  const input = goldenCases[2].input;
  const result = route(input, SNAPSHOT);
  const block = renderToolsBlock(result);
  assert.match(block, /^<!-- tools:start -->/);
  assert.match(block, /## Tools/);
  assert.match(block, /Task types: /);
  const first = upsertToolsBlock("Issue body text.\n", result);
  const second = upsertToolsBlock(first, result);
  assert.equal(second, first);
  assert.match(first, /^Issue body text\./);
  assert.equal(parseToolsBlock(first).present, true);
  assert.ok(parseToolsBlock(first).ids.length > 0);
  const replaced = upsertToolsBlock(
    "before\n\n<!-- tools:start -->\nold\n<!-- tools:end -->\n\nafter",
    block,
  );
  assert.match(replaced, /^before/);
  assert.match(replaced, /after$/);
  assert.doesNotMatch(replaced, /old/);
});

test("issue update is idempotent and validatePrArtifact rejects bad data", () => {
  const event = {
    issue: {
      number: 154,
      title: "CI workflow actionlint and zizmor",
      body: "Add workflow checks for GitHub Actions.",
      labels: [{ name: "agent-ready" }, { name: "area:ci" }],
    },
  };
  const first = issueUpdate(event, SNAPSHOT);
  assert.equal(first.changed, true);
  assert.equal(first.route.taskTypes.includes("ci-github-actions"), true);
  const second = issueUpdate(
    { issue: { ...event.issue, body: first.body } },
    SNAPSHOT,
  );
  assert.equal(second.changed, false);
  assert.equal(second.body, first.body);
  assert.throws(() => validatePrArtifact(null));
  assert.throws(() => validatePrArtifact({ pr: 1, headSha: "not-a-sha" }));
  const artifact = validatePrArtifact({
    pr: 12,
    headSha: "a".repeat(40),
    title: "UI theme",
    body: "Fix mobile layout",
    labels: [],
    files: ["src/App.tsx"],
  });
  const payload = checkPayload(artifact, SNAPSHOT);
  assert.equal(payload.name, "route/tools");
  assert.equal(payload.conclusion, "neutral");
  assert.equal(payload.head_sha, "a".repeat(40));
  assert.match(payload.output.summary, /## Tools/);
});

test("auditToolUse reports missing expected tools as a miss class", () => {
  const pr = {
    title: "CI workflow actionlint",
    body: "Workflow checks",
    labels: [],
    files: [".github/workflows/guards.yml"],
  };
  const expected = route({ ...pr, kind: "pr" }, SNAPSHOT);
  const withBlock = { ...pr, body: upsertToolsBlock(pr.body, expected) };
  const ok = auditToolUse(withBlock, SNAPSHOT);
  assert.deepEqual(ok.missing, []);
  assert.equal(ok.missClass, null);
  const miss = auditToolUse(pr, SNAPSHOT);
  assert.ok(miss.missing.length > 0);
  assert.ok(miss.missClass);
});
