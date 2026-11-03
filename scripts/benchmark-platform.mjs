import { spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";

// Run in a disposable environment. Every variant retains Node's per-file
// isolation and executes exactly the package.json platform suite.
const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
const files = scripts["test:platform"].split(/\s+/).slice(2);
if (
  !files.length ||
  files.some((file) => !/^server\/[\w.-]+\.test\.mjs$/.test(file))
)
  throw new Error("Unexpected test:platform command; review benchmark inputs.");
const variants =
  process.argv.length > 2 ? process.argv.slice(2).map(Number) : [1, 2, 1, 2];
if (
  variants.some((value) => !Number.isInteger(value) || value < 1 || value > 16)
)
  throw new Error("Concurrency values must be integers from 1 to 16.");
for (const concurrency of variants) {
  const start = performance.now();
  const result = spawnSync(
    process.execPath,
    [
      "--test",
      "--test-reporter=tap",
      `--test-concurrency=${concurrency}`,
      ...files,
    ],
    { encoding: "utf8" },
  );
  console.log(
    JSON.stringify({
      databaseBackend: process.env.PLATFORM_TEST_DATABASE_URL
        ? "postgres"
        : "pglite",
      releaseBackend: process.env.RELEASE_TEST_DATABASE_URL
        ? "postgres"
        : "pglite",
      logicalCpus: availableParallelism(),
      concurrency,
      seconds: Number(((performance.now() - start) / 1000).toFixed(2)),
      passed: result.status === 0,
    }),
  );
  if (result.status !== 0) {
    process.stderr.write(result.stdout ?? "");
    process.stderr.write(result.stderr ?? "");
    process.exit(1);
  }
}
