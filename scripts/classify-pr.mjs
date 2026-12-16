#!/usr/bin/env node
// Classifies changed files into PR types from .agents/gate.json and returns the union of required checks.
// Usage: node scripts/classify-pr.mjs [--gate .agents/gate.json] (--files a,b,c | --changed-files f | --base origin/main [--head HEAD]) [--json]
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classify } from "../tools/gate/classify.mjs";

export { classify };

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    if (["--json"].includes(a)) out[a.slice(2)] = true;
    else out[a.slice(2)] = argv[++i];
  }
  return out;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = parseArgs(process.argv.slice(2));
  const gateFile = args.gate || ".agents/gate.json";
  if (!existsSync(gateFile)) {
    console.error("classify-pr: " + gateFile + " not found");
    process.exit(2);
  }
  let files = [];
  if (args.files) files = String(args.files).split(",");
  else if (args["changed-files"])
    files = readFileSync(args["changed-files"], "utf8")
      .split(/\r?\n/)
      .filter(Boolean);
  else {
    const base = args.base || "origin/main";
    const head = args.head || "HEAD";
    files = execFileSync(
      "git",
      ["diff", "--name-only", "-M", `${base}...${head}`],
      { encoding: "utf8" },
    )
      .split(/\r?\n/)
      .filter(Boolean);
  }
  const result = classify(files, JSON.parse(readFileSync(gateFile, "utf8")));
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else
    console.log(
      "types: " +
        (result.types.join(", ") || "none") +
        "\nrequired checks: " +
        (result.requiredChecks.join(", ") || "none"),
    );
}
