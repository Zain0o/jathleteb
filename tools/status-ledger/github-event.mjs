#!/usr/bin/env node
// Normalise a GitHub Actions event (workflow_run, status, deployment_status, push) into one status-ledger event.
//   node tools/status-ledger/github-event.mjs --out <event.json> [--event-name <name>] [--event-file <path>] [--artifact <path>]
// When --artifact is given, the trusted workflow_run job uses the read-only PR recorder's JSON as data (validated by the writer).
// GH_TOKEN (optional) lets workflow_run fetch the run's jobs so per-check states carry the job names; set STATUS_LEDGER_JOBS=0 to skip.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  normalizeCheckState,
  normalizeDeployState,
  validateEvent,
} from "./lib.mjs";

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
}

function isoOrNow(v) {
  if (typeof v === "string" && Number.isFinite(Date.parse(v)))
    return new Date(v).toISOString().replace(/\.\d+Z$/, "Z");
  return new Date().toISOString().replace(/\.\d+Z$/, "Z");
}

function fetchJobs(repo, runId, env) {
  if (env.STATUS_LEDGER_JOBS === "0" || !env.GH_TOKEN || !repo || !runId)
    return [];
  try {
    const out = execFileSync(
      "gh",
      [
        "api",
        "repos/" + repo + "/actions/runs/" + runId + "/jobs?per_page=100",
      ],
      {
        encoding: "utf8",
        env,
        timeout: 15e3,
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    const data = JSON.parse(out);
    return (data.jobs || [])
      .map((j) => ({
        name: String(j.name || ""),
        state: normalizeCheckState(
          j.status === "completed" ? j.conclusion : j.status,
        ),
        sha: /^[0-9a-f]{7,64}$/i.test(String(j.head_sha || ""))
          ? j.head_sha
          : undefined,
      }))
      .filter((j) => j.name);
  } catch {
    return [];
  }
}

export function normalizeGithubEvent({
  eventName,
  payload,
  defaultBranch = "main",
  repo = "",
  env = process.env,
  now = null,
}) {
  const at = now || new Date().toISOString().replace(/\.\d+Z$/, "Z");
  if (eventName === "workflow_run") {
    const wr = payload.workflow_run || {};
    const runId = wr.id;
    const attempt = wr.run_attempt || 1;
    const conclusion = wr.conclusion || wr.status || "in_progress";
    const prs = Array.isArray(wr.pull_requests) ? wr.pull_requests : [];
    const pr = prs.length ? prs[0].number : undefined;
    const main =
      wr.head_branch === defaultBranch && wr.event !== "pull_request";
    const jobs = fetchJobs(
      repo || (payload.repository && payload.repository.full_name) || "",
      runId,
      env,
    );
    const event = {
      id: "workflow_run:" + runId + ":" + attempt + ":" + conclusion,
      type: "check",
      at: isoOrNow(wr.updated_at || wr.created_at || at),
      workflow: String(wr.name || "workflow"),
      check: {
        name: String(wr.name || "workflow"),
        state: normalizeCheckState(conclusion),
        sha: String(wr.head_sha || ""),
        ...(Number.isInteger(pr) ? { pr } : {}),
        ...(main ? { main: true } : {}),
        ...(jobs.length ? { jobs } : {}),
      },
      run: {
        id: runId != null ? String(runId) : null,
        attempt,
        workflow: String(wr.name || "workflow"),
        event: wr.event || null,
        conclusion,
        headSha: String(wr.head_sha || ""),
        headBranch: wr.head_branch || null,
        createdAt: wr.created_at || null,
        runStartedAt: wr.run_started_at || null,
        updatedAt: wr.updated_at || null,
      },
    };
    return event;
  }
  if (eventName === "status") {
    const sha = String(payload.sha || "");
    const context = String(payload.context || payload.name || "status");
    return {
      id:
        "status:" +
        sha +
        ":" +
        context +
        ":" +
        String(payload.state || "") +
        ":" +
        String(payload.id || ""),
      type: "check",
      at: isoOrNow(payload.created_at || at),
      check: { name: context, state: normalizeCheckState(payload.state), sha },
    };
  }
  if (eventName === "deployment_status") {
    const ds = payload.deployment_status || {};
    const dep = payload.deployment || {};
    const environment = String(ds.environment || dep.environment || "");
    const state = normalizeDeployState(ds.state);
    return {
      id:
        "deployment_status:" +
        String(dep.id || "") +
        ":" +
        environment +
        ":" +
        String(ds.state || ""),
      type: "deploy",
      at: isoOrNow(ds.created_at || ds.updated_at || at),
      environment,
      state: state === "unknown" ? "pending" : state,
      sha: String(dep.sha || ""),
      deploymentId: dep.id != null ? String(dep.id) : null,
    };
  }
  if (eventName === "push") {
    const ref = String(payload.ref || "");
    const sha = String(
      payload.after || (payload.head_commit && payload.head_commit.id) || "",
    );
    if (ref !== "refs/heads/" + defaultBranch) {
      throw new Error(
        "push is not to " + defaultBranch + " (" + ref + "); ignoring",
      );
    }
    return {
      id: "push:" + sha,
      type: "push",
      at: isoOrNow(
        (payload.head_commit && payload.head_commit.timestamp) || at,
      ),
      sha,
      ref,
    };
  }
  throw new Error("unsupported event name: " + eventName);
}

function main(argv) {
  const env = process.env;
  const eventName = arg(argv, "--event-name") || env.GITHUB_EVENT_NAME;
  const out = arg(argv, "--out");
  const artifact = arg(argv, "--artifact");
  const eventFile = arg(argv, "--event-file") || env.GITHUB_EVENT_PATH;
  if (!out) throw new Error("--out is required");
  let event;
  if (artifact) {
    event = JSON.parse(fs.readFileSync(artifact, "utf8"));
    if (!event || event.type !== "pull_request")
      throw new Error("PR recorder artifact must be a pull_request event");
  } else {
    const payload = JSON.parse(fs.readFileSync(eventFile, "utf8"));
    const repo = payload.repository
      ? payload.repository.full_name
      : env.GITHUB_REPOSITORY;
    event = normalizeGithubEvent({
      eventName,
      payload,
      defaultBranch: env.DEFAULT_BRANCH || "main",
      repo,
      env,
    });
  }
  const errs = validateEvent(event);
  if (errs.length)
    throw new Error("normalised event is invalid: " + errs.join("; "));
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(event) + "\n");
  console.log(JSON.stringify({ eventId: event.id, type: event.type }));
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error("status-ledger event: " + e.message);
    process.exitCode = 1;
  }
}
