#!/usr/bin/env node
// Tool Router Action runner (lead-kit #116). Issues mode writes/refreshes the ## Tools block between
// markers (idempotent, issues write only). PR check mode creates or updates a neutral advisory
// route/tools check run from the read-only recorder artifact (no PR code checked out).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderToolsBlock, route, upsertToolsBlock } from "./router.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const SNAPSHOT_FILE = path.join(ROOT, ".agents/tools-routing.json");
const SNAPSHOT = JSON.parse(readFileSync(SNAPSHOT_FILE, "utf8"));

function arg(argv, name, fallback = null) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
}

function defaultGh(args, input = null) {
  const full = input == null ? args : [...args, "--input", "-"];
  return execFileSync("gh", full, {
    encoding: "utf8",
    input: input == null ? undefined : input,
    timeout: 30e3,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, GH_PAGER: "cat" },
  });
}

function parseJson(text) {
  const trimmed = String(text || "").trim();
  return trimmed ? JSON.parse(trimmed) : null;
}

export function issueUpdate(event, snapshot = SNAPSHOT) {
  const issue = event.issue || {};
  const body = issue.body || "";
  const result = route(
    {
      kind: "issue",
      title: issue.title || "",
      body,
      labels: (issue.labels || []).map((label) => label.name || label),
      files: [],
    },
    snapshot,
  );
  const nextBody = upsertToolsBlock(body, result);
  return {
    route: result,
    changed: nextBody !== body,
    body: nextBody,
    block: renderToolsBlock(result),
  };
}

export function runIssue(argv, { gh = defaultGh, env = process.env } = {}) {
  const eventFile = arg(argv, "--event-file", env.GITHUB_EVENT_PATH);
  const event = JSON.parse(readFileSync(eventFile, "utf8"));
  const issue = event.issue || {};
  const number = issue.number;
  const repo = arg(argv, "--repo", env.GITHUB_REPOSITORY);
  const update = issueUpdate(event);
  if (!update.changed) {
    console.log(
      JSON.stringify({
        action: "none",
        issue: number,
        reason: "Tools block already current",
      }),
    );
    return { action: "none", issue: number };
  }
  gh(
    [
      "api",
      `repos/${repo}/issues/${number}`,
      "--method",
      "PATCH",
      "--input",
      "-",
      "--silent",
    ],
    JSON.stringify({ body: update.body }),
  );
  console.log(
    JSON.stringify({
      action: "updated",
      issue: number,
      taskTypes: update.route.taskTypes,
      tools: update.route.toolIds,
    }),
  );
  return { action: "updated", issue: number, update };
}

export function validatePrArtifact(data) {
  if (!data || typeof data !== "object")
    throw new Error("PR recorder artifact is not an object");
  const number = Number(data.pr || data.number);
  const headSha = String(data.headSha || data.head_sha || "");
  if (!Number.isInteger(number) || number < 1)
    throw new Error("artifact pr number is invalid");
  if (!/^[0-9a-f]{7,64}$/i.test(headSha))
    throw new Error("artifact head SHA is invalid");
  return {
    pr: number,
    headSha,
    title: typeof data.title === "string" ? data.title : "",
    body: typeof data.body === "string" ? data.body : "",
    labels: Array.isArray(data.labels)
      ? data.labels.filter((l) => typeof l === "string")
      : [],
    files: Array.isArray(data.files)
      ? data.files.filter((f) => typeof f === "string")
      : [],
  };
}

export function checkPayload(artifact, snapshot = SNAPSHOT) {
  const result = route(
    {
      kind: "pr",
      title: artifact.title,
      body: artifact.body,
      labels: artifact.labels,
      files: artifact.files,
    },
    snapshot,
  );
  const summary = renderToolsBlock(result);
  return {
    name: "route/tools",
    head_sha: artifact.headSha,
    status: "completed",
    conclusion: "neutral",
    output: {
      title: "Tool routing (advisory)",
      summary:
        summary.length > 65000 ? summary.slice(0, 64900) + "\n..." : summary,
    },
  };
}

export function runPrCheck(argv, { gh = defaultGh, env = process.env } = {}) {
  const repo = arg(argv, "--repo", env.GITHUB_REPOSITORY);
  const artifactArg = arg(argv, "--artifact");
  const artifactPath =
    artifactArg && existsSync(artifactArg)
      ? artifactArg
      : artifactArg && existsSync(path.join(artifactArg, "event.json"))
        ? path.join(artifactArg, "event.json")
        : null;
  if (!artifactPath) throw new Error("PR tools artifact is missing");
  const artifact = validatePrArtifact(
    JSON.parse(readFileSync(artifactPath, "utf8")),
  );
  const payload = checkPayload(artifact);
  const existingRaw = gh([
    "api",
    `repos/${repo}/commits/${artifact.headSha}/check-runs?check_name=route%2Ftools&per_page=100`,
  ]);
  const existing = parseJson(existingRaw);
  const prior = ((existing && existing.check_runs) || []).find(
    (run) => run.name === "route/tools" && run.head_sha === artifact.headSha,
  );
  if (
    prior &&
    prior.status === "completed" &&
    prior.output &&
    prior.output.summary === payload.output.summary
  ) {
    console.log(
      JSON.stringify({
        action: "none",
        pr: artifact.pr,
        checkRunId: prior.id,
        sha: artifact.headSha,
      }),
    );
    return { action: "none", checkRunId: prior.id };
  }
  let result;
  if (prior) {
    result = parseJson(
      gh(
        [
          "api",
          `repos/${repo}/check-runs/${prior.id}`,
          "--method",
          "PATCH",
          "--input",
          "-",
        ],
        JSON.stringify({
          status: "completed",
          conclusion: "neutral",
          output: payload.output,
        }),
      ),
    );
  } else {
    result = parseJson(
      gh(
        ["api", `repos/${repo}/check-runs`, "--method", "POST", "--input", "-"],
        JSON.stringify(payload),
      ),
    );
  }
  console.log(
    JSON.stringify({
      action: prior ? "updated" : "created",
      pr: artifact.pr,
      checkRunId: result && result.id,
      sha: artifact.headSha,
    }),
  );
  return {
    action: prior ? "updated" : "created",
    checkRunId: result && result.id,
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const mode = process.argv[2];
    const argv = process.argv.slice(3);
    if (mode === "issue") runIssue(argv);
    else if (mode === "pr-check") runPrCheck(argv);
    else throw new Error("usage: run.mjs issue|pr-check ...");
  } catch (error) {
    console.error(
      "tool-router: " +
        String((error && error.message) || error).split("\n")[0],
    );
    process.exitCode = 1;
  }
}
