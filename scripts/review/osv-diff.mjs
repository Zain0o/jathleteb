#!/usr/bin/env node
// Blocks only on dependency vulnerabilities this pull request introduces, high or critical (global kit).
//   node scripts/review/osv-diff.mjs <osv-base.json> <osv-head.json>
import { existsSync, readFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RANK = { CRITICAL: 9, HIGH: 7, MODERATE: 5, MEDIUM: 5, LOW: 2 };
export function score(group, vulns) {
  const s = Number.parseFloat(group?.max_severity);
  if (Number.isFinite(s)) return s;
  let best = 0;
  for (const v of vulns)
    if (group?.ids?.includes(v.id))
      best = Math.max(
        best,
        RANK[String(v.database_specific?.severity || "").toUpperCase()] || 0,
      );
  return best;
}
export function findings(report) {
  const out = new Map();
  for (const r of report?.results || [])
    for (const p of r.packages || []) {
      const vulns = p.vulnerabilities || [];
      const groups = p.groups?.length
        ? p.groups
        : vulns.map((v) => ({ ids: [v.id] }));
      for (const g of groups) {
        const key = [
          p.package?.ecosystem,
          p.package?.name,
          p.package?.version,
          [...(g.ids || [])].sort()[0],
        ].join("|");
        out.set(key, {
          pkg:
            p.package?.ecosystem +
            ":" +
            p.package?.name +
            "@" +
            p.package?.version,
          id: (g.ids || [])[0],
          score: score(g, vulns),
        });
      }
    }
  return out;
}
export function introduced(base, head, min = 7) {
  const b = findings(base);
  return [...findings(head)]
    .filter(([k, f]) => !b.has(k) && f.score >= min)
    .map(([, f]) => f);
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  const load = (p) =>
    existsSync(p) ? JSON.parse(readFileSync(p, "utf8") || "{}") : null;
  const base = load(process.argv[2]) || {},
    head = load(process.argv[3]);
  if (!head) {
    console.log(
      "osv: no head report (no supported manifests found); nothing to compare",
    );
    process.exit(0);
  }
  const hits = introduced(base, head, Number(process.env.OSV_MIN_SCORE || 7));
  const lines = [
    "### Dependencies (OSV-Scanner)",
    "",
    hits.length + " new high or critical vulnerability group(s) introduced.",
    ...hits.map((h) => "- " + h.pkg + " " + h.id + " (score " + h.score + ")"),
  ];
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n\n");
  process.exit(hits.length ? 1 : 0);
}
