import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  applyEvent,
  emptyLedger,
  parseEventsText,
  replay,
  validateEvent,
  validateLedger,
} from "../tools/status-ledger/lib.mjs";
import { applyToDir, replayToFile } from "../tools/status-ledger/writer.mjs";
import { normalizeGithubEvent } from "../tools/status-ledger/github-event.mjs";
import {
  metricRowsForEvent,
  parseMetricsText,
  rollupSpeed,
} from "../tools/speed-metrics/collect.mjs";
import {
  issueBody,
  issueTitle,
  reportThresholds,
} from "../tools/speed-metrics/report.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GATE = JSON.parse(
  fs.readFileSync(path.join(ROOT, ".agents/gate.json"), "utf8"),
);
const tmp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const shaA = "a".repeat(40);
const shaB = "b".repeat(40);

function runChild(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { encoding: "utf8" });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

const opened = (
  number,
  files,
  headSha = shaA,
  at = "2026-12-16T10:00:00Z",
  labels = [],
) => ({
  id: `pr:${number}:opened:${headSha}`,
  type: "pull_request",
  at,
  action: "opened",
  pr: { number, headSha, title: "docs " + number, labels, files },
});

const check = (
  id,
  name,
  state,
  sha = shaA,
  at = "2026-12-16T10:02:00Z",
  extra = {},
) => ({
  id,
  type: "check",
  at,
  check: { name, state, sha, ...extra },
});

test("ledger core: replay is idempotent, stale SHA checks are ignored, new head resets checks", () => {
  const events = [
    opened(42, ["docs/LOCAL_CHECKS.md"]),
    check("check:42:b:wf", "guard/banned-words", "success"),
    check("check:42:b:wf2", "guard/workflow-doc", "success"),
  ];
  const { ledger, seen } = replay(events, {
    gateConfig: GATE,
    repo: "Zain0o/jathleteb",
  });
  assert.equal(seen.length, 3);
  assert.equal(ledger.prs["42"].type, "docs");
  assert.equal(ledger.prs["42"].gate, "pass");
  assert.equal(ledger.prs["42"].ready, false);
  assert.deepEqual(validateLedger(ledger), []);
  const withDuplicate = replay([...events, events[1]], {
    gateConfig: GATE,
    repo: "Zain0o/jathleteb",
  });
  assert.deepEqual(withDuplicate.ledger, ledger);
  assert.equal(withDuplicate.seen.length, 3);

  const stale = replay(
    [
      opened(42, ["docs/LOCAL_CHECKS.md"]),
      check("check:42:stale:wf", "guard/banned-words", "success", shaB),
      check("check:42:stale:wf2", "guard/workflow-doc", "success", shaB),
    ],
    { gateConfig: GATE },
  );
  assert.equal(stale.ledger.prs["42"].gate, "pending");
  assert.equal(
    stale.ledger.prs["42"].requiredChecks["guard/banned-words"].state,
    "missing",
  );

  const moved = replay(
    [
      opened(42, ["docs/LOCAL_CHECKS.md"]),
      check("check:42:a:wf", "guard/banned-words", "success", shaA),
      check("check:42:a:wf2", "guard/workflow-doc", "success", shaA),
      {
        id: "pr:42:sync:b",
        type: "pull_request",
        at: "2026-12-16T10:04:00Z",
        action: "synchronize",
        pr: {
          number: 42,
          headSha: shaB,
          labels: [],
          files: ["docs/LOCAL_CHECKS.md"],
        },
      },
    ],
    { gateConfig: GATE },
  );
  assert.equal(moved.ledger.prs["42"].headSha, shaB);
  assert.deepEqual(moved.ledger.prs["42"].checks, {});
  assert.equal(moved.ledger.prs["42"].gate, "pending");
});

test("ledger: shadow records agrees_with_manual when the lead labels by hand", () => {
  const events = [
    opened(42, ["src/App.tsx"]),
    check("check:42:ci", "build", "success"),
    check("check:42:rs", "review-static", "success"),
    check("check:42:ai", "review-ai", "skipped"),
    check("check:42:bw", "guard/banned-words", "success"),
    check("check:42:wd", "guard/workflow-doc", "success"),
    check("check:42:rd", "review/design", "success"),
    {
      id: "pr:42:labeled:el-approved",
      type: "pull_request",
      at: "2026-12-16T10:05:00Z",
      action: "labeled",
      pr: {
        number: 42,
        headSha: shaA,
        labels: ["el-approved"],
        files: ["src/App.tsx"],
      },
    },
  ];
  const { ledger } = replay(events, { gateConfig: GATE });
  assert.equal(ledger.prs["42"].type, "code+ui");
  assert.equal(ledger.prs["42"].gate, "pass");
  assert.equal(ledger.prs["42"].elApproved, true);
  assert.equal(ledger.prs["42"].ready, true);
  assert.equal(ledger.prs["42"].agrees_with_manual, true);
  const shadowNoLabel = replay(events.slice(0, -1), {
    gateConfig: GATE,
  }).ledger;
  assert.equal(shadowNoLabel.prs["42"].agrees_with_manual, null);
});

test("event id is idempotent: apply twice appends once and creates metrics files", () => {
  const dir = tmp("ledger-apply-");
  try {
    const event = opened(7, ["docs/LOCAL_CHECKS.md"]);
    const first = applyToDir(dir, event, {
      gateConfig: GATE,
      repo: "Zain0o/jathleteb",
    });
    assert.equal(first.applied, true);
    const second = applyToDir(dir, event, {
      gateConfig: GATE,
      repo: "Zain0o/jathleteb",
    });
    assert.equal(second.applied, false);
    assert.equal(second.duplicate, true);
    assert.deepEqual(second.ledger, first.ledger);
    assert.equal(
      fs
        .readFileSync(path.join(dir, "status/events.jsonl"), "utf8")
        .trim()
        .split("\n").length,
      1,
    );
    assert.ok(fs.existsSync(path.join(dir, "status/metrics.jsonl")));
    assert.ok(fs.existsSync(path.join(dir, "status/speed.json")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("concurrent writer: 3 parallel events, no lost update, each write under 20 s", async () => {
  const dir = tmp("ledger-concurrent-");
  const bare = path.join(dir, "remote.git");
  execFileSync("git", ["init", "--bare", "-q", bare], { stdio: "ignore" });
  try {
    const jobs = [201, 202, 203].map((n, i) => {
      const file = path.join(dir, `event-${n}.json`);
      const event = opened(
        n,
        [`docs/${n}.md`],
        String(n).padStart(4, "0") + "aaaaaa",
        `2026-12-16T14:0${i}:00Z`,
      );
      fs.writeFileSync(file, JSON.stringify(event));
      return { file, event };
    });
    const started = Date.now();
    const results = await Promise.all(
      jobs.map((job) =>
        runChild([
          path.join(ROOT, "tools/status-ledger/writer.mjs"),
          "emit",
          "--event-file",
          job.file,
          "--remote",
          bare,
          "--branch",
          "ledger",
          "--repo",
          "Zain0o/jathleteb",
          "--gate-config",
          path.join(ROOT, ".agents/gate.json"),
        ]),
      ),
    );
    const elapsed = Date.now() - started;
    for (const result of results)
      assert.equal(result.code, 0, result.stderr + result.stdout);
    const ledger = JSON.parse(
      execFileSync(
        "git",
        ["--git-dir", bare, "show", "ledger:status/ledger.json"],
        {
          encoding: "utf8",
        },
      ),
    );
    const events = parseEventsText(
      execFileSync(
        "git",
        ["--git-dir", bare, "show", "ledger:status/events.jsonl"],
        {
          encoding: "utf8",
        },
      ),
    );
    assert.equal(events.length, 3);
    assert.equal(ledger.main.openPrCount, 3);
    assert.deepEqual(Object.keys(ledger.prs).sort(), ["201", "202", "203"]);
    const speed = JSON.parse(
      execFileSync(
        "git",
        ["--git-dir", bare, "show", "ledger:status/speed.json"],
        {
          encoding: "utf8",
        },
      ),
    );
    assert.equal(speed.checkpoints.openPrCount, 3);
    assert.ok(elapsed < 20000, `elapsed ${elapsed}ms`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("speed metrics: workflow_run durations, queue wait, flake and p50/p90 rollup", () => {
  const wr = normalizeGithubEvent({
    eventName: "workflow_run",
    env: { STATUS_LEDGER_JOBS: "0" },
    payload: {
      workflow_run: {
        id: 77,
        run_attempt: 2,
        name: "Website checks",
        conclusion: "success",
        head_sha: shaA,
        head_branch: "main",
        event: "push",
        created_at: "2026-12-16T10:00:00Z",
        run_started_at: "2026-12-16T10:00:30Z",
        updated_at: "2026-12-16T10:02:30Z",
        pull_requests: [],
      },
    },
  });
  assert.equal(validateEvent(wr).length, 0);
  const rows = metricRowsForEvent(wr, [wr], { gateConfig: GATE });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].queueWaitSeconds, 30);
  assert.equal(rows[0].durationSeconds, 120);
  assert.equal(rows[0].flake, true);
  assert.equal(rows[0].billedMinutes, 2);
  const rollup = rollupSpeed(
    [
      ...rows,
      {
        ...rows[0],
        id: "run-2",
        queueWaitSeconds: 1200,
        durationSeconds: 300,
        flake: false,
      },
    ],
    {
      ...emptyLedger("Zain0o/jathleteb"),
      main: { ...emptyLedger().main, openPrCount: 12, sha: shaA },
    },
    GATE,
  );
  assert.equal(rollup.runs.queueWaitP50Seconds, 615);
  assert.equal(rollup.runs.queueWaitP90Seconds, 1083);
  assert.equal(rollup.runs.flakeRatePercent, 50);
  assert.equal(rollup.checkpoints.openPrCount, 12);
  assert.deepEqual(
    rollup.thresholdsCrossed.includes("queueWaitP90Minutes"),
    true,
  );
});

test("speed metrics: merged PR age, first-green to gate/ready, gate/ready to merge, head moves", () => {
  const events = [
    opened(42, ["docs/LOCAL_CHECKS.md"], shaA, "2026-12-16T10:00:00Z"),
    check(
      "check:42:a:bw",
      "guard/banned-words",
      "success",
      shaA,
      "2026-12-16T10:02:00Z",
    ),
    check(
      "check:42:a:wd",
      "guard/workflow-doc",
      "success",
      shaA,
      "2026-12-16T10:03:00Z",
    ),
    check(
      "check:42:a:gate",
      "gate/ready",
      "success",
      shaA,
      "2026-12-16T10:03:30Z",
    ),
    {
      id: "pr:42:sync:b",
      type: "pull_request",
      at: "2026-12-16T10:05:00Z",
      action: "synchronize",
      pr: {
        number: 42,
        headSha: shaB,
        labels: [],
        files: ["docs/LOCAL_CHECKS.md"],
      },
    },
    check(
      "check:42:b:bw",
      "guard/banned-words",
      "success",
      shaB,
      "2026-12-16T10:07:00Z",
    ),
    check(
      "check:42:b:wd",
      "guard/workflow-doc",
      "success",
      shaB,
      "2026-12-16T10:07:10Z",
    ),
    check(
      "check:42:b:gate",
      "gate/ready",
      "success",
      shaB,
      "2026-12-16T10:07:30Z",
    ),
    {
      id: "pr:42:closed:merged",
      type: "pull_request",
      at: "2026-12-16T10:20:00Z",
      action: "closed",
      pr: {
        number: 42,
        headSha: shaB,
        labels: ["el-approved"],
        files: ["docs/LOCAL_CHECKS.md"],
        merged: true,
        mergedAt: "2026-12-16T10:20:00Z",
      },
    },
  ];
  for (const event of events) assert.deepEqual(validateEvent(event), []);
  const rows = metricRowsForEvent(events.at(-1), events, { gateConfig: GATE });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "pr_merged");
  assert.equal(rows[0].prAgeSeconds, 1200);
  assert.equal(rows[0].firstGreenToGateReadySeconds, 30);
  assert.equal(rows[0].gateReadyToMergeSeconds, 990);
  assert.equal(rows[0].headMovesAfterFirstPass, 1);
  const dir = tmp("ledger-metrics-");
  try {
    const eventsFile = path.join(dir, "events.jsonl");
    fs.writeFileSync(
      eventsFile,
      events.map((e) => JSON.stringify(e)).join("\n") + "\n",
    );
    const out = path.join(dir, "ledger.json");
    replayToFile(eventsFile, out, {
      gateConfig: GATE,
      repo: "Zain0o/jathleteb",
    });
    assert.ok(fs.existsSync(out));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("speed metrics: threshold issue is deduped and report shape is stable", () => {
  const speed = {
    thresholdsCrossed: ["gateToMergeP50Minutes"],
    prs: { gateToMergeP50Seconds: 2000 },
    runs: {},
    checkpoints: { openPrCount: 3 },
    thresholds: { gateToMergeP50Minutes: 30 },
  };
  assert.equal(issueTitle(), "[speed] PR pipeline metrics crossed a threshold");
  assert.match(issueBody(speed), /gateToMergeP50Minutes/);
  const calls = [];
  let existing = null;
  const gh = (args, input) => {
    calls.push([args, input]);
    if (args[0] === "api" && args[1].includes("/issues?")) {
      return JSON.stringify(existing ? [existing] : []);
    }
    if (args[1] === "repos/Zain0o/jathleteb/issues" && args.includes("POST")) {
      return JSON.stringify({ number: 55 });
    }
    if (args[1] === "repos/Zain0o/jathleteb/issues") return JSON.stringify({});
    return JSON.stringify({ number: 55 });
  };
  const created = reportThresholds({ repo: "Zain0o/jathleteb", speed, gh });
  assert.deepEqual(created, { action: "created", number: 55 });
  existing = { number: 55, title: issueTitle(), pull_request: undefined };
  const refreshed = reportThresholds({ repo: "Zain0o/jathleteb", speed, gh });
  assert.deepEqual(refreshed, { action: "refreshed", number: 55 });
  assert.ok(calls.some(([args]) => args.includes("PATCH")));
  const none = reportThresholds({
    repo: "Zain0o/jathleteb",
    speed: { thresholdsCrossed: [] },
    gh,
  });
  assert.equal(none.action, "none");
});

test("reader validates and filters a ledger", async () => {
  const { readRepos, render, selectPr } =
    await import("../tools/status-ledger/read.mjs");
  const ledger = {
    ...emptyLedger("Zain0o/Example"),
    updatedAt: "2026-12-16T10:00:00Z",
    main: {
      ...emptyLedger().main,
      sha: shaA,
      ciState: "success",
      openPrCount: 1,
    },
    prs: {
      42: {
        number: 42,
        headSha: shaA,
        title: "docs",
        labels: [],
        type: "docs",
        openedAt: "2026-12-16T09:00:00Z",
        updatedAt: "2026-12-16T10:00:00Z",
        ageSeconds: 60,
        elApproved: false,
        gate: "pass",
        ready: false,
        blockingReason: "awaiting el-approved",
        checks: {},
        requiredChecks: {},
        lastEvent: { id: "x", type: "check", at: "2026-12-16T10:00:00Z" },
      },
    },
  };
  const results = await readRepos(["jathleteb"], {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ledger,
    }),
  });
  assert.equal(results[0].error, null);
  assert.equal(selectPr(results, 42)[0].pr.number, 42);
  const json = JSON.parse(render(results, { pr: 42, json: true }));
  assert.equal(json[0].pr.number, 42);
  assert.match(render(results, { pr: 42 }), /#42 .* docs gate pass/);
});
