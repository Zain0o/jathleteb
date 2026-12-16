#!/usr/bin/env node
// Status ledger writer (lead-kit #114). Applies one event to status/ledger.json + status/events.jsonl, idempotent per event id.
//   node tools/status-ledger/writer.mjs apply --event-file <event.json> --data-dir <dir> [--gate-config <gate.json>] [--repo owner/name]
//   node tools/status-ledger/writer.mjs replay --events <events.jsonl> --out <ledger.json> [--gate-config <gate.json>] [--repo owner/name]
//   node tools/status-ledger/writer.mjs emit --event-file <event.json> --remote <url> --branch ledger [--gate-config <gate.json>] [--repo owner/name]
// apply/replay never touch git. emit creates a temp clone of the orphan ledger branch, applies the event, commits and pushes
// HEAD:<branch>; a rejected push re-fetches and replays, up to 3 retries (no force-push, never touches main).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_GATE,
  emptyLedger,
  parseEventsText,
  replay,
  validateEvent,
  validateLedger,
} from "./lib.mjs";
import {
  appendMetricsAndRollup,
  metricRowsForEvent,
  parseMetricsText,
} from "../speed-metrics/collect.mjs";

export const DEFAULT_DATA_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

function readJsonMaybe(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}
function writeFileAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

export function applyToDir(
  dir,
  event,
  { gateConfig = DEFAULT_GATE, repo = null } = {},
) {
  const errs = validateEvent(event);
  if (errs.length) throw new Error("invalid event: " + errs.join("; "));
  const statusDir = path.join(dir, "status");
  const eventsFile = path.join(statusDir, "events.jsonl");
  const ledgerFile = path.join(statusDir, "ledger.json");
  const metricsFile = path.join(statusDir, "metrics.jsonl");
  const speedFile = path.join(statusDir, "speed.json");
  const priorText = fs.existsSync(eventsFile)
    ? fs.readFileSync(eventsFile, "utf8")
    : "";
  const events = parseEventsText(priorText);
  const existingLedger = readJsonMaybe(ledgerFile);
  fs.mkdirSync(statusDir, { recursive: true });
  const existingMetrics = fs.existsSync(metricsFile)
    ? fs.readFileSync(metricsFile, "utf8")
    : "";
  if (existingLedger && events.some((e) => e && e.id === event.id)) {
    if (!fs.existsSync(metricsFile)) fs.writeFileSync(metricsFile, "");
    const speed = readJsonMaybe(speedFile);
    return { applied: false, duplicate: true, ledger: existingLedger, speed };
  }
  if (events.some((e) => e && e.id === event.id)) {
    const { ledger } = replay(events, { gateConfig, repo });
    const fixed = {
      ...ledger,
      repo: repo || (existingLedger && existingLedger.repo) || null,
    };
    writeFileAtomic(ledgerFile, JSON.stringify(fixed, null, 2) + "\n");
    if (!fs.existsSync(metricsFile)) fs.writeFileSync(metricsFile, "");
    const speed = readJsonMaybe(speedFile);
    return { applied: false, duplicate: true, ledger: fixed, speed };
  }
  const prefix =
    priorText && !priorText.endsWith("\n") ? priorText + "\n" : priorText;
  const nextText = prefix + JSON.stringify(event) + "\n";
  const all = [...events, event];
  const { ledger } = replay(all, { gateConfig, repo });
  const finalLedger = {
    ...ledger,
    repo: repo || (existingLedger && existingLedger.repo) || null,
  };
  const ledgerErrs = validateLedger(finalLedger);
  if (ledgerErrs.length)
    throw new Error(
      "refusing to write an invalid ledger: " + ledgerErrs.join("; "),
    );
  const newRows = metricRowsForEvent(event, all, { gateConfig });
  const metrics = appendMetricsAndRollup(
    existingMetrics,
    newRows,
    finalLedger,
    gateConfig,
  );
  writeFileAtomic(eventsFile, nextText);
  writeFileAtomic(ledgerFile, JSON.stringify(finalLedger, null, 2) + "\n");
  writeFileAtomic(metricsFile, metrics.text);
  writeFileAtomic(speedFile, JSON.stringify(metrics.speed, null, 2) + "\n");
  return {
    applied: true,
    duplicate: false,
    ledger: finalLedger,
    speed: metrics.speed,
    metricRows: metrics.added,
  };
}

export function replayToFile(
  eventsFile,
  outFile,
  { gateConfig = DEFAULT_GATE, repo = null } = {},
) {
  const events = parseEventsText(fs.readFileSync(eventsFile, "utf8"));
  const { ledger, seen } = replay(events, { gateConfig, repo });
  const errs = validateLedger(ledger);
  if (errs.length) throw new Error("invalid ledger: " + errs.join("; "));
  if (outFile) writeFileAtomic(outFile, JSON.stringify(ledger, null, 2) + "\n");
  return { ledger, seen };
}

function gitAuthEnv(remote) {
  const token = process.env.GITHUB_TOKEN;
  if (!token || !/^https:\/\/github\.com\//i.test(String(remote || "")))
    return process.env;
  const header =
    "AUTHORIZATION: basic " +
    Buffer.from("x-access-token:" + token).toString("base64");
  return {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: header,
  };
}
function defaultGit(cwd, args, env) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    timeout: 60e3,
    stdio: ["ignore", "pipe", "pipe"],
    env: env || process.env,
  }).trim();
}
const errLine = (e) =>
  String((e && (e.stderr || e.message)) || e)
    .trim()
    .split("\n")[0]
    .slice(0, 200);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// File remotes (tests, local mirrors) share one lock so parallel processes queue; URL remotes rely on the GitHub
// concurrency group plus fetch-rebase-retry 3x on a rejected push.
async function withLocalLock(lockPath, fn) {
  const deadline = Date.now() + 60000;
  for (;;) {
    try {
      const fd = fs.openSync(lockPath, "wx");
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      break;
    } catch (e) {
      try {
        if (Date.now() - fs.statSync(lockPath).mtimeMs > 60000)
          fs.rmSync(lockPath, { force: true });
      } catch {}
      if (Date.now() > deadline)
        throw new Error("local ledger lock timeout: " + lockPath);
      await sleep(30 + Math.floor(Math.random() * 40));
    }
  }
  try {
    return await fn();
  } finally {
    try {
      fs.rmSync(lockPath, { force: true });
    } catch {}
  }
}

export async function emitEvent(opts = {}) {
  const { event, remote } = opts;
  const errs = validateEvent(event);
  if (errs.length) throw new Error("invalid event: " + errs.join("; "));
  if (
    remote &&
    !/^[a-z][a-z0-9+.-]*:\/\//i.test(remote) &&
    fs.existsSync(remote)
  ) {
    return withLocalLock(path.resolve(remote) + ".status-ledger.lock", () =>
      emitEventInner(opts),
    );
  }
  return emitEventInner(opts);
}

async function emitEventInner({
  event,
  remote,
  branch = "ledger",
  gateConfig = DEFAULT_GATE,
  repo = null,
  cwd = null,
  retries = 3,
  git = defaultGit,
  jitter = true,
  dir = null,
} = {}) {
  const work =
    cwd || dir || fs.mkdtempSync(path.join(os.tmpdir(), "status-ledger-"));
  const own = !cwd && !dir;
  const authEnv = gitAuthEnv(remote);
  const G = (...a) => git(work, a, authEnv);
  try {
    G("init", "-q", "-b", branch);
    G("config", "user.name", "status-ledger");
    G("config", "user.email", "status-ledger@users.noreply.github.com");
    G("remote", "add", "origin", remote);
    let committed = false;
    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      let fetched = false;
      const tracking = "refs/remotes/origin/" + branch;
      try {
        G("fetch", "-q", "origin", "+refs/heads/" + branch + ":" + tracking);
        fetched = true;
      } catch {
        fetched = false;
      }
      let result;
      if (fetched) {
        G("checkout", "-q", "-B", branch, tracking);
        committed = false;
        result = applyToDir(work, event, { gateConfig, repo });
      } else {
        result = applyToDir(work, event, { gateConfig, repo });
      }
      if (result.duplicate && !committed) {
        return {
          applied: false,
          duplicate: true,
          eventId: event.id,
          attempts: attempt + 1,
          ledger: result.ledger,
          speed: result.speed,
        };
      }
      if (!result.duplicate) {
        G(
          "add",
          "--",
          "status/ledger.json",
          "status/events.jsonl",
          "status/metrics.jsonl",
          "status/speed.json",
        );
        G("commit", "-q", "-m", "ledger: " + event.id);
        committed = true;
      }
      try {
        G("push", "-q", "origin", "HEAD:" + branch);
        return {
          applied: !result.duplicate,
          duplicate: !!result.duplicate,
          eventId: event.id,
          attempts: attempt + 1,
          ledger: result.ledger,
          speed: result.speed,
        };
      } catch (e) {
        lastErr = e;
        if (attempt === retries) break;
        if (jitter)
          await sleep(120 + attempt * 350 + Math.floor(Math.random() * 250));
      }
    }
    throw new Error(
      "push to " +
        branch +
        " rejected after " +
        (retries + 1) +
        " attempts: " +
        errLine(lastErr),
    );
  } finally {
    if (own) fs.rmSync(work, { recursive: true, force: true });
  }
}

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
}

async function main(argv) {
  const cmd = argv[0];
  const localGate = path.resolve(".agents/gate.json");
  const gateFile =
    arg(argv, "--gate-config") || (fs.existsSync(localGate) ? localGate : null);
  const gateConfig = gateFile
    ? JSON.parse(fs.readFileSync(gateFile, "utf8"))
    : DEFAULT_GATE;
  const repo = arg(argv, "--repo");
  try {
    if (cmd === "apply") {
      const event = JSON.parse(
        fs.readFileSync(arg(argv, "--event-file"), "utf8"),
      );
      const dir = arg(argv, "--data-dir") || DEFAULT_DATA_DIR;
      const r = applyToDir(dir, event, { gateConfig, repo });
      console.log(
        JSON.stringify({
          applied: r.applied,
          duplicate: r.duplicate,
          eventId: event.id,
          repo: r.ledger.repo,
        }),
      );
    } else if (cmd === "replay") {
      const r = replayToFile(arg(argv, "--events"), arg(argv, "--out"), {
        gateConfig,
        repo,
      });
      console.log(
        JSON.stringify({
          events: r.seen.length,
          openPrs: r.ledger.main.openPrCount,
          ledger: arg(argv, "--out"),
        }),
      );
    } else if (cmd === "emit") {
      const event = JSON.parse(
        fs.readFileSync(arg(argv, "--event-file"), "utf8"),
      );
      const r = await emitEvent({
        event,
        remote: arg(argv, "--remote"),
        branch: arg(argv, "--branch") || "ledger",
        gateConfig,
        repo,
        retries: Number(arg(argv, "--retries") || 3),
      });
      console.log(
        JSON.stringify({
          applied: r.applied,
          duplicate: r.duplicate,
          eventId: r.eventId,
          attempts: r.attempts,
          speed: r.speed || null,
          thresholdsCrossed: (r.speed && r.speed.thresholdsCrossed) || [],
        }),
      );
    } else {
      console.error(
        "usage: writer.mjs apply|replay|emit (see header of this file)",
      );
      process.exitCode = 2;
    }
  } catch (e) {
    console.error("status-ledger: " + e.message);
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main(process.argv.slice(2));
