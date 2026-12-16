// Speed metrics (lead-kit #117). Pure functions over recorded ledger events; fixture-tested, no clock or network.
// Appends rows to status/metrics.jsonl and rolls up status/speed.json (p50/p90 over the last 50 PRs/runs).
import { applyEvent, emptyLedger } from "../status-ledger/lib.mjs";

export const SPEED_SCHEMA_VERSION = 1;

function percentile(values, q) {
  if (!values.length) return null;
  const sorted = [...values]
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const round = (value, digits = 3) =>
  value == null || !Number.isFinite(value)
    ? null
    : Number(value.toFixed(digits));

export const runMetricRow = (event) => {
  if (!event || event.type !== "check" || !event.run) return null;
  const run = event.run;
  const created = Date.parse(run.createdAt || run.created_at || "");
  const started = Date.parse(
    run.runStartedAt || run.run_started_at || run.createdAt || "",
  );
  const ended = Date.parse(run.updatedAt || run.updated_at || event.at || "");
  const queueWaitSeconds =
    Number.isFinite(created) && Number.isFinite(started)
      ? Math.max(0, (started - created) / 1000)
      : 0;
  const durationSeconds =
    Number.isFinite(started) && Number.isFinite(ended)
      ? Math.max(0, (ended - started) / 1000)
      : 0;
  const attempt = Number(run.attempt || run.run_attempt || 1);
  return {
    id: "metric:" + event.id + ":run",
    kind: "run",
    eventId: event.id,
    at: event.at,
    workflow: String(
      run.workflow || event.workflow || event.check.name || "workflow",
    ),
    runId: run.id != null ? String(run.id) : null,
    attempt,
    conclusion: event.check.state,
    event: run.event || null,
    pr: event.check.pr != null ? event.check.pr : null,
    queueWaitSeconds: round(queueWaitSeconds),
    durationSeconds: round(durationSeconds),
    flake: attempt > 1 && event.check.state === "success",
    billedMinutes: round(durationSeconds / 60, 4),
  };
};

export const prMergeMetricRow = (events, finalEvent, gateConfig) => {
  if (
    !finalEvent ||
    finalEvent.type !== "pull_request" ||
    finalEvent.action !== "closed" ||
    !finalEvent.pr ||
    finalEvent.pr.merged !== true
  )
    return null;
  const num = String(finalEvent.pr.number);
  let ledger = emptyLedger();
  let openedAt = null;
  let firstGatePassAt = null;
  let firstGreenAt = null;
  let firstGatePassHead = null;
  let gateReadyAt = null;
  let headMovesAfterFirstPass = 0;
  let lastHead = null;
  const prior = events.filter((event) => event && event.id !== finalEvent.id);
  for (const event of prior) {
    const before = ledger.prs[num] || null;
    ledger = applyEvent(ledger, event, gateConfig);
    const after = ledger.prs[num] || null;
    if (
      after &&
      openedAt == null &&
      event.type === "pull_request" &&
      event.pr &&
      String(event.pr.number) === num
    ) {
      openedAt = event.at;
    }
    if (
      before &&
      after &&
      event.type === "pull_request" &&
      event.action === "synchronize"
    ) {
      if (firstGatePassAt && lastHead && event.pr.headSha !== lastHead)
        headMovesAfterFirstPass += 1;
    }
    if (after) lastHead = after.headSha;
    if (before && before.gate !== "pass" && after && after.gate === "pass") {
      if (!firstGatePassAt) {
        firstGatePassAt = event.at;
        firstGreenAt = event.at;
        firstGatePassHead = after.headSha;
      }
    }
    if (
      event.type === "check" &&
      String(event.check && event.check.name).toLowerCase() === "gate/ready" &&
      event.check.state === "success" &&
      firstGatePassAt &&
      Date.parse(event.at) >= Date.parse(firstGatePassAt)
    ) {
      if (!gateReadyAt) gateReadyAt = event.at;
    }
  }
  const mergedAtRaw =
    typeof finalEvent.pr.mergedAt === "string" &&
    Number.isFinite(Date.parse(finalEvent.pr.mergedAt))
      ? finalEvent.pr.mergedAt
      : finalEvent.at;
  const mergeMs = Date.parse(mergedAtRaw);
  const openedMs = openedAt ? Date.parse(openedAt) : null;
  const greenMs = firstGreenAt ? Date.parse(firstGreenAt) : null;
  const gateReadyMs = gateReadyAt ? Date.parse(gateReadyAt) : greenMs;
  return {
    id: "metric:" + finalEvent.id + ":pr_merged",
    kind: "pr_merged",
    eventId: finalEvent.id,
    at: new Date(mergeMs).toISOString().replace(/\.\d+Z$/, "Z"),
    pr: finalEvent.pr.number,
    headSha: finalEvent.pr.headSha,
    prAgeSeconds:
      openedMs == null ? null : round(Math.max(0, (mergeMs - openedMs) / 1000)),
    firstGreenToGateReadySeconds:
      greenMs == null || gateReadyMs == null
        ? null
        : round(Math.max(0, (gateReadyMs - greenMs) / 1000)),
    gateReadyToMergeSeconds:
      gateReadyMs == null
        ? null
        : round(Math.max(0, (mergeMs - gateReadyMs) / 1000)),
    headMovesAfterFirstPass,
  };
};

export const metricRowsForEvent = (event, allEvents, { gateConfig } = {}) => {
  const rows = [];
  const runRow = runMetricRow(event);
  if (runRow) rows.push(runRow);
  const mergedRow = prMergeMetricRow(allEvents, event, gateConfig);
  if (mergedRow) rows.push(mergedRow);
  return rows;
};

export function parseMetricsText(text) {
  const rows = [];
  const lines = String(text || "").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].trim()) continue;
    try {
      rows.push(JSON.parse(lines[i]));
    } catch {
      throw new Error("metrics.jsonl line " + (i + 1) + " is not valid JSON");
    }
  }
  return rows;
}

export function appendMetricRows(existingText, newRows) {
  const rows = parseMetricsText(existingText);
  const seen = new Set(rows.map((row) => row.id));
  const added = [];
  for (const row of newRows) {
    if (!row || !row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    rows.push(row);
    added.push(row);
  }
  return {
    text:
      rows.map((row) => JSON.stringify(row)).join("\n") +
      (rows.length ? "\n" : ""),
    rows,
    added,
  };
}

function last50(rows, at) {
  return [...rows]
    .filter((row) => row && Number.isFinite(Date.parse(row.at || "")))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(-50);
}

export function rollupSpeed(rows, ledger, gateConfig) {
  const thresholds = (gateConfig && gateConfig.speedThresholds) || {};
  const mergedPrs = last50(rows.filter((row) => row.kind === "pr_merged"));
  const runs = last50(rows.filter((row) => row.kind === "run"));
  const gateToMerge = mergedPrs
    .map((r) => r.gateReadyToMergeSeconds)
    .filter(Number.isFinite);
  const firstGreenToReady = mergedPrs
    .map((r) => r.firstGreenToGateReadySeconds)
    .filter(Number.isFinite);
  const prAges = mergedPrs.map((r) => r.prAgeSeconds).filter(Number.isFinite);
  const queueWaits = runs
    .map((r) => r.queueWaitSeconds)
    .filter(Number.isFinite);
  const durations = runs.map((r) => r.durationSeconds).filter(Number.isFinite);
  const flakeCount = runs.filter((r) => r.flake).length;
  const flakeRatePercent = runs.length
    ? round((flakeCount / runs.length) * 100)
    : null;
  const openPrCount = ledger && ledger.main ? ledger.main.openPrCount : 0;
  const prs = {
    count: mergedPrs.length,
    gateToMergeP50Seconds: round(percentile(gateToMerge, 0.5)),
    gateToMergeP90Seconds: round(percentile(gateToMerge, 0.9)),
    firstGreenToGateReadyP50Seconds: round(percentile(firstGreenToReady, 0.5)),
    prAgeP50Seconds: round(percentile(prAges, 0.5)),
    headMovesAfterFirstPassAverage: mergedPrs.length
      ? round(
          mergedPrs.reduce(
            (sum, row) => sum + Number(row.headMovesAfterFirstPass || 0),
            0,
          ) / mergedPrs.length,
        )
      : null,
  };
  const runSummary = {
    count: runs.length,
    queueWaitP50Seconds: round(percentile(queueWaits, 0.5)),
    queueWaitP90Seconds: round(percentile(queueWaits, 0.9)),
    durationP50Seconds: round(percentile(durations, 0.5)),
    durationP90Seconds: round(percentile(durations, 0.9)),
    flakeRatePercent,
    billedMinutesTotal: round(
      runs.reduce((sum, row) => sum + Number(row.billedMinutes || 0), 0),
    ),
  };
  const crossed = [];
  if (
    thresholds.gateToMergeP50Minutes != null &&
    prs.gateToMergeP50Seconds != null &&
    prs.gateToMergeP50Seconds / 60 > thresholds.gateToMergeP50Minutes
  )
    crossed.push("gateToMergeP50Minutes");
  if (
    thresholds.queueWaitP90Minutes != null &&
    runSummary.queueWaitP90Seconds != null &&
    runSummary.queueWaitP90Seconds / 60 > thresholds.queueWaitP90Minutes
  )
    crossed.push("queueWaitP90Minutes");
  if (
    thresholds.flakeRatePercent != null &&
    flakeRatePercent != null &&
    flakeRatePercent > thresholds.flakeRatePercent
  )
    crossed.push("flakeRatePercent");
  return {
    schemaVersion: SPEED_SCHEMA_VERSION,
    repo: ledger ? ledger.repo || null : null,
    updatedAt: ledger ? ledger.updatedAt || null : null,
    prs,
    runs: runSummary,
    checkpoints: {
      openPrCount,
      atMost15: openPrCount <= 15,
      atMost10: openPrCount <= 10,
      fewerThan5: openPrCount < 5,
    },
    thresholds,
    thresholdsCrossed: crossed,
  };
}

export function appendMetricsAndRollup(
  existingMetricsText,
  newRows,
  ledger,
  gateConfig,
) {
  const appended = appendMetricRows(existingMetricsText, newRows);
  const speed = rollupSpeed(appended.rows, ledger, gateConfig);
  return { ...appended, speed };
}
