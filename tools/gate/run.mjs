#!/usr/bin/env node
// Trusted gate runner (lead-kit #115): reads PR facts (base-branch code only), calls the pure
// aggregate(), posts gate/ready and pending reviewer statuses, and in enforce mode adds or removes
// el-approved. Shadow mode (the default) never touches labels. No PR code is checked out.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { aggregate, isDependabot } from "./aggregate.mjs";
import { normalizeGateConfig } from "./classify.mjs";

const OWNER = "Zain0o";
const PASS_STATES = new Set(["success", "skipped", "neutral"]);

function arg(argv, name, fallback = null) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
}

export function githubApi(args, { gh = defaultGh, input = null } = {}) {
  return gh(args, input);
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

function apiGet(api, endpoint) {
  return parseJson(
    api(["api", endpoint, "-H", "Accept: application/vnd.github+json"]),
  );
}

function apiPaginate(api, endpoint) {
  const sep = endpoint.includes("?") ? "&" : "?";
  const out = api([
    "api",
    "--paginate",
    "--slurp",
    `${endpoint}${sep}per_page=100`,
  ]);
  const pages = parseJson(out);
  return (Array.isArray(pages) ? pages : [pages]).flat();
}

function validateArtifact(data) {
  if (!data || typeof data !== "object")
    throw new Error("PR recorder artifact is not an object");
  const pr = data.pr || data;
  const number = Number(pr.number);
  const headSha = String(pr.headSha || pr.head_sha || "");
  if (!Number.isInteger(number) || number < 1)
    throw new Error("artifact pr.number is invalid");
  if (!/^[0-9a-f]{7,64}$/i.test(headSha))
    throw new Error("artifact head SHA is invalid");
  const labels = Array.isArray(pr.labels)
    ? pr.labels.filter((l) => typeof l === "string")
    : [];
  const changedFiles = Array.isArray(pr.changedFiles || pr.changed_files)
    ? (pr.changedFiles || pr.changed_files).filter((f) => typeof f === "string")
    : [];
  return {
    action: typeof data.action === "string" ? data.action : "opened",
    pr: {
      number,
      headSha,
      baseSha: typeof pr.baseSha === "string" ? pr.baseSha : null,
      title: typeof pr.title === "string" ? pr.title : "",
      labels,
      changedFiles,
      author: typeof pr.author === "string" ? pr.author : "",
      draft: pr.draft === true,
    },
  };
}

export function fetchPrFacts(api, repo, number) {
  const pull = apiGet(api, `repos/${repo}/pulls/${number}`);
  if (!pull || !pull.number)
    throw new Error("pull request not found: " + repo + "#" + number);
  const files = apiPaginate(api, `repos/${repo}/pulls/${number}/files`).map(
    (f) => f.filename,
  );
  const headSha = pull.head.sha;
  const checkRuns = [];
  const runPages = apiPaginate(
    api,
    `repos/${repo}/commits/${headSha}/check-runs`,
  );
  for (const page of runPages) {
    const runs = Array.isArray(page) ? page : page.check_runs || [];
    for (const run of runs) {
      checkRuns.push({
        name: run.name,
        state: run.status === "completed" ? run.conclusion : run.status,
        sha: run.head_sha,
        source: "check_run",
      });
    }
  }
  const statuses = [];
  for (const status of apiPaginate(
    api,
    `repos/${repo}/commits/${headSha}/statuses`,
  )) {
    statuses.push({
      name: status.context,
      state: status.state,
      sha: headSha,
      at: status.created_at,
      description: status.description || "",
      source: "status",
    });
  }
  // Keep the newest status per context (API returns newest first).
  const latestStatuses = [];
  const seen = new Set();
  for (const status of statuses) {
    if (seen.has(status.name)) continue;
    seen.add(status.name);
    latestStatuses.push(status);
  }
  const labelEvents = [];
  for (const event of apiPaginate(
    api,
    `repos/${repo}/issues/${number}/events`,
  )) {
    if (event.event === "labeled" || event.event === "unlabeled") {
      labelEvents.push({
        label: event.label && event.label.name,
        action: event.event,
        actor: event.actor && event.actor.login,
        at: event.created_at,
      });
    }
  }
  return {
    pr: {
      number: pull.number,
      headSha,
      baseSha: pull.base && pull.base.sha,
      title: pull.title || "",
      labels: (pull.labels || []).map((label) => label.name || label),
      changedFiles: files,
      author: pull.user && pull.user.login,
      headRefName: pull.head && pull.head.ref,
      draft: pull.draft === true,
    },
    checks: [...checkRuns],
    statuses: latestStatuses,
    labelEvents,
    action: pull.state === "open" ? undefined : "closed",
  };
}

export function modeFromEnv(env = process.env) {
  return String(env.GATE_MODE || "shadow")
    .trim()
    .toLowerCase() === "enforce"
    ? "enforce"
    : "shadow";
}

export function decideForFacts(
  api,
  repo,
  facts,
  gateConfig,
  { mode, dryRun = false, prUrl = null, gh = defaultGh } = {},
) {
  const pr = facts.pr;
  const currentFacts = fetchPrFacts(api, repo, pr.number);
  const decision = aggregate(
    {
      mode,
      action: facts.action,
      currentHeadSha: currentFacts.pr.headSha,
      pr: {
        ...currentFacts.pr,
        // facts from an artifact carry the action's head SHA; currentFacts is the mid-run re-read.
        headSha: pr.headSha,
      },
      checks: currentFacts.checks,
      statuses: currentFacts.statuses,
      labelEvents: currentFacts.labelEvents,
      owner: OWNER,
      previousHeadSha: facts.previousHeadSha || null,
    },
    gateConfig,
  );
  if (decision.action === "skip" || dryRun)
    return { decision, posted: [], labelsTouched: [] };

  const posted = [];
  const statusFor = (sha, context) =>
    (currentFacts.statuses || []).find(
      (s) => s.name === context && s.sha === sha,
    ) || null;
  // Existing latest statuses are newest-first from the API; compare against the posted description where available.
  const postStatus = (sha, context, state, description) => {
    const existing = statusFor(sha, context);
    if (
      existing &&
      existing.state === state &&
      existing.description === description
    )
      return;
    if (
      existing &&
      existing.state === state &&
      state === "pending" &&
      context !== "gate/ready"
    )
      return;
    api(
      [
        "api",
        `repos/${repo}/statuses/${sha}`,
        "--method",
        "POST",
        "--input",
        "-",
        "--silent",
      ],
      JSON.stringify({
        state,
        context,
        description: String(description).slice(0, 140),
        target_url:
          prUrl || "https://github.com/" + repo + "/pull/" + pr.number,
      }),
    );
    posted.push({ sha, context, state, description });
  };
  for (const item of decision.pendingReviewerChecks) {
    postStatus(pr.headSha, item.context, item.state, item.description);
  }
  if (decision.status) {
    postStatus(pr.headSha, "gate/ready", decision.status, decision.description);
  }
  const labelsTouched = [];
  if (decision.mode === "enforce") {
    if (decision.labels.removeElApproved && pr.labels.includes("el-approved")) {
      api([
        "api",
        `repos/${repo}/issues/${pr.number}/labels/el-approved`,
        "--method",
        "DELETE",
        "--silent",
      ]);
      labelsTouched.push("removed el-approved");
    }
    if (decision.labels.addElApproved && !pr.labels.includes("el-approved")) {
      api(
        [
          "api",
          `repos/${repo}/issues/${pr.number}/labels`,
          "--method",
          "POST",
          "--input",
          "-",
          "--silent",
        ],
        JSON.stringify({ labels: ["el-approved"] }),
      );
      labelsTouched.push("added el-approved");
    }
  }
  return { decision, posted, labelsTouched };
}

function fetchOpenPrForSha(api, repo, sha) {
  const pulls = apiPaginate(api, `repos/${repo}/commits/${sha}/pulls`);
  const open = pulls.find(
    (p) => p.state === "open" && p.head && p.head.sha === sha,
  );
  return open ? open.number : null;
}

export function resolveEventFacts(api, argv, env) {
  const repo = arg(argv, "--repo", env.GITHUB_REPOSITORY);
  const eventName = arg(argv, "--event-name", env.GITHUB_EVENT_NAME);
  const eventFile = arg(argv, "--event-file", env.GITHUB_EVENT_PATH);
  const artifactDir = arg(argv, "--artifact-dir", null);
  const prArg = arg(argv, "--pr", null);

  if (prArg) {
    const facts = fetchPrFacts(api, repo, Number(prArg));
    facts.action = arg(argv, "--action", "opened");
    return { repo, facts };
  }
  const payload =
    eventFile && existsSync(eventFile)
      ? JSON.parse(readFileSync(eventFile, "utf8"))
      : {};
  if (eventName === "workflow_run") {
    const wr = payload.workflow_run || {};
    if (wr.name === "PR gate signal") {
      const file = artifactDir ? path.join(artifactDir, "event.json") : null;
      if (!file || !existsSync(file))
        throw new Error("PR gate signal artifact is missing");
      const artifact = validateArtifact(JSON.parse(readFileSync(file, "utf8")));
      const current = fetchPrFacts(api, repo, artifact.pr.number);
      return {
        repo,
        facts: {
          ...current,
          // Keep the action's head SHA so a mid-run head move is detected and skipped.
          pr: { ...current.pr, headSha: artifact.pr.headSha },
          action: artifact.action,
          artifactPr: artifact.pr,
        },
      };
    }
    const prInfo = Array.isArray(wr.pull_requests) && wr.pull_requests[0];
    if (!prInfo || !Number.isInteger(prInfo.number))
      return { repo, facts: null };
    const facts = fetchPrFacts(api, repo, prInfo.number);
    facts.action = wr.event === "pull_request" ? "workflow" : undefined;
    return { repo, facts };
  }
  if (eventName === "status") {
    const context = String(payload.context || payload.name || "");
    if (context === "gate/ready") return { repo, facts: null };
    const sha = String(payload.sha || "");
    if (!/^[0-9a-f]{7,64}$/i.test(sha)) return { repo, facts: null };
    const number = fetchOpenPrForSha(api, repo, sha);
    if (!number) return { repo, facts: null };
    const facts = fetchPrFacts(api, repo, number);
    facts.action = "status";
    return { repo, facts };
  }
  return { repo, facts: null };
}

function writeStepSummary(text, env = process.env) {
  if (!env.GITHUB_STEP_SUMMARY) return;
  try {
    mkdirSync(path.dirname(env.GITHUB_STEP_SUMMARY), { recursive: true });
    writeFileSync(env.GITHUB_STEP_SUMMARY, text + "\n", { flag: "a" });
  } catch {
    // Step summary is advisory only.
  }
}

export function runGate(argv, deps = {}) {
  const env = deps.env || process.env;
  const gh = deps.gh || defaultGh;
  const api = (args, input) => gh(args, input);
  const repo = arg(argv, "--repo", env.GITHUB_REPOSITORY);
  const gateFile = arg(argv, "--gate", ".agents/gate.json");
  const gateConfig = normalizeGateConfig(
    JSON.parse(readFileSync(gateFile, "utf8")),
  );
  const mode = arg(argv, "--mode", modeFromEnv(env));
  const dryRun = argv.includes("--dry-run");
  const resolved = resolveEventFacts(api, argv, env);
  if (!resolved.facts) {
    console.log(
      JSON.stringify({
        gate: "gate/ready",
        action: "skip",
        reason: "no pull request facts for this event",
      }),
    );
    return { skipped: true };
  }
  const facts = resolved.facts;
  const prUrl =
    "https://github.com/" + resolved.repo + "/pull/" + facts.pr.number;
  const result = decideForFacts(api, resolved.repo, facts, gateConfig, {
    mode,
    dryRun,
    prUrl,
    gh: api,
  });
  const summary = {
    gate: "gate/ready",
    repo: resolved.repo,
    pr: facts.pr.number,
    headSha: facts.pr.headSha,
    mode,
    dryRun,
    ...result.decision,
    posted: result.posted,
    labelsTouched: result.labelsTouched,
  };
  console.log(JSON.stringify(summary));
  writeStepSummary(
    "### gate/ready " +
      (result.decision.description || result.decision.reason || "") +
      "\n\n" +
      "```json\n" +
      JSON.stringify(summary, null, 2) +
      "\n```",
    env,
  );
  return summary;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    runGate(process.argv.slice(2));
  } catch (error) {
    console.error(
      "gate: " + String((error && error.message) || error).split("\n")[0],
    );
    process.exitCode = 1;
  }
}
