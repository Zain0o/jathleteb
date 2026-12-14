#!/usr/bin/env node
// ESLint JSON report to reviewdog rdjsonl, paths relative to the repository root (global kit).
import { readFileSync } from "node:fs";
import path from "node:path";
const root = process.env.GITHUB_WORKSPACE || process.cwd();
let report = [];
try {
  report = JSON.parse(readFileSync(process.argv[2], "utf8"));
} catch {
  process.exit(0);
}
for (const f of report)
  for (const m of f.messages || []) {
    console.log(
      JSON.stringify({
        message: m.message,
        severity: m.severity === 2 ? "ERROR" : "WARNING",
        source: { name: "eslint" },
        code: m.ruleId ? { value: m.ruleId } : undefined,
        location: {
          path: path.relative(root, f.filePath),
          range: { start: { line: m.line || 1, column: m.column || 1 } },
        },
      }),
    );
  }
