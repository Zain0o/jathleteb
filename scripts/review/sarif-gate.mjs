#!/usr/bin/env node
// Fails only on error-level SARIF results that sit on lines this pull request added (global kit).
// Pre-existing findings in touched files stay advisory, so the check never blocks on old debt.
//   node scripts/review/sarif-gate.mjs <file.sarif>   (env BASE_SHA, HEAD_SHA)
import { readFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDiff, prDiff } from "./diff-lines.mjs";

export function blockingResults(sarif, diff) {
  const out = [];
  for (const run of sarif.runs || []) {
    const rules = new Map(
      (run.tool?.driver?.rules || []).map((r) => [r.id, r]),
    );
    for (const res of run.results || []) {
      const level =
        res.level ||
        rules.get(res.ruleId)?.defaultConfiguration?.level ||
        "warning";
      if (level !== "error") continue;
      const loc = res.locations?.[0]?.physicalLocation;
      const file = String(loc?.artifactLocation?.uri || "")
        .replace(/^file:\/\//, "")
        .replace(/^\.\//, "");
      const line = loc?.region?.startLine;
      const fd = diff.files.get(file);
      if (fd && fd.added.some((a) => a.line === line))
        out.push({
          rule: res.ruleId,
          file,
          line,
          message: String(res.message?.text || "").split("\n")[0],
        });
    }
  }
  return out;
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  const sarif = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const diff = parseDiff(
    prDiff(process.env.BASE_SHA, process.env.HEAD_SHA || "HEAD"),
  );
  const hits = blockingResults(sarif, diff);
  const total = (sarif.runs || []).reduce(
    (n, r) => n + (r.results || []).length,
    0,
  );
  const lines = [
    "### SAST (Semgrep CE)",
    "",
    total +
      " finding(s) in changed files; " +
      hits.length +
      " error-level on added lines (blocking).",
    ...hits.map(
      (h) =>
        "- \u0060" +
        h.file +
        ":" +
        h.line +
        "\u0060 " +
        h.rule +
        ": " +
        h.message,
    ),
  ];
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n\n");
  for (const h of hits)
    console.log(
      "::error file=" +
        h.file +
        ",line=" +
        h.line +
        "::" +
        h.rule +
        ": " +
        h.message,
    );
  process.exit(hits.length ? 1 : 0);
}
