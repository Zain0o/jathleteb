import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = (args) => {
  const output = execFileSync("git", args, { cwd: root, encoding: "utf8" });
  return args.includes("-z") ? output : output.trim();
};
const splitPaths = (text) => text.split("\0").filter(Boolean);
const formatPath = (name) =>
  /\.(?:tsx?|mjs|json|ya?ml|md|css|html)$/.test(name) &&
  !/^(?:accumulated|node_modules|dist|\.vercel|\.platform-data)\//.test(name);

function run(program, args) {
  const result = spawnSync(program, args, { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${program} checks failed.`);
}

export function quickCheck({ prePush = false } = {}) {
  const head = git(["rev-parse", "HEAD"]);
  const base = git(["merge-base", "HEAD", "origin/feature-course-branch"]);
  const ranges = [[`${base}...HEAD`]];
  if (prePush) {
    if (git(["status", "--porcelain", "--untracked-files=all"]))
      throw new Error(
        "Commit or stash changes before pushing so checks match the pushed commit.",
      );
    const updates = readFileSync(0, "utf8").trim().split("\n").filter(Boolean);
    let pushesCommit = false;
    for (const line of updates) {
      const [localRef, sha, , remoteSha] = line.split(/\s+/);
      if (/^0+$/.test(sha)) continue; // Deleting a remote ref has no code to validate.
      pushesCommit = true;
      const commit = git(["rev-parse", "--verify", `${sha}^{commit}`]);
      if (commit !== head)
        throw new Error(
          `Check out ${localRef} before pushing it; this checkout has another HEAD.`,
        );
      if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(remoteSha))
        throw new Error("Invalid pre-push reference data.");
      if (!/^0+$/.test(remoteSha)) {
        // Include every changed file relative to the actual pushed remote tip.
        // An unavailable tip cannot silently reduce the checked set.
        ranges.push([
          git(["rev-parse", "--verify", `${remoteSha}^{commit}`]),
          head,
        ]);
      }
    }
    if (!pushesCommit) return;
  } else {
    ranges.push(["HEAD"]);
  }
  const paths = new Set(
    ranges.flatMap((range) =>
      splitPaths(
        git(["diff", "--name-only", "--diff-filter=ACMR", "-z", ...range]),
      ),
    ),
  );
  if (!prePush)
    for (const name of splitPaths(
      git(["ls-files", "--others", "--exclude-standard", "-z"]),
    ))
      paths.add(name);
  const files = [...paths].filter(
    (name) => formatPath(name) && existsSync(resolve(root, name)),
  );
  if (files.length)
    run(process.execPath, [
      resolve(root, "node_modules/prettier/bin/prettier.cjs"),
      "--check",
      "--ignore-unknown",
      "--",
      ...files,
    ]);
  run(process.execPath, [
    resolve(root, "node_modules/typescript/bin/tsc"),
    "-b",
  ]);
  console.log(
    `Quick checks passed (${files.length} changed text files and full TypeScript check).`,
  );
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    if (process.argv.slice(2).some((arg) => arg !== "--pre-push"))
      throw new Error("Usage: node scripts/quick-check.mjs [--pre-push]");
    quickCheck({ prePush: process.argv.includes("--pre-push") });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
