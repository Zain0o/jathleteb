#!/usr/bin/env node
// Vercel Ignored Build Step: exit 0 skips the build, exit 1 (or any non-zero) builds.
// Production is never skipped. Anything uncertain defaults to building.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export function isIgnoredPath(file) {
  return (
    file.startsWith(".github/") ||
    file.startsWith("docs/") ||
    file.endsWith(".md")
  );
}

export function classifyChangedFiles(files, baseRef) {
  if (files.length === 0) {
    return {
      skip: false,
      reason: `no changed files reported between ${baseRef} and HEAD; building by default`,
    };
  }
  const required = files.find((file) => !isIgnoredPath(file));
  if (required) {
    return {
      skip: false,
      reason: `changed files require a build (${required})`,
    };
  }
  return {
    skip: true,
    reason: `only CI, docs or markdown files changed (${files.length} files)`,
  };
}

function runGit(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function errorDetail(error) {
  const stderr = error?.stderr ? String(error.stderr).trim() : "";
  if (stderr) return stderr.split("\n")[0];
  return error?.message || String(error);
}

export function decide(env = process.env, cwd = process.cwd()) {
  const branch = (env.VERCEL_GIT_COMMIT_REF || "").trim();
  const environment = (env.VERCEL_ENV || "").trim();

  if (environment === "production" || branch === "main") {
    return {
      skip: false,
      reason: `production (VERCEL_ENV=${environment || "unset"}, branch=${branch || "unset"}) is never skipped`,
    };
  }

  if (branch.startsWith("dependabot/")) {
    return {
      skip: true,
      reason: `Dependabot branch ${branch}`,
    };
  }

  const baseBranch = (env.VERCEL_GIT_PULL_REQUEST_BASE || "").trim();
  const baseRef = baseBranch ? `origin/${baseBranch}` : "origin/main";

  let baseSha;
  try {
    baseSha = runGit(
      ["rev-parse", "--verify", "--quiet", `${baseRef}^{commit}`],
      cwd,
    ).trim();
  } catch {
    return {
      skip: false,
      reason: `base ref ${baseRef} is unavailable; building by default`,
    };
  }

  let headSha;
  try {
    headSha = runGit(
      ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"],
      cwd,
    ).trim();
  } catch (error) {
    return {
      skip: false,
      reason: `cannot resolve HEAD (${errorDetail(error)}); building by default`,
    };
  }

  let mergeBase;
  try {
    mergeBase = runGit(["merge-base", baseSha, headSha], cwd).trim();
  } catch (error) {
    return {
      skip: false,
      reason: `merge base with ${baseRef} is unavailable (${errorDetail(error)}); building by default`,
    };
  }
  if (!mergeBase) {
    return {
      skip: false,
      reason: `merge base with ${baseRef} is unavailable; building by default`,
    };
  }

  let output;
  try {
    output = runGit(
      ["diff", "--name-only", "-z", "--no-renames", mergeBase, headSha],
      cwd,
    );
  } catch (error) {
    return {
      skip: false,
      reason: `git diff failed (${errorDetail(error)}); building by default`,
    };
  }

  const files = output.split("\0").filter(Boolean);
  return classifyChangedFiles(files, baseRef);
}

export function main(env = process.env, cwd = process.cwd()) {
  let decision;
  try {
    decision = decide(env, cwd);
  } catch (error) {
    decision = {
      skip: false,
      reason: `unexpected error (${errorDetail(error)}); building by default`,
    };
  }
  const action = decision.skip ? "skip" : "build";
  console.log(`vercel-ignore-build: ${action} - ${decision.reason}`);
  return decision.skip ? 0 : 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exitCode = main();
}
