import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

// Keep the canonical suite in package.json. Node options must precede files:
// appending them through npm can succeed without applying the worker limit.
const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
const [node, flag, ...files] = scripts["test:platform"].trim().split(/\s+/);
if (
  node !== "node" ||
  flag !== "--test" ||
  !files.length ||
  files.some((file) => !/^server\/[\w.-]+\.test\.mjs$/.test(file))
)
  throw new Error("Unexpected test:platform command; review CI inputs.");

const result = spawnSync(
  process.execPath,
  ["--test", "--test-concurrency=2", ...files],
  { stdio: "inherit" },
);
if (result.error) console.error(result.error);
process.exitCode = result.status ?? 1;
