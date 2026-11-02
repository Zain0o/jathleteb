import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { root, runDagger } from "./dagger-check.mjs";

export function command(program, args, { input, inherit = false } = {}) {
  const result = spawnSync(program, args, {
    cwd: root,
    encoding: "utf8",
    input,
    stdio: inherit ? "inherit" : "pipe",
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      `${program} ${args.join(" ")} failed: ${result.stderr ?? result.status}`,
    );
  return result.stdout?.trim() ?? "";
}

export function snapshot(exec = command) {
  if (exec("git", ["status", "--porcelain", "--untracked-files=all"]))
    throw new Error("Commit all changes before publishing verification.");
  const sha = exec("git", ["rev-parse", "HEAD"]);
  const branch = exec("git", ["branch", "--show-current"]);
  if (!branch || ["main", "V1-WEBSITE"].includes(branch))
    throw new Error("Use a task branch and an open PR.");
  const repo = JSON.parse(
    exec("gh", ["repo", "view", "--json", "nameWithOwner"]),
  ).nameWithOwner;
  const pr = JSON.parse(
    exec("gh", [
      "pr",
      "view",
      "--json",
      "number,url,headRefOid,headRefName,isCrossRepository,state,baseRefName",
    ]),
  );
  const remoteSha = exec("git", [
    "ls-remote",
    "--exit-code",
    "origin",
    `refs/heads/${branch}`,
  ]).split(/\s/)[0];
  if (
    pr.state !== "OPEN" ||
    pr.isCrossRepository ||
    pr.headRefName !== branch ||
    pr.headRefOid !== sha ||
    remoteSha !== sha
  ) {
    throw new Error(
      "Push this exact commit and open its PR before publishing verification.",
    );
  }
  return { sha, branch, repo, pr };
}

export function assertSameCommit(before, after) {
  if (
    before.sha !== after.sha ||
    before.branch !== after.branch ||
    before.repo !== after.repo ||
    before.pr.number !== after.pr.number
  ) {
    throw new Error(
      "The commit or PR changed during verification. Run verification again.",
    );
  }
}

export function withCommittedWorkspace(sha, exec, verify) {
  const directory = mkdtempSync(resolve(tmpdir(), "jathleteb-check-"));
  try {
    const workspace = resolve(directory, "source");
    mkdirSync(workspace);
    const archive = resolve(directory, "commit.tar");
    exec("git", ["archive", "--format=tar", `--output=${archive}`, sha]);
    exec("tar", ["-xf", archive, "-C", workspace]);
    // Dagger 1.0 discovers workspace configuration from a Git root. A fresh
    // empty repository provides that marker without linking the live checkout.
    exec("git", ["-C", workspace, "init", "--quiet"]);
    return verify(workspace);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function verifyPr({
  exec = command,
  checks = runDagger,
  withWorkspace = withCommittedWorkspace,
} = {}) {
  const before = snapshot(exec);
  const status = (state, description) =>
    exec(
      "gh",
      [
        "api",
        `repos/${before.repo}/statuses/${before.sha}`,
        "--method",
        "POST",
        "--input",
        "-",
        "--silent",
      ],
      {
        input: JSON.stringify({
          state,
          context: "dagger/local",
          description,
          target_url: before.pr.url,
        }),
      },
    );
  status("pending", "Running local Dagger checks on the contributor's laptop");
  try {
    withWorkspace(before.sha, exec, (workspace) => checks({ workspace }));
    assertSameCommit(before, snapshot(exec));
  } catch (error) {
    status(
      "failure",
      "Local verification failed or the checked commit changed",
    );
    throw error;
  }
  status(
    "success",
    "All local Dagger checks passed for this exact pushed commit",
  );
  console.log(
    `Local result recorded for ${before.sha}. Waiting for GitHub checks…`,
  );
  exec(
    "gh",
    [
      "pr",
      "checks",
      String(before.pr.number),
      "--watch",
      "--fail-fast",
      "--interval",
      "10",
    ],
    { inherit: true },
  );
  assertSameCommit(before, snapshot(exec));
  // Require the existing build job to have actually run; an empty checks list
  // or only our manually reported local status is not remote CI verification.
  const checksList = JSON.parse(
    exec("gh", [
      "pr",
      "checks",
      String(before.pr.number),
      "--json",
      "name,bucket",
    ]),
  );
  if (
    !checksList.some(
      (check) => check.name === "build" && check.bucket === "pass",
    ) ||
    checksList.some((check) => !["pass", "skipping"].includes(check.bucket))
  ) {
    throw new Error(
      "GitHub build checks are missing, pending or failing. Local status is recorded; remote verification is incomplete.",
    );
  }
  console.log(
    `Verified ${before.pr.url} at ${before.sha}: local Dagger and GitHub checks passed.`,
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    if (process.argv.length > 2) throw new Error("Usage: npm run pr:verify");
    verifyPr();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
