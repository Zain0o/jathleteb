// Unit tests for the PR review stack (global kit): node --test scripts/review/review-selftest.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDiff, isIgnoredPath } from "./diff-lines.mjs";
import {
  extractJson,
  validateFindings,
  renderSummary,
  toDefects,
  modelEnv,
  usableModels,
} from "./ai-review.mjs";
import { blockingResults } from "./sarif-gate.mjs";
import { introduced } from "./osv-diff.mjs";

const DIFF = [
  "diff --git a/src/page.tsx b/src/page.tsx",
  "index 111..222 100644",
  "--- a/src/page.tsx",
  "+++ b/src/page.tsx",
  "@@ -10,3 +10,4 @@ export default function Page() {",
  "   const a = 1;",
  "-  return <p>Not live</p>;",
  "+  return <p>Seller verified and guaranteed</p>;",
  "+  const b = 2;",
  "   return null;",
  "diff --git a/tests/a.test.ts b/tests/a.test.ts",
  "--- a/tests/a.test.ts",
  "+++ b/tests/a.test.ts",
  "@@ -1,2 +1,2 @@",
  "-test('x', () => expect(v).toBe(3));",
  "+test.skip('x', () => expect(v).toBeTruthy());",
  "diff --git a/package-lock.json b/package-lock.json",
  "--- a/package-lock.json",
  "+++ b/package-lock.json",
  "@@ -1 +1 @@",
  "-{}",
  '+{"a":1}',
].join("\n");

test("parseDiff tracks added and removed line numbers", () => {
  const d = parseDiff(DIFF);
  const f = d.files.get("src/page.tsx");
  assert.deepEqual(
    f.added.map((a) => a.line),
    [11, 12],
  );
  assert.deepEqual(
    f.removed.map((r) => r.line),
    [11],
  );
  assert.equal(d.files.size, 3);
});

test("lockfiles and build output are ignored", () => {
  assert.ok(isIgnoredPath("plated-app/package-lock.json"));
  assert.ok(isIgnoredPath("app/.next/server/x.js"));
  assert.ok(!isIgnoredPath("src/page.tsx"));
});

test("extractJson reads the marker block, a fenced block or bare JSON", () => {
  assert.equal(
    extractJson('note\n<<<REVIEW_JSON\n{"findings":[]}\nREVIEW_JSON>>>')
      .findings.length,
    0,
  );
  assert.equal(
    extractJson('\u0060\u0060\u0060json\n{"findings":[1]}\n\u0060\u0060\u0060')
      .findings.length,
    1,
  );
  assert.equal(extractJson('x {"findings":[]} y').findings.length, 0);
  assert.equal(extractJson("no json here"), null);
});

test("a verified rule blocker is kept and anchored to the real line", () => {
  const d = parseDiff(DIFF);
  const [f] = validateFindings(
    {
      findings: [
        {
          severity: "blocker",
          category: "rule",
          rule: "banned words",
          file: "src/page.tsx",
          line: 99,
          evidence: "return <p>Seller verified and guaranteed</p>;",
          title: "Banned words",
        },
      ],
    },
    d,
  );
  assert.equal(f.severity, "blocker");
  assert.equal(f.line, 11);
  assert.equal(f.verified, true);
});

test("a blocker whose evidence is not in the diff is downgraded", () => {
  const d = parseDiff(DIFF);
  const [f] = validateFindings(
    {
      findings: [
        {
          severity: "blocker",
          category: "security",
          file: "src/page.tsx",
          line: 11,
          evidence: "eval(userInput)",
          title: "Eval",
        },
      ],
    },
    d,
  );
  assert.equal(f.severity, "major");
  assert.equal(f.verified, false);
});

test("a correctness blocker is downgraded: only rule-type categories block", () => {
  const d = parseDiff(DIFF);
  const [f] = validateFindings(
    {
      findings: [
        {
          severity: "blocker",
          category: "correctness",
          file: "src/page.tsx",
          evidence: "const b = 2;",
          title: "Unused",
        },
      ],
    },
    d,
  );
  assert.equal(f.severity, "major");
});

test("a weakened test quoted from a removed line anchors on the left side", () => {
  const d = parseDiff(DIFF);
  const [f] = validateFindings(
    {
      findings: [
        {
          severity: "blocker",
          category: "tests",
          file: "tests/a.test.ts",
          evidence: "test('x', () => expect(v).toBe(3));",
          title: "Assertion loosened",
        },
      ],
    },
    d,
  );
  assert.equal(f.severity, "blocker");
  assert.equal(f.side, "LEFT");
  assert.equal(f.line, 1);
});

test("duplicates collapse and severity sorts first", () => {
  const d = parseDiff(DIFF);
  const one = {
    severity: "minor",
    category: "maintainability",
    file: "src/page.tsx",
    evidence: "const b = 2;",
    title: "Rename",
  };
  const out = validateFindings(
    {
      findings: [
        one,
        one,
        {
          severity: "blocker",
          category: "tests",
          file: "tests/a.test.ts",
          evidence: "test.skip('x', () => expect(v).toBeTruthy());",
          title: "Skip",
        },
      ],
    },
    d,
  );
  assert.equal(out.length, 2);
  assert.equal(out[0].severity, "blocker");
});

test("summary carries machine-readable defects and state", () => {
  const d = parseDiff(DIFF);
  const findings = validateFindings(
    {
      findings: [
        {
          severity: "blocker",
          category: "tests",
          file: "tests/a.test.ts",
          evidence: "test.skip('x', () => expect(v).toBeTruthy());",
          title: "Skip",
        },
      ],
    },
    d,
  );
  const body = renderSummary({
    status: "reviewed",
    head: "abcdef1234",
    model: "m",
    findings,
    summary: "s",
    defects: toDefects(findings),
    posted: [],
  });
  assert.match(body, /<!-- pr-review:ai -->/);
  assert.match(body, /"check": "review-ai"/);
  assert.match(body, /pr-review:ai:state [A-Za-z0-9+/=]+/);
});

test("sarif gate blocks only error results on added lines", () => {
  const d = parseDiff(DIFF);
  const sarif = {
    runs: [
      {
        tool: {
          driver: {
            rules: [
              { id: "r1", defaultConfiguration: { level: "error" } },
              { id: "r2", defaultConfiguration: { level: "warning" } },
            ],
          },
        },
        results: [
          {
            ruleId: "r1",
            message: { text: "bad" },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: "src/page.tsx" },
                  region: { startLine: 11 },
                },
              },
            ],
          },
          {
            ruleId: "r1",
            message: { text: "old" },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: "src/page.tsx" },
                  region: { startLine: 10 },
                },
              },
            ],
          },
          {
            ruleId: "r2",
            message: { text: "warn" },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: "src/page.tsx" },
                  region: { startLine: 12 },
                },
              },
            ],
          },
        ],
      },
    ],
  };
  assert.equal(blockingResults(sarif, d).length, 1);
});

test("osv diff reports only new high or critical groups", () => {
  const pkg = (v, id, sev) => ({
    package: { ecosystem: "npm", name: "x", version: v },
    vulnerabilities: [{ id }],
    groups: [{ ids: [id], max_severity: sev }],
  });
  const base = { results: [{ packages: [pkg("1.0.0", "GHSA-old", "9.8")] }] };
  const head = {
    results: [
      {
        packages: [
          pkg("1.0.0", "GHSA-old", "9.8"),
          pkg("2.0.0", "GHSA-new", "7.5"),
          pkg("3.0.0", "GHSA-low", "3.1"),
        ],
      },
    ],
  };
  const hits = introduced(base, head);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, "GHSA-new");
});

test("the model never sees GITHUB_TOKEN; provider keys pass only when set", () => {
  const env = modelEnv({
    GITHUB_TOKEN: "x",
    GH_TOKEN: "y",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "z",
    OPENROUTER_API_KEY: "k",
    GROQ_API_KEY: "g",
    PATH: "/bin",
  });
  assert.equal(env.GITHUB_TOKEN, undefined);
  assert.equal(env.GH_TOKEN, undefined);
  assert.equal(env.ACTIONS_ID_TOKEN_REQUEST_TOKEN, undefined);
  assert.equal(env.OPENROUTER_API_KEY, "k");
  assert.equal("GROQ_API_KEY" in env, false);
  assert.equal(env.PATH, "/bin");
});

test("models that need a missing key are skipped", () => {
  assert.deepEqual(
    usableModels(
      ["opencode/deepseek-v4.1-flash-free", "openrouter/z-ai/glm-5.3:free"],
      {},
    ),
    ["opencode/deepseek-v4.1-flash-free"],
  );
  assert.equal(
    usableModels(["openrouter/z-ai/glm-5.3:free"], { OPENROUTER_API_KEY: "k" })
      .length,
    1,
  );
});

test("relative links in rule sources become plain repo paths", async () => {
  const { delink } = await import("./compose-rules.mjs");
  assert.equal(
    delink(
      "See [flow](../WORKFLOW.md) and [web](https://x.y)",
      ".agents/roles/X_RULES.md",
    ),
    "See flow (`.agents/WORKFLOW.md`) and [web](https://x.y)",
  );
});
