import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { command, snapshot, assertSameCommit, verifyPr } from "./verify-pr.mjs";

export const BASE = "feature-course-branch";
const oid = (value) =>
  typeof value === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
const nonempty = (value) => typeof value === "string" && Boolean(value.trim());

export function parseOptions(args) {
  const options = {};
  const flags = {
    "--title": "title",
    "--body-file": "bodyFile",
    "--review-file": "reviewFile",
  };
  for (let i = 0; i < args.length; i += 2) {
    const key = Object.hasOwn(flags, args[i]) ? flags[args[i]] : undefined;
    if (!key || options[key] !== undefined || !nonempty(args[i + 1]))
      throw new Error(
        "Usage: npm run pr:ship -- --title TITLE --body-file PATH --review-file PATH",
      );
    options[key] = args[i + 1];
  }
  if (Object.keys(options).length !== 3)
    throw new Error("Title, body file and review file are required.");
  return options;
}

export function validateReview(review, sha, baseSha) {
  if (
    !review ||
    !oid(sha) ||
    !oid(baseSha) ||
    review.sha !== sha ||
    review.baseSha !== baseSha ||
    !nonempty(review.reviewer) ||
    !nonempty(review.summary) ||
    review.verdict !== "pass" ||
    !Array.isArray(review.blockers) ||
    review.blockers.length
  )
    throw new Error(
      "A passing local agent review with no blockers must match exact HEAD and current feature base.",
    );
  return review;
}

function localState(exec) {
  if (exec("git", ["status", "--porcelain", "--untracked-files=all"]))
    throw new Error("Commit all changes before shipping.");
  const sha = exec("git", ["rev-parse", "HEAD"]);
  const branch = exec("git", ["branch", "--show-current"]);
  if (!branch || [BASE, "main", "V1-WEBSITE"].includes(branch))
    throw new Error("Shipping requires a committed task branch.");
  const baseSha = exec("git", ["rev-parse", `refs/remotes/origin/${BASE}`]);
  const remoteBase = exec("git", [
    "ls-remote",
    "--exit-code",
    "origin",
    `refs/heads/${BASE}`,
  ]).split(/\s/)[0];
  if (!oid(sha) || !oid(baseSha) || baseSha !== remoteBase)
    throw new Error(
      "Feature base changed or origin tracking is stale; refresh the base and review again.",
    );
  return { sha, branch, baseSha };
}

export function assertMergeable(pr, before) {
  if (
    pr.number !== before.pr.number ||
    pr.state !== "OPEN" ||
    pr.isCrossRepository !== false ||
    pr.headRefOid !== before.sha ||
    pr.headRefName !== before.branch ||
    pr.baseRefName !== BASE ||
    pr.baseRefOid !== before.baseSha ||
    pr.isDraft !== false ||
    !["", "APPROVED"].includes(pr.reviewDecision) ||
    pr.mergeStateStatus !== "CLEAN" ||
    !Array.isArray(pr.latestReviews) ||
    pr.latestReviews.some((review) => review.state === "CHANGES_REQUESTED")
  )
    throw new Error(
      "PR is not mergeable: changed head/base, draft, required reviews, requested changes or blocked merge state.",
    );
}

export function shipPr(
  { title, bodyFile, reviewFile },
  {
    exec = command,
    verify = verifyPr,
    read = readFileSync,
    log = console.log,
  } = {},
) {
  if (![title, bodyFile, reviewFile].every(nonempty))
    throw new Error("Title, body file and review file are required.");
  read(resolve(bodyFile), "utf8"); // Fail before pushing if the supplied body cannot be read.
  const initial = localState(exec);
  const readReview = () =>
    validateReview(
      JSON.parse(read(resolve(reviewFile), "utf8")),
      initial.sha,
      initial.baseSha,
    );
  const review = readReview();
  const unchanged = () => {
    const current = localState(exec);
    if (
      JSON.stringify(current) !== JSON.stringify(initial) ||
      JSON.stringify(readReview()) !== JSON.stringify(review)
    )
      throw new Error(
        "Code, branch, base or review changed; run checks and independent review again.",
      );
  };
  exec(
    "git",
    [
      "push",
      "--set-upstream",
      "origin",
      `refs/heads/${initial.branch}:refs/heads/${initial.branch}`,
    ],
    {
      inherit: true,
    },
  );
  const prs = JSON.parse(
    exec("gh", [
      "pr",
      "list",
      "--state",
      "open",
      "--head",
      initial.branch,
      "--json",
      "number,baseRefName",
    ]),
  );
  if (prs.length > 1 || prs.some((pr) => pr.baseRefName !== BASE))
    throw new Error(
      "Expected at most one PR, targeting feature-course-branch only.",
    );
  if (!prs.length)
    exec("gh", [
      "pr",
      "create",
      "--base",
      BASE,
      "--head",
      initial.branch,
      "--title",
      title,
      "--body-file",
      resolve(bodyFile),
    ]);
  const before = { ...snapshot(exec), baseSha: initial.baseSha };
  unchanged();
  if (
    before.sha !== initial.sha ||
    before.branch !== initial.branch ||
    before.pr.baseRefName !== BASE ||
    (prs.length && before.pr.number !== prs[0].number)
  )
    throw new Error("PR changed before verification.");
  // This records the supplied local attestation, never a GitHub reviewer approval.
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
        state: "success",
        context: "review/local",
        target_url: before.pr.url,
        description: `Local agent ${review.reviewer}: ${review.summary}`
          .replace(/\s+/g, " ")
          .slice(0, 140),
      }),
    },
  );
  verify({ exec }); // Local Dagger wrapper plus the existing GitHub check waiter.
  const pr = JSON.parse(
    exec("gh", [
      "pr",
      "view",
      String(before.pr.number),
      "--json",
      "number,state,headRefOid,headRefName,baseRefName,baseRefOid,isCrossRepository,isDraft,reviewDecision,mergeStateStatus,latestReviews",
    ]),
  );
  assertMergeable(pr, before);
  const after = snapshot(exec);
  assertSameCommit(before, after);
  if (after.pr.baseRefName !== BASE)
    throw new Error("PR base changed before merging.");
  unchanged();
  exec(
    "gh",
    [
      "pr",
      "merge",
      String(before.pr.number),
      "--merge",
      "--match-head-commit",
      before.sha,
    ],
    {
      inherit: true,
    },
  );
  const merged = JSON.parse(
    exec("gh", [
      "pr",
      "view",
      String(before.pr.number),
      "--json",
      "state,mergeCommit,headRefOid,baseRefName,url",
    ]),
  );
  if (
    merged.state !== "MERGED" ||
    !oid(merged.mergeCommit?.oid) ||
    merged.headRefOid !== before.sha ||
    merged.baseRefName !== BASE
  )
    throw new Error("Merge was not confirmed; inspect the PR before retrying.");
  log(
    `Merged ${merged.url} into ${BASE}: ${merged.mergeCommit.oid}. Post-merge checks remain for the parent task.`,
  );
  return merged;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    shipPr(parseOptions(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
