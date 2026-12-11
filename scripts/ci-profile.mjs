import { execFileSync, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const seconds = (start, end) => {
  const value = (Date.parse(end) - Date.parse(start)) / 1000;
  if (!Number.isFinite(value) || value < 0)
    throw new Error("Invalid CI timestamps.");
  return value;
};
export function summarizeJob(job, createdAt) {
  const totals = {
    queue: seconds(createdAt, job.started_at),
    setup: 0,
    checks: 0,
    cleanup: 0,
    elapsed: seconds(job.started_at, job.completed_at),
  };
  const steps = [];
  for (const step of job.steps ?? []) {
    if (
      step.status === "skipped" ||
      step.conclusion === "skipped" ||
      !step.started_at ||
      !step.completed_at
    )
      continue;
    const duration = seconds(step.started_at, step.completed_at);
    const category = /^(Post |Complete job|Stop containers)/.test(step.name)
      ? "cleanup"
      : /Set up job|Initialize containers|actions\/checkout|actions\/setup-node|Install dependencies|Run npm ci/.test(
            step.name,
          )
        ? "setup"
        : "checks";
    totals[category] += duration;
    steps.push({
      name: step.name,
      seconds: duration,
      conclusion: step.conclusion,
    });
  }
  return {
    ...totals,
    other: Math.max(
      0,
      totals.elapsed - totals.setup - totals.checks - totals.cleanup,
    ),
    steps,
  };
}
const quantile = (values, fraction) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
};
export async function profileCi(limit = 20) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 150)
    throw new Error("Use a run count between 1 and 150.");
  const gh = (args) =>
    JSON.parse(
      execFileSync("gh", args, {
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      }),
    );
  const repo = gh(["repo", "view", "--json", "nameWithOwner"]).nameWithOwner;
  const runs = gh([
    "run",
    "list",
    "--workflow",
    "quality.yml",
    "--limit",
    String(limit),
    "--json",
    "databaseId,createdAt,status,conclusion,event,headSha",
  ]);
  const rows = [];
  // Bound API pressure. Commands are argument arrays, with no shell interpolation.
  for (let i = 0; i < runs.length; i += 4) {
    const batch = runs
      .slice(i, i + 4)
      .filter(
        (run) => run.status === "completed" && run.conclusion === "success",
      );
    const results = await Promise.all(
      batch.map(async (run) => {
        const payload = await new Promise((resolveResult, reject) => {
          execFile(
            "gh",
            [
              "api",
              `repos/${repo}/actions/runs/${run.databaseId}/jobs?per_page=100`,
            ],
            { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
            (error, stdout) => {
              if (error) return reject(error);
              try {
                resolveResult(JSON.parse(stdout));
              } catch (cause) {
                reject(cause);
              }
            },
          );
        });
        const job = payload.jobs.find(
          (job) => job.name === "build" && job.conclusion === "success",
        );
        if (!job) return null;
        return {
          runId: run.databaseId,
          event: run.event,
          sha: run.headSha,
          ...summarizeJob(job, run.createdAt),
        };
      }),
    );
    rows.push(...results.filter(Boolean));
  }
  if (!rows.length)
    throw new Error(
      "No successful completed build jobs found; no timing claim can be made.",
    );
  return {
    repository: repo,
    observedAt: new Date().toISOString(),
    requestedRuns: limit,
    sampledRuns: runs.length,
    successfulJobs: rows.length,
    percentiles: Object.fromEntries(
      ["queue", "setup", "checks", "cleanup", "other", "elapsed"].map((key) => [
        key,
        {
          median: quantile(
            rows.map((row) => row[key]),
            0.5,
          ),
          p95: quantile(
            rows.map((row) => row[key]),
            0.95,
          ),
        },
      ]),
    ),
    rows,
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    console.log(
      JSON.stringify(await profileCi(Number(process.argv[2] ?? 20)), null, 2),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
