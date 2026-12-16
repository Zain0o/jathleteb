// Status ledger core (lead-kit #114). Pure functions: no network, no filesystem, no clock.
import {
  classify as classifyFiles,
  checkCandidates,
} from "../gate/classify.mjs";
// One ledger per repo on the orphan `ledger` branch: status/ledger.json, status/events.jsonl, status/metrics.jsonl.
// Events replay in arrival order into the ledger. An event id is applied once; replaying it is a no-op.
export const SCHEMA_VERSION = 1;
export const EVENT_TYPES = ["pull_request", "check", "push", "deploy", "qa"];
export const CHECK_STATES = [
  "success",
  "failure",
  "pending",
  "error",
  "skipped",
  "cancelled",
  "missing",
];
export const DEPLOY_STATES = [
  "success",
  "failure",
  "pending",
  "inactive",
  "unknown",
];
export const QA_VERDICTS = ["pass", "fail", "pending", "none"];
export const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
export const SHA = /^[0-9a-f]{7,64}$/i;

export const DEFAULT_GATE = {
  defaultType: "code",
  types: {
    ui: ["CI", "review-static", "review-ai", "guards", "review/design"],
    code: ["CI", "review-static", "review-ai", "guards"],
    docs: ["guards"],
    ci: ["CI", "guards", "review/tests", "actionlint", "zizmor"],
    deps: ["CI", "review-static", "review/deps"],
  },
  paths: {
    ui: [
      "**/*.tsx",
      "**/*.jsx",
      "**/*.css",
      "**/*.html",
      "apps/**/page.*",
      "apps/**/components/**",
      "src/components/**",
    ],
    docs: ["**/*.md", "docs/**"],
    ci: [".github/**", "scripts/harness/**"],
    deps: [
      "package.json",
      "package-lock.json",
      "**/package.json",
      "**/package-lock.json",
      "**/yarn.lock",
      "**/pnpm-lock.yaml",
    ],
  },
};

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));
const strings = (v) =>
  Array.isArray(v)
    ? v.filter((x) => typeof x === "string" && x.length > 0)
    : [];

export function normalizeGateConfig(raw) {
  const out = clone(DEFAULT_GATE);
  out.guards = [];
  out.checkAliases = {};
  out.precedence = [];
  out.whenChanged = {};
  const input = isObj(raw) && raw._raw ? raw._raw : raw;
  out._raw = clone(input || {});
  if (!isObj(input)) return out;
  out.guards = strings(input.guards);
  out.precedence = strings(input.precedence);
  out.checkAliases = isObj(input.checkAliases) ? input.checkAliases : {};
  const expand = (list) => {
    const result = [];
    const add = (check) => {
      if (check === "guards" && out.guards.length) out.guards.forEach(add);
      else if (typeof check === "string" && check && !result.includes(check))
        result.push(check);
    };
    strings(list).forEach(add);
    return result;
  };
  const src = isObj(input.types)
    ? input.types
    : isObj(input.prTypes)
      ? input.prTypes
      : isObj(input.pr_types)
        ? input.pr_types
        : null;
  if (src) {
    const types = {};
    for (const [name, v] of Object.entries(src)) {
      let list = [];
      if (Array.isArray(v)) list = v;
      else if (typeof v === "string") list = [v];
      else if (isObj(v))
        list =
          v.required || v.checks || v.requiredChecks || v.required_checks || [];
      types[name] = expand(list);
      if (isObj(v) && isObj(v.whenChanged))
        out.whenChanged[name] = v.whenChanged;
    }
    if (Object.keys(types).length) out.types = types;
  }
  const p =
    input.paths || input.pathGlobs || input.path_globs || input.classification;
  if (isObj(p)) {
    const paths = {};
    for (const [name, v] of Object.entries(p)) {
      const list = Array.isArray(v)
        ? v
        : isObj(v)
          ? v.paths || v.globs || []
          : [];
      if (strings(list).length) paths[name] = strings(list);
    }
    if (Object.keys(paths).length) out.paths = paths;
  }
  if (src) {
    for (const [name, v] of Object.entries(src)) {
      if (isObj(v) && (v.paths || v.globs))
        out.paths[name] = strings(v.paths || v.globs);
    }
  }
  out.defaultType =
    typeof input.defaultType === "string"
      ? input.defaultType
      : typeof input.default === "string"
        ? input.default
        : out.defaultType;
  if (!out.types[out.defaultType])
    out.defaultType = Object.keys(out.types)[0] || "code";
  return out;
}

function globRe(glob) {
  let src = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") {
          i++;
          src += "(?:.*/)?";
        } else src += ".*";
      } else src += "[^/]*";
    } else if (ch === "?") src += "[^/]";
    else src += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp("^" + src + "$");
}
export function matchGlob(pattern, file) {
  return globRe(pattern).test(String(file).replace(/\\/g, "/"));
}

export function classifyType(
  files,
  labels,
  config = DEFAULT_GATE,
  fallback = null,
) {
  const gate = normalizeGateConfig(config);
  const matched = new Set();
  for (const label of strings(labels)) {
    const m = /^type:(.+)$/.exec(label);
    if (m && gate.types[m[1]]) matched.add(m[1]);
  }
  if (!matched.size && Array.isArray(files)) {
    const raw = gate._raw || config;
    const shared = classifyFiles(files, raw);
    if (shared.types.length) shared.types.forEach((type) => matched.add(type));
    else {
      for (const [type, globs] of Object.entries(gate.paths)) {
        if (!gate.types[type]) continue;
        if (files.some((f) => globs.some((g) => matchGlob(g, f))))
          matched.add(type);
      }
    }
  }
  if (!matched.size && typeof fallback === "string" && fallback) {
    for (const part of fallback.split("+"))
      if (gate.types[part]) matched.add(part);
  }
  if (!matched.size) matched.add(gate.defaultType);
  return [...matched].sort().join("+");
}

export function classifyDetails(
  files,
  labels,
  config = DEFAULT_GATE,
  fallback = null,
) {
  const gate = normalizeGateConfig(config);
  const raw = gate._raw || config;
  if (
    Array.isArray(files) &&
    files.length &&
    !strings(labels).some((l) => /^type:/.test(l))
  ) {
    const shared = classifyFiles(files, raw);
    if (shared.types.length) {
      return {
        type: [...shared.types].sort().join("+"),
        required: shared.requiredChecks,
      };
    }
  }
  const type = classifyType(files, labels, config, fallback);
  return { type, required: requiredChecksFor(type, config) };
}

export function requiredChecksFor(type, config = DEFAULT_GATE) {
  const gate = normalizeGateConfig(config);
  const out = [];
  const seen = new Set();
  for (const part of String(type || gate.defaultType).split("+")) {
    for (const name of gate.types[part] || gate.types[gate.defaultType] || []) {
      if (!seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
  }
  return out;
}

export function normalizeCheckState(state) {
  const s = String(state || "").toLowerCase();
  if (["success", "pass", "passed", "completed"].includes(s)) return "success";
  if (
    [
      "failure",
      "fail",
      "failed",
      "timed_out",
      "timeout",
      "action_required",
      "startup_failure",
    ].includes(s)
  )
    return "failure";
  if (["error", "tool_error"].includes(s)) return "error";
  if (["cancelled", "canceled"].includes(s)) return "cancelled";
  if (["skipped", "neutral"].includes(s)) return "skipped";
  if (
    [
      "pending",
      "queued",
      "in_progress",
      "waiting",
      "expected",
      "requested",
    ].includes(s)
  )
    return "pending";
  return "pending";
}
export function normalizeDeployState(state) {
  const s = String(state || "").toLowerCase();
  if (["success", "succeeded"].includes(s)) return "success";
  if (["failure", "failed", "error"].includes(s)) return "failure";
  if (["pending", "in_progress", "queued"].includes(s)) return "pending";
  if (["inactive"].includes(s)) return "inactive";
  return "unknown";
}

export function emptyLedger(repo = null) {
  return {
    schemaVersion: SCHEMA_VERSION,
    repo,
    updatedAt: null,
    main: {
      sha: null,
      ciState: "unknown",
      ciSha: null,
      ciAt: null,
      deploySha: null,
      deployState: "unknown",
      deployEnvironment: null,
      deployAt: null,
      qaVerdict: "none",
      qaSha: null,
      qaAt: null,
      openPrCount: 0,
    },
    prs: {},
  };
}

export function validateEvent(e) {
  const errs = [];
  if (!isObj(e)) return ["event is not an object"];
  if (typeof e.id !== "string" || !/^[A-Za-z0-9_.:+-]{1,200}$/.test(e.id))
    errs.push("id must be 1-200 chars of [A-Za-z0-9_.:+-]");
  if (!EVENT_TYPES.includes(e.type))
    errs.push("type must be one of " + EVENT_TYPES.join("|"));
  if (
    typeof e.at !== "string" ||
    !(ISO.test(e.at) && Number.isFinite(Date.parse(e.at)))
  )
    errs.push("at must be an ISO UTC time");
  if (errs.length) return errs;
  if (e.type === "pull_request") {
    if (!isObj(e.pr)) return ["pull_request needs pr"];
    if (!Number.isInteger(e.pr.number) || e.pr.number < 1)
      errs.push("pr.number must be a positive integer");
    if (typeof e.pr.headSha !== "string" || !SHA.test(e.pr.headSha))
      errs.push("pr.headSha must be a git SHA");
    if (typeof e.action !== "string" || !e.action)
      errs.push("action must be a string");
    if (e.pr.labels != null && !Array.isArray(e.pr.labels))
      errs.push("pr.labels must be an array");
    if (
      isObj(e.pr) &&
      e.pr.labels != null &&
      e.pr.labels.some((l) => typeof l !== "string" || l.length > 200)
    )
      errs.push("pr.labels must be strings");
    if (
      e.pr.files != null &&
      (!Array.isArray(e.pr.files) ||
        e.pr.files.some((l) => typeof l !== "string" || l.length > 400))
    )
      errs.push("pr.files must be path strings");
    if (
      e.pr.title != null &&
      (typeof e.pr.title !== "string" || e.pr.title.length > 400)
    )
      errs.push("pr.title is too long");
  } else if (e.type === "check") {
    if (!isObj(e.check)) return ["check needs check"];
    if (
      typeof e.check.name !== "string" ||
      !e.check.name ||
      e.check.name.length > 200
    )
      errs.push("check.name must be a non-empty string");
    if (!CHECK_STATES.includes(e.check.state) || e.check.state === "missing")
      errs.push("check.state is not valid");
    if (typeof e.check.sha !== "string" || !SHA.test(e.check.sha))
      errs.push("check.sha must be a git SHA");
    if (e.check.pr != null && (!Number.isInteger(e.check.pr) || e.check.pr < 1))
      errs.push("check.pr must be a positive integer");
    if (e.check.jobs != null) {
      if (!Array.isArray(e.check.jobs))
        errs.push("check.jobs must be an array");
      else
        for (const j of e.check.jobs) {
          if (
            !isObj(j) ||
            typeof j.name !== "string" ||
            !j.name ||
            j.name.length > 200
          ) {
            errs.push("job name is invalid");
            break;
          }
          if (!CHECK_STATES.includes(j.state) || j.state === "missing") {
            errs.push("job state is invalid");
            break;
          }
          if (
            j.sha != null &&
            (typeof j.sha !== "string" || !SHA.test(j.sha))
          ) {
            errs.push("job sha is invalid");
            break;
          }
        }
    }
  } else if (e.type === "push") {
    if (typeof e.sha !== "string" || !SHA.test(e.sha))
      errs.push("sha must be a git SHA");
    if (e.ref != null && (typeof e.ref !== "string" || e.ref.length > 200))
      errs.push("ref is invalid");
  } else if (e.type === "deploy") {
    if (typeof e.sha !== "string" || !SHA.test(e.sha))
      errs.push("sha must be a git SHA");
    if (typeof e.environment !== "string" || !e.environment)
      errs.push("environment must be a string");
    if (!DEPLOY_STATES.includes(e.state) || e.state === "unknown")
      errs.push("deploy state is invalid");
  } else if (e.type === "qa") {
    if (typeof e.sha !== "string" || !SHA.test(e.sha))
      errs.push("sha must be a git SHA");
    if (!["pass", "fail", "pending"].includes(e.verdict))
      errs.push("verdict must be pass|fail|pending");
  }
  return errs;
}

function canonicalName(name, requiredNames) {
  const lower = String(name).toLowerCase();
  return requiredNames.find((n) => n.toLowerCase() === lower) || name;
}

function recomputePr(pr, gate, at) {
  const requiredNames =
    Array.isArray(pr.required) && pr.required.length
      ? pr.required
      : requiredChecksFor(pr.type, gate);
  const requiredChecks = {};
  const failing = [];
  const pending = [];
  for (const name of requiredNames) {
    const candidates = checkCandidates(name, gate._raw || gate).map((n) =>
      n.toLowerCase(),
    );
    const key = Object.keys(pr.checks).find((k) =>
      candidates.includes(k.toLowerCase()),
    );
    const observed = key ? pr.checks[key] : null;
    const fresh = observed && observed.sha === pr.headSha;
    const state = fresh ? observed.state : "missing";
    requiredChecks[name] = { state, sha: observed ? observed.sha : null };
    if (state === "failure" || state === "error" || state === "cancelled")
      failing.push(name);
    else if (!["success", "skipped", "neutral"].includes(state))
      pending.push(name);
  }
  const gateKey = Object.keys(pr.checks).find(
    (k) => k.toLowerCase() === "gate/ready",
  );
  const gateObserved = gateKey ? pr.checks[gateKey] : null;
  const gateFresh =
    gateObserved && gateObserved.sha === pr.headSha ? gateObserved.state : null;
  let gateState;
  if (failing.length) gateState = "fail";
  else if (pending.length) gateState = "pending";
  else gateState = "pass";
  if (
    gateFresh === "failure" ||
    gateFresh === "error" ||
    gateFresh === "cancelled"
  )
    gateState = "fail";
  else if (gateFresh === "success" && gateState !== "fail") gateState = "pass";
  else if (
    (gateFresh === "pending" || gateFresh === "missing") &&
    gateState === "pass"
  )
    gateState = "pending";
  pr.gate = gateState;
  pr.elApproved = pr.labels.includes("el-approved");
  pr.ready = gateState === "pass" && pr.elApproved;
  pr.agrees_with_manual = pr.elApproved ? gateState === "pass" : null;
  pr.blockingReason = failing.length
    ? "failing check: " + failing.join(", ")
    : pending.length
      ? "awaiting check: " + pending.join(", ")
      : !pr.elApproved
        ? "awaiting el-approved"
        : null;
  pr.requiredChecks = requiredChecks;
  pr.ageSeconds = Math.max(
    0,
    Math.floor((Date.parse(at) - Date.parse(pr.openedAt)) / 1000),
  );
}

function applyPullRequest(ledger, event, gate) {
  const { pr, action } = event;
  const num = String(pr.number);
  if (action === "closed") {
    delete ledger.prs[num];
    return;
  }
  const prev = ledger.prs[num] || null;
  const headChanged = !prev || prev.headSha !== pr.headSha;
  const labels = Array.isArray(pr.labels)
    ? [...new Set(pr.labels)]
    : prev
      ? prev.labels
      : [];
  const checks = headChanged ? {} : prev.checks;
  const details = classifyDetails(pr.files, labels, gate, prev && prev.type);
  const type = details.type;
  const next = {
    number: pr.number,
    headSha: pr.headSha,
    title: pr.title != null ? pr.title : prev ? prev.title : null,
    labels,
    type,
    required: details.required,
    openedAt: prev ? prev.openedAt : event.at,
    updatedAt: event.at,
    ageSeconds: 0,
    elApproved: false,
    gate: "pending",
    ready: false,
    agrees_with_manual: null,
    blockingReason: null,
    checks,
    requiredChecks: {},
    lastEvent: { id: event.id, type: "pull_request", at: event.at },
  };
  recomputePr(next, gate, event.at);
  ledger.prs[num] = next;
}

function applyCheckItem(ledger, item, event, gate) {
  const targets = [];
  if (item.pr != null) {
    const pr = ledger.prs[String(item.pr)];
    if (pr) targets.push(pr);
  } else {
    for (const pr of Object.values(ledger.prs))
      if (pr.headSha === item.sha) targets.push(pr);
  }
  for (const pr of targets) {
    const required =
      Array.isArray(pr.required) && pr.required.length
        ? pr.required
        : requiredChecksFor(pr.type, gate);
    const match = required.find((name) =>
      checkCandidates(name, gate._raw || gate).some(
        (c) => c.toLowerCase() === String(item.name).toLowerCase(),
      ),
    );
    const name = match || canonicalName(item.name, required);
    pr.checks[name] = { state: item.state, sha: item.sha, at: event.at };
    pr.lastEvent = { id: event.id, type: "check", at: event.at };
    recomputePr(pr, gate, event.at);
  }
  const isMainCi =
    /^ci$/i.test(item.name) &&
    (item.main === true || (ledger.main.sha && item.sha === ledger.main.sha));
  if (isMainCi) {
    ledger.main.ciState = item.state;
    ledger.main.ciSha = item.sha;
    ledger.main.ciAt = event.at;
  }
  if (
    /^qa\/post-deploy$/i.test(item.name) &&
    (item.main === true || item.sha === ledger.main.sha)
  ) {
    ledger.main.qaVerdict =
      item.state === "success"
        ? "pass"
        : item.state === "pending"
          ? "pending"
          : item.state === "skipped"
            ? "none"
            : "fail";
    ledger.main.qaSha = item.sha;
    ledger.main.qaAt = event.at;
  }
}

export function applyEvent(ledger, event, config = DEFAULT_GATE) {
  const errs = validateEvent(event);
  if (errs.length) throw new Error("invalid event: " + errs.join("; "));
  const gate = normalizeGateConfig(config);
  const next = clone(ledger && ledger.schemaVersion ? ledger : emptyLedger());
  if (!next.main) next.main = emptyLedger().main;
  if (!next.prs) next.prs = {};
  next.schemaVersion = SCHEMA_VERSION;
  if (event.type === "pull_request") {
    applyPullRequest(next, event, gate);
  } else if (event.type === "check") {
    applyCheckItem(
      next,
      {
        name: event.check.name,
        state: event.check.state,
        sha: event.check.sha,
        pr: event.check.pr,
        main: event.check.main,
      },
      event,
      gate,
    );
    for (const j of event.check.jobs || []) {
      applyCheckItem(
        next,
        {
          name: j.name,
          state: j.state,
          sha: j.sha || event.check.sha,
          pr: j.pr != null ? j.pr : event.check.pr,
          main: j.main != null ? j.main : event.check.main,
        },
        event,
        gate,
      );
    }
  } else if (event.type === "push") {
    const changed = next.main.sha !== event.sha;
    next.main.sha = event.sha;
    if (changed || next.main.ciState === "unknown") {
      next.main.ciState = "pending";
      next.main.ciSha = event.sha;
      next.main.ciAt = event.at;
    }
  } else if (event.type === "deploy") {
    const env = String(event.environment).toLowerCase();
    if (
      env === "production" ||
      env === "prod" ||
      env.startsWith("production")
    ) {
      next.main.deploySha = event.sha;
      next.main.deployState = event.state;
      next.main.deployEnvironment = event.environment;
      next.main.deployAt = event.at;
    }
  } else if (event.type === "qa") {
    next.main.qaVerdict = event.verdict;
    next.main.qaSha = event.sha;
    next.main.qaAt = event.at;
  }
  for (const pr of Object.values(next.prs)) recomputePr(pr, gate, event.at);
  next.main.openPrCount = Object.keys(next.prs).length;
  next.updatedAt = event.at;
  return next;
}

export function replay(
  events,
  { gateConfig = DEFAULT_GATE, repo = null } = {},
) {
  let ledger = emptyLedger(repo);
  const seen = new Set();
  const applied = [];
  for (const event of events) {
    const errs = validateEvent(event);
    if (errs.length)
      throw new Error(
        "invalid event " + (event && event.id) + ": " + errs.join("; "),
      );
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    ledger = applyEvent(ledger, event, gateConfig);
    applied.push(event);
  }
  return { ledger, seen: [...seen], applied };
}

export function validateLedger(ledger) {
  const errs = [];
  if (!isObj(ledger)) return ["ledger is not an object"];
  if (ledger.schemaVersion !== SCHEMA_VERSION)
    errs.push("schemaVersion must be " + SCHEMA_VERSION);
  if (ledger.repo != null && typeof ledger.repo !== "string")
    errs.push("repo must be a string or null");
  if (ledger.updatedAt != null && !ISO.test(ledger.updatedAt))
    errs.push("updatedAt must be ISO UTC or null");
  if (!isObj(ledger.main)) errs.push("main is missing");
  else {
    const m = ledger.main;
    for (const k of ["sha", "ciSha", "deploySha", "qaSha"])
      if (m[k] != null && (typeof m[k] !== "string" || !SHA.test(m[k])))
        errs.push("main." + k + " is not a SHA");
    for (const k of ["ciAt", "deployAt", "qaAt"])
      if (m[k] != null && !ISO.test(m[k]))
        errs.push("main." + k + " is not ISO UTC");
    if (m.ciState !== "unknown" && !CHECK_STATES.includes(m.ciState))
      errs.push("main.ciState is invalid");
    if (!DEPLOY_STATES.includes(m.deployState))
      errs.push("main.deployState is invalid");
    if (!QA_VERDICTS.includes(m.qaVerdict))
      errs.push("main.qaVerdict is invalid");
    if (!Number.isInteger(m.openPrCount) || m.openPrCount < 0)
      errs.push("main.openPrCount must be a non-negative integer");
    if (isObj(ledger.prs) && m.openPrCount !== Object.keys(ledger.prs).length)
      errs.push("main.openPrCount does not match prs");
  }
  if (!isObj(ledger.prs)) errs.push("prs is missing");
  else
    for (const [num, p] of Object.entries(ledger.prs)) {
      if (!isObj(p)) {
        errs.push("prs[" + num + "] is not an object");
        continue;
      }
      if (p.number !== Number(num))
        errs.push("prs[" + num + "].number mismatch");
      if (typeof p.headSha !== "string" || !SHA.test(p.headSha))
        errs.push("prs[" + num + "].headSha is invalid");
      if (typeof p.type !== "string" || !p.type)
        errs.push("prs[" + num + "].type is missing");
      if (!["pass", "fail", "pending", "hold"].includes(p.gate))
        errs.push("prs[" + num + "].gate is invalid");
      if (typeof p.ready !== "boolean")
        errs.push("prs[" + num + "].ready must be a boolean");
      if (typeof p.elApproved !== "boolean")
        errs.push("prs[" + num + "].elApproved must be a boolean");
      if (!Number.isFinite(p.ageSeconds) || p.ageSeconds < 0)
        errs.push("prs[" + num + "].ageSeconds is invalid");
      if (!ISO.test(p.openedAt))
        errs.push("prs[" + num + "].openedAt is invalid");
      if (p.blockingReason != null && typeof p.blockingReason !== "string")
        errs.push("prs[" + num + "].blockingReason must be a string or null");
      if (!isObj(p.checks)) errs.push("prs[" + num + "].checks is missing");
      if (!isObj(p.requiredChecks))
        errs.push("prs[" + num + "].requiredChecks is missing");
      if (
        !isObj(p.lastEvent) ||
        typeof p.lastEvent.id !== "string" ||
        !ISO.test(p.lastEvent.at)
      )
        errs.push("prs[" + num + "].lastEvent is invalid");
    }
  return errs;
}

export function parseEventsText(text) {
  const events = [];
  const lines = String(text || "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    try {
      events.push(JSON.parse(lines[i]));
    } catch {
      throw new Error("events.jsonl line " + (i + 1) + " is not valid JSON");
    }
  }
  return events;
}

export function formatLedger(ledger, prFilter) {
  const lines = [];
  if (!ledger) return lines;
  const m = ledger.main || {};
  lines.push(
    String(ledger.repo || "repo") +
      " main " +
      String(m.sha || "-").slice(0, 12) +
      " CI " +
      (m.ciState || "unknown") +
      " | deploy " +
      (m.deploySha
        ? String(m.deploySha).slice(0, 12) + " " + m.deployState
        : "none") +
      " | QA " +
      (m.qaVerdict || "none") +
      " | open PRs " +
      (m.openPrCount || 0),
  );
  const prs = Object.values(ledger.prs || {})
    .filter((p) => prFilter == null || p.number === Number(prFilter))
    .sort((a, b) => a.number - b.number);
  for (const p of prs) {
    lines.push(
      "#" +
        p.number +
        " " +
        String(p.headSha).slice(0, 12) +
        " " +
        p.type +
        " gate " +
        p.gate +
        " ready " +
        p.ready +
        " el-approved " +
        p.elApproved +
        " age " +
        p.ageSeconds +
        "s" +
        (p.blockingReason ? " blocking: " + p.blockingReason : ""),
    );
  }
  return lines;
}
