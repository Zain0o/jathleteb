import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeJob } from "./ci-profile.mjs";

test("CI timing separates queue/setup/checks/cleanup and ignores skipped steps", () => {
  const at = (seconds) =>
    new Date(Date.UTC(2026, 10, 3, 0, 0, seconds)).toISOString();
  const report = summarizeJob(
    {
      started_at: at(5),
      completed_at: at(40),
      steps: [
        {
          name: "Initialize containers",
          started_at: at(5),
          completed_at: at(6),
          conclusion: "success",
        },
        {
          name: "Install dependencies",
          started_at: at(6),
          completed_at: at(12),
          conclusion: "success",
        },
        {
          name: "Run npm run test:platform",
          started_at: at(12),
          completed_at: at(32),
          conclusion: "success",
        },
        {
          name: "Post checkout",
          started_at: at(32),
          completed_at: at(34),
          conclusion: "success",
        },
        {
          name: "Stop containers",
          started_at: at(34),
          completed_at: at(35),
          conclusion: "success",
        },
        {
          name: "Skipped build",
          started_at: at(34),
          completed_at: at(36),
          conclusion: "skipped",
        },
      ],
    },
    at(0),
  );
  assert.equal(report.queue, 5);
  assert.equal(report.setup, 7);
  assert.equal(report.checks, 20);
  assert.equal(report.cleanup, 3);
  assert.equal(report.elapsed, 35);
  assert.equal(report.other, 5);
  assert.equal(report.steps.length, 5);
});

test("invalid timing evidence cannot produce a plausible performance report", () => {
  assert.throws(() =>
    summarizeJob({ started_at: "invalid", completed_at: "invalid" }, "invalid"),
  );
  assert.throws(() =>
    summarizeJob(
      {
        started_at: "2026-11-03T00:00:10Z",
        completed_at: "2026-11-03T00:00:01Z",
      },
      "2026-11-03T00:00:00Z",
    ),
  );
});
