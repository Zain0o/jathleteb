// Pure gate aggregator (lead-kit #115). PR facts in, decision out. No network, filesystem or clock.
// Facts:
//   {
//     mode: 'shadow' | 'enforce',
//     action: 'opened' | 'synchronize' | ...,
//     currentHeadSha?: string,        // set when the PR head is re-read mid-run
//     pr: { number, headSha, labels, changedFiles, author, draft },
//     checks: [{ name, state, sha, source? }],  // check runs and commit statuses combined
//     statuses?: [...],                         // optional extra commit statuses
//     labelEvents?: [{ label, actor, at }],     // used to validate ai-review-waived by owner
//     waiverByOwner?: boolean,                  // explicit override from fetched label events
//     owner?: string,
//   }
import {
  checkCandidates,
  classify,
  normalizeGateConfig,
  normalizePath,
} from "./classify.mjs";

const OWNER = "Zain0o";
const MAX_DESCRIPTION = 140;
const REVIEWER_CHECKS = new Set([
  "review/tests",
  "review/design",
  "review/deps",
]);
const PASS_STATES = new Set(["success", "skipped", "neutral"]);
const FAIL_STATES = new Set([
  "failure",
  "error",
  "cancelled",
  "timed_out",
  "action_required",
]);

export function normalizeCheckState(value) {
  const state = String(value || "").toLowerCase();
  if (PASS_STATES.has(state)) return "success";
  if (FAIL_STATES.has(state)) return "failure";
  if (
    [
      "pending",
      "queued",
      "in_progress",
      "waiting",
      "expected",
      "requested",
      "",
    ].includes(state)
  )
    return "pending";
  return "pending";
}

function normalizeCheckRun(run) {
  const raw =
    run.status && run.status !== "completed"
      ? "pending"
      : run.conclusion != null
        ? run.conclusion
        : run.state;
  return {
    name: String(run.name || run.context || ""),
    state: normalizeCheckState(raw),
    sha: String(run.head_sha || run.sha || ""),
    source:
      run.source ||
      (run.conclusion !== undefined || run.status !== undefined
        ? "check_run"
        : "status"),
  };
}

export function normalizeFacts(facts) {
  const all = [];
  for (const item of facts.checks || []) {
    if (item && (item.name || item.context)) all.push(normalizeCheckRun(item));
  }
  for (const item of facts.statuses || []) {
    if (item && (item.name || item.context || item.state))
      all.push(
        normalizeCheckRun({
          ...item,
          name: item.name || item.context,
          conclusion: item.state,
          source: "status",
        }),
      );
  }
  for (const item of facts.checkRuns || []) {
    if (item && item.name) all.push(normalizeCheckRun(item));
  }
  return all.filter((item) => item.name);
}

function labelNames(pr) {
  return Array.isArray(pr.labels) ? pr.labels.map(String) : [];
}

function waiverOwner(facts) {
  const owner = facts.owner || OWNER;
  const labels = labelNames(facts.pr || {});
  if (!labels.includes("ai-review-waived")) return false;
  if (typeof facts.waiverByOwner === "boolean") return facts.waiverByOwner;
  const events = Array.isArray(facts.labelEvents) ? facts.labelEvents : [];
  const waiverEvents = events
    .filter(
      (event) =>
        event &&
        (event.label === "ai-review-waived" ||
          event.name === "ai-review-waived"),
    )
    .sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
  if (!waiverEvents.length) return false;
  const latest = waiverEvents[waiverEvents.length - 1];
  const action = latest.action || "labeled";
  return action === "labeled" && (latest.actor || latest.login) === owner;
}

function observedFor(required, gate, checks, headSha, waivedByOwner) {
  if (required === "review-ai" && waivedByOwner) {
    return { state: "success", sha: headSha, waived: true };
  }
  const candidates = checkCandidates(required, gate);
  let fallback = null;
  for (const candidate of candidates) {
    let chosen = null;
    for (const check of checks) {
      if (check.name !== candidate || check.sha !== headSha) continue;
      chosen = check; // later observations win (fixtures are chronological; API arrays are collapsed before this)
    }
    if (chosen) {
      if (candidate === required) return chosen;
      if (!fallback) fallback = { ...chosen, via: candidate };
    }
  }
  return fallback;
}

export function aggregate(facts, gateConfig) {
  const gate = normalizeGateConfig(gateConfig);
  const pr = facts.pr || {};
  const headSha = String(pr.headSha || facts.headSha || "");
  const labels = labelNames(pr);
  const files = (pr.changedFiles || facts.changedFiles || [])
    .map(normalizePath)
    .filter(Boolean);
  const classification = classify(files, gate);
  const waivedByOwner = waiverOwner(facts);
  const checks = normalizeFacts(facts);

  if (
    facts.currentHeadSha &&
    headSha &&
    String(facts.currentHeadSha) !== headSha
  ) {
    return {
      action: "skip",
      reason: "head moved mid-run",
      headSha,
      currentHeadSha: String(facts.currentHeadSha),
      state: "pending",
      status: null,
      description: "",
      types: classification.types,
      requiredChecks: {},
      pendingReviewerChecks: [],
      labels: {
        addElApproved: false,
        removeElApproved: false,
        touchLabels: false,
      },
      agreesWithManual: null,
    };
  }

  const requiredChecks = {};
  const failing = [];
  const missing = [];
  for (const name of classification.requiredChecks) {
    const observed = observedFor(name, gate, checks, headSha, waivedByOwner);
    const state = observed
      ? observed.state === "success"
        ? "success"
        : observed.state === "failure"
          ? "failure"
          : "pending"
      : "missing";
    requiredChecks[name] = { state, sha: observed ? observed.sha : null };
    if (state === "failure") failing.push(name);
    else if (state !== "success") missing.push(name);
  }

  let state;
  let description;
  if (failing.length) {
    state = "failure";
    description = "FAIL: " + failing.join(", ") + " failed";
  } else if (missing.length) {
    state = "pending";
    const reviewer = missing.filter((name) => REVIEWER_CHECKS.has(name));
    const other = missing.filter((name) => !REVIEWER_CHECKS.has(name));
    const parts = [];
    if (other.length) parts.push("awaiting " + other.join(", "));
    if (reviewer.length) parts.push("awaiting reviewer " + reviewer.join(", "));
    description = "HOLD: " + parts.join("; ");
  } else {
    state = "success";
    description =
      "PASS: all required checks green for " +
      (classification.types.join("+") || "default");
  }
  description = description.slice(0, MAX_DESCRIPTION);

  const pendingReviewerChecks = [];
  for (const name of classification.requiredChecks) {
    if (!REVIEWER_CHECKS.has(name)) continue;
    if (requiredChecks[name].state !== "missing") continue;
    pendingReviewerChecks.push({
      context: name,
      state: "pending",
      description: "HOLD: awaiting reviewer",
    });
  }

  const mode = facts.mode === "enforce" ? "enforce" : "shadow";
  const hasApproval = labels.includes("el-approved");
  const headMoved =
    facts.action === "synchronize" ||
    (facts.previousHeadSha && headSha && facts.previousHeadSha !== headSha);
  const addElApproved =
    mode === "enforce" && state === "success" && !hasApproval;
  const removeElApproved =
    mode === "enforce" &&
    hasApproval &&
    (headMoved || (state !== "success" && facts.action !== "labeled"));

  return {
    action: "post",
    mode,
    state,
    status: state,
    description,
    types: classification.types,
    requiredChecks,
    pendingReviewerChecks,
    labels: {
      addElApproved,
      removeElApproved,
      touchLabels: mode === "enforce" && (addElApproved || removeElApproved),
    },
    agreesWithManual: hasApproval ? state === "success" : null,
  };
}

export function isDependabot(facts) {
  const pr = facts.pr || {};
  const author = String(pr.author || "").toLowerCase();
  const branch = String(pr.headRefName || "");
  return author.includes("dependabot") || branch.startsWith("dependabot/");
}
